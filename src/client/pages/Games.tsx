import { useState } from 'react';
import { FEATURED_SPORTS, officialRosterUrl } from '../../shared/sports';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, prepareImage } from '../api';
import { useApi, useApp } from '../state';
import { Score, fullTime, gameTime, matchup, sportIcon, sportName } from '../format';
import { BackButton, ErrorState, GameRow, JoinCta, Loading, ThreadList, type GameItem, type ThreadItem, LiveScore } from '../components/ui';
import { SPORTS, SPORT_BY_KEY } from '../../shared/sports';

export function Games() {
  const [params, setParams] = useSearchParams();
  // Football by default, men's basketball one tap away; "all" or any other single sport on request.
  const sport = params.get('sport') ?? 'fb';
  const range = params.get('range') ?? 'upcoming';
  // "This week": every Aggie sport, Monday–Sunday, what's left from today on.
  const { data, error, loading, reload } = useApi<{ games: GameItem[]; feedsConfigured: boolean; feedsSynced: boolean }>(sport === 'week' ? '/games?range=week' : `/games?range=${range}${sport !== 'all' ? `&sport=${sport}` : ''}`);
  const [shown, setShown] = useState(15);
  const set = (k: string, v: string) => { setShown(15); setParams((p) => { if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true }); };
  const single = !['fb', 'mbb', 'all', 'featured', 'week'].includes(sport) ? sport : '';
  return (
    <div className="stack">
      <div className="page-head">
        <BackButton />
        <div className="eyebrow" style={{ marginTop: 8 }}>Game Center</div>
        <h1>NM State schedules &amp; game day</h1>
        <p className="muted small" style={{ margin: 0 }}>Schedules and results update automatically from the official NMSU Athletics calendar. During games, follow live stats on the official site and talk it over in game chat.</p>
      </div>
      <section className="card">
        <div className="tabs" role="tablist">
          {[['upcoming', 'Upcoming'], ['past', 'Results'], ['season', 'Full season']].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={sport !== 'week' && range === k} className={`tab ${sport !== 'week' && range === k ? 'active' : ''}`} onClick={() => { set('range', k === 'upcoming' ? '' : k); if (sport === 'week') set('sport', ''); }}>{l}</button>
          ))}
        </div>
        <div className="filter-row">
          <button className={`btn small ${sport === 'week' ? '' : 'secondary'}`} onClick={() => set('sport', 'week')}>📅 This week</button>
          <button className={`btn small ${sport === 'fb' ? '' : 'secondary'}`} onClick={() => set('sport', '')}>🏈 Football</button>
          <button className={`btn small ${sport === 'mbb' ? '' : 'secondary'}`} onClick={() => set('sport', 'mbb')}>🏀 Men's Hoops</button>
          <button className={`btn small ${sport === 'all' ? '' : 'secondary'}`} onClick={() => set('sport', 'all')}>All sports</button>
          <select className={`select small-select ${single ? 'chosen' : ''}`} aria-label="Another sport" value={single} onChange={(e) => set('sport', e.target.value || '')}>
            <option value="">Another sport…</option>
            {SPORTS.filter((s) => !FEATURED_SPORTS.includes(s.key)).map((s) => <option key={s.key} value={s.key}>{s.icon} {s.label}</option>)}
          </select>
        </div>
        {loading && !data ? <Loading /> : error ? <ErrorState error={error} retry={reload} /> : data && data.games.length ? (
          <>
            {data.games.slice(0, shown).map((g) => <GameRow key={g.id} game={g} />)}
            {data.games.length > shown && <div className="card-pad"><button className="btn secondary block" onClick={() => setShown(shown + 15)}>Show more ({data.games.length - shown} more)</button></div>}
          </>
        ) : (
          <div className="empty">
            {!data?.feedsConfigured
              ? 'The official schedule feeds have not been connected yet. Once an administrator connects them, every NM State game appears here automatically.'
              : !data.feedsSynced ? 'Waiting for the first schedule sync from the official athletics calendar.' : sport === 'week' ? 'No Aggie games left this week.' : 'No games in this view.'}
            <div style={{ marginTop: 10 }}><a href="https://nmstatesports.com/calendar" target="_blank" rel="noopener noreferrer">Official NMSU Athletics calendar ↗</a></div>
          </div>
        )}
      </section>
      <div className="row" style={{ justifyContent: 'center' }}>
        <Link to="/time-machine" className="btn secondary small">Aggie Time Machine</Link>
      </div>
    </div>
  );
}

interface GameDetail {
  game: GameItem;
  threads: ThreadItem[];
  chat: { room: string; messages: number; automatic?: boolean; open?: boolean; can_start?: boolean };
  predictions: { locked: boolean; mine: { pick: string; nmsu_score: number | null; opp_score: number | null; points: number | null } | null; count: number; nmsu: number; opp: number; picks: { username: string; pick: string; nmsu_score: number | null; opp_score: number | null; points: number | null }[] };
  events: { id: number; title: string; kind: string; location: string; starts_at: number }[];
  top_posts: { id: number; thread_id: number; body: string; username: string; up: number }[];
}

export function GamePage() {
  const { id = '' } = useParams();
  const { me, toast } = useApp();
  const { data, error, reload } = useApi<GameDetail>(`/games/${id}`);
  const [pick, setPick] = useState<'nmsu' | 'opp' | ''>('');
  const [scores, setScores] = useState({ nmsu: '', opp: '' });
  const nav = useNavigate();
  const startChat = async () => {
    try { const r = await api<{ room: string }>(`/chat/game-${id}/start`, { method: 'POST' }); nav(`/chat/${r.room}`); }
    catch (err) { toast((err as Error).message); }
  };
  if (error) return <ErrorState error={error} retry={reload} />;
  if (!data) return <Loading />;
  const g = data.game;
  const p = data.predictions;
  const forum = SPORT_BY_KEY[g.sport]?.forum ?? 'other-sports';
  const pregame = data.threads.find((t) => t.game_phase === 'pregame');
  const postgame = data.threads.find((t) => t.game_phase === 'postgame');
  const submitPick = async () => {
    try {
      await api(`/games/${g.id}/predict`, { body: { pick: pick || p.mine?.pick, nmsu_score: scores.nmsu === '' ? null : Number(scores.nmsu), opp_score: scores.opp === '' ? null : Number(scores.opp) } });
      toast('Prediction saved. You can change it until kickoff.');
      reload();
    } catch (e) { toast((e as Error).message); }
  };
  return (
    <div className="stack">
      <nav className="small"><Link to="/games">Game Center</Link> › {sportName(g.sport)}</nav>
      <section className="hero">
        <div className="grow">
          <div className="eyebrow">{sportIcon(g.sport)} {sportName(g.sport)}{g.live ? ' · ● Game day' : ''}</div>
          <h2>NM State {matchup(g)}</h2>
          <div className="hero-meta">{gameTime(g.starts_at, g.time_tba)}{g.venue ? ` · ${g.venue}` : ''}</div>
          <div className="hero-meta">{[g.tv && `TV/Stream: ${g.tv}`, g.radio && `Radio: ${g.radio}`].filter(Boolean).join(' · ')}</div>
          <div style={{ marginTop: 8 }}><Score game={g} /></div>
          {/* One wrapping row: chat, listen/watch, schedule, and ESPN (live stats and box score for football and men's basketball). */}
          <LiveScore game={g}>
            {data.chat.open && <Link to={`/chat/${data.chat.room}`} className="btn on-crimson small">{g.live ? 'Join live chat' : 'Game chat'}</Link>}
            {!data.chat.open && data.chat.can_start && <button type="button" className="btn on-crimson small" onClick={startChat}>💬 Start a game chat</button>}
            {g.audio_url && <a href={g.audio_url} target="_blank" rel="noopener noreferrer" className="btn on-crimson outline small">🎧 Listen ↗</a>}
            {g.video_url && <a href={g.video_url} target="_blank" rel="noopener noreferrer" className="btn on-crimson outline small">📺 Watch ↗</a>}
            <a href={officialRosterUrl(g.sport)} target="_blank" rel="noopener noreferrer" className="btn on-crimson outline small">Roster ↗</a>
            <a href={g.schedule_url} target="_blank" rel="noopener noreferrer" className="btn on-crimson outline small">Schedule ↗</a>
          </LiveScore>
        </div>
      </section>
      {g.overridden && <div className="notice small">An administrator corrected some details for this game while the official feed was out of date.</div>}

      <section className="card card-pad">
        <h2>🎯 Predictions</h2>
        {!me && !p.locked ? <JoinCta text="Join free to make your pick and climb the season standings." /> : !p.locked ? (
          <>
            <p className="small muted" style={{ marginTop: 0 }}>Pick the winner (1 point). Nail the exact score for 2 bonus points. Picks lock at game time and are scored automatically when the final arrives. {p.count} member{p.count === 1 ? '' : 's'} picked so far.</p>
            {p.mine && <div className="note-box small" style={{ marginBottom: 10 }}>Your pick: <strong>{p.mine.pick === 'nmsu' ? 'NM State' : g.opponent}</strong>{p.mine.nmsu_score !== null ? ` (${p.mine.nmsu_score}–${p.mine.opp_score})` : ''}</div>}
            <div className="row">
              <button className={`btn ${(pick || p.mine?.pick) === 'nmsu' ? '' : 'secondary'}`} onClick={() => setPick('nmsu')}>NM State wins</button>
              <button className={`btn ${(pick || p.mine?.pick) === 'opp' ? '' : 'secondary'}`} onClick={() => setPick('opp')}>{g.opponent} wins</button>
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <label className="small">NM State <input className="input" style={{ width: 80, display: 'inline-block' }} type="number" min={0} inputMode="numeric" value={scores.nmsu} onChange={(e) => setScores({ ...scores, nmsu: e.target.value })} /></label>
              <label className="small">{g.opponent} <input className="input" style={{ width: 80, display: 'inline-block' }} type="number" min={0} inputMode="numeric" value={scores.opp} onChange={(e) => setScores({ ...scores, opp: e.target.value })} /></label>
              <button className="btn" disabled={!(pick || p.mine?.pick)} onClick={submitPick}>Save pick</button>
            </div>
          </>
        ) : (
          <>
            <p className="small muted" style={{ marginTop: 0 }}>Picks are locked. {p.nmsu} picked NM State, {p.opp} picked {g.opponent}.</p>
            {p.picks.length ? (
              <div className="table-scroll"><table className="simple"><thead><tr><th>Member</th><th>Pick</th><th>Score</th><th>Points</th></tr></thead><tbody>
                {p.picks.map((x, i) => <tr key={i}><td>{x.username}</td><td>{x.pick === 'nmsu' ? 'NM State' : g.opponent}</td><td>{x.nmsu_score !== null ? `${x.nmsu_score}–${x.opp_score}` : '—'}</td><td>{x.points ?? (g.status === 'final' ? 0 : 'pending')}</td></tr>)}
              </tbody></table></div>
            ) : <div className="small muted">No predictions were made for this game.</div>}
          </>
        )}
      </section>

      <section className="card">
        <div className="section-head"><h2>Game discussions</h2></div>
        <ThreadList threads={data.threads} showForum={false} empty="No game threads yet. Start one below." />
        <div className="card-pad row">
          {!pregame && <Link className="btn secondary small" to={`/new?forum=${forum}&game=${g.id}&phase=pregame`}>Start pregame thread</Link>}
          {!postgame && g.status === 'final' && <Link className="btn secondary small" to={`/new?forum=${forum}&game=${g.id}&phase=postgame`}>Start postgame thread</Link>}
          <Link className="btn secondary small" to={`/new?forum=${forum}&game=${g.id}`}>New thread about this game</Link>
          {(data.chat.open || data.chat.messages > 0) && <Link className="btn ghost small" to={`/chat/${data.chat.room}/archive`}>Chat archive ({data.chat.messages} messages)</Link>}
        </div>
      </section>

      {data.top_posts.length > 0 && (
        <section className="card">
          <div className="section-head"><h2>🏅 Most appreciated from this game</h2></div>
          {data.top_posts.map((tp) => (
            <Link key={tp.id} to={`/t/${tp.thread_id}?post=${tp.id}`} className="list-row"><div className="grow"><div className="small">“{tp.body.slice(0, 200)}”</div><div className="tiny muted">{tp.username} · 👍 {tp.up}</div></div></Link>
          ))}
        </section>
      )}

      <section className="card">
        <div className="section-head"><h2>Watch parties</h2><Link to={`/calendar?new=1&game=${g.id}`} className="btn small secondary">Host one</Link></div>
        {data.events.length ? data.events.map((e) => (
          <Link key={e.id} to={`/events/${e.id}`} className="list-row"><span>📍</span><div className="grow"><strong>{e.title}</strong><div className="small muted">{fullTime(e.starts_at)} · {e.location}</div></div></Link>
        )) : <div className="empty small">No watch parties yet{me ? ' — host one!' : ''}</div>}
      </section>
    </div>
  );
}

export function Predictions() {
  const [season, setSeason] = useState('');
  const { data, error, reload } = useApi<{ season: string; current: string; seasons: string[]; standings: { user_id: number; username: string; display_name: string | null; points: number; picks: number; correct: number }[] }>(`/predictions/standings${season ? `?season=${season}` : ''}`);
  if (error) return <ErrorState error={error} retry={reload} />;
  if (!data) return <Loading />;
  const isCurrent = data.season === data.current;
  // Other seasons appear only once they have scored picks; no empty past or future seasons.
  const others = [...new Set([data.current, ...data.seasons])].filter((s) => s !== data.season);
  return (
    <div className="stack">
      <div className="page-head spread">
        <div><div className="eyebrow">Friendly contest</div><h1>Prediction standings · {isCurrent ? 'this season' : `${data.season} season`}</h1><p className="muted small" style={{ margin: 0 }}>Pick the winner of any upcoming game on its game page: 1 point for the right winner, 2 bonus points for the exact score. It counts from the first game members pick, so it's fine to start mid-season.</p></div>
        {others.length > 0 && <div className="row">{others.map((s) => <button key={s} className="btn secondary small" onClick={() => setSeason(s === data.current ? '' : s)}>{s === data.current ? 'This season' : `${s} season`}</button>)}</div>}
      </div>
      <section className="card">
        {data.standings.length ? (
          <div className="table-scroll"><table className="simple"><thead><tr><th>#</th><th>Member</th><th>Points</th><th>Correct</th><th>Scored picks</th></tr></thead><tbody>
            {data.standings.map((s, i) => <tr key={s.user_id}><td>{i + 1}</td><td><Link to={`/members/${s.user_id}`}>{s.display_name || s.username}</Link></td><td><strong>{s.points}</strong></td><td>{s.correct}</td><td>{s.picks}</td></tr>)}
          </tbody></table></div>
        ) : <div className="empty">No picks scored yet. Make a pick on the next game's page (Games → open a game → Predictions); points are added automatically when the final score comes in.</div>}
      </section>
    </div>
  );
}

// Time Machine groups (text only, no icons). Track and cross country cover both men and women.
const TM_GROUPS: { title: string; sports: string[] }[] = [
  { title: "Men's sports", sports: ['fb', 'mbb', 'base', 'mgolf'] },
  { title: "Women's sports", sports: ['wbb', 'vb', 'soft', 'wsoc', 'wgolf', 'wten', 'swim'] },
  { title: "Men's & women's", sports: ['track', 'xc'] },
];

// Fall sports' seasons fit in one calendar year ("2026"); the rest span two ("2026-27").
const FALL_SPORTS = ['fb', 'vb', 'wsoc', 'xc'];
/** Spring sports are named by their spring year ("2004 baseball" = the 2003-04 season). */
const SPRING_SPORTS = ['base', 'soft'];
const seasonLabel = (sport: string, s: string) => (FALL_SPORTS.includes(sport) ? s.slice(0, 4) : SPRING_SPORTS.includes(sport) ? String(Number(s.slice(0, 4)) + 1) : s);

/** Aggie Time Machine, organized like RockAuto: pick a sport, then a season, then see that season's games. */
export function TimeMachine() {
  const [params] = useSearchParams();
  const sport = params.get('sport') ?? '';
  const season = params.get('season') ?? '';
  const label = (k: string) => SPORT_BY_KEY[k]?.label ?? k;
  return (
    <div className="stack">
      <div className="page-head">
        <BackButton />
        <div className="eyebrow" style={{ marginTop: 8 }}>Aggie Time Machine</div>
        <h1>{sport ? (season ? `${label(sport)} · ${seasonLabel(sport, season)}` : label(sport)) : 'Pick a sport'}</h1>
        <nav className="tm-crumbs small" aria-label="Time Machine path">
          <Link to="/time-machine">All sports</Link>
          {sport && <> › <Link to={`/time-machine?sport=${sport}`}>{label(sport)}</Link></>}
          {sport && season && <> › {seasonLabel(sport, season)}</>}
        </nav>
      </div>
      {!sport ? <TmSports /> : !season ? <TmSeasons sport={sport} /> : <TmGames sport={sport} season={season} />}
    </div>
  );
}

function TmSports() {
  const { data, error, reload } = useApi<{ sports: Record<string, number> }>('/time-machine/sports');
  if (error) return <ErrorState error={error} retry={reload} />;
  if (!data) return <Loading />;
  return (
    <>
      {TM_GROUPS.map((grp) => (
        <section key={grp.title} className="card">
          <div className="section-head tm-group-head"><h2>{grp.title}</h2></div>
          {grp.sports.map((k) => (
            <Link key={k} to={`/time-machine?sport=${k}`} className="list-row tm-row">
              <span className="grow"><strong>{SPORT_BY_KEY[k]?.label ?? k}</strong></span>
              <span aria-hidden="true">›</span>
            </Link>
          ))}
        </section>
      ))}
    </>
  );
}

function TmSeasons({ sport }: { sport: string }) {
  const { data, error, reload } = useApi<{ seasons: string[]; records?: Record<string, string> }>(`/time-machine?sport=${sport}`);
  if (error) return <ErrorState error={error} retry={reload} />;
  if (!data) return <Loading />;
  return (
    <section className="card">
      <div className="section-head"><h2>Seasons</h2></div>
      {data.seasons.length ? data.seasons.map((s) => (
        <Link key={s} to={`/time-machine?sport=${sport}&season=${s}`} className="list-row tm-row">
          <span className="grow"><strong>{seasonLabel(sport, s)} season</strong></span>
          {data.records?.[s] && <span className="small muted">{data.records[s]}</span>}
          <span aria-hidden="true">›</span>
        </Link>
      )) : <div className="empty">No past games on record for this sport yet. Seasons appear here as games are played.</div>}
      <AddSeasonRoster sport={sport} />
    </section>
  );
}

/** Lets a member open any season (to add a roster from a media guide) even when no games are on file for it. */
function AddSeasonRoster({ sport }: { sport: string }) {
  const { me } = useApp();
  const nav = useNavigate();
  const [year, setYear] = useState('');
  if (!me) return null;
  const now = new Date().getFullYear();
  const years = Array.from({ length: now - 1899 }, (_, i) => now - i);
  return (
    <div className="card-pad row" style={{ borderTop: '1px solid var(--line)', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
      <span className="small muted grow">Have a media guide? Add a roster for another season:</span>
      <select className="select" value={year} onChange={(e) => setYear(e.target.value)} aria-label="Season">
        <option value="">Season…</option>
        {years.map((y) => { const s = `${y}-${String((y + 1) % 100).padStart(2, '0')}`; return <option key={y} value={s}>{seasonLabel(sport, s)}</option>; })}
      </select>
      <button className="btn small" disabled={!year} onClick={() => nav(`/time-machine?sport=${sport}&season=${year}`)}>Open</button>
    </div>
  );
}

function TmGames({ sport, season }: { sport: string; season: string }) {
  const { data, error, reload } = useApi<{ games: (GameItem & { posts: number; chats: number })[]; summary: SeasonSummary | null;
    official: { roster: string; schedule: string; label: string } | null; media_guides: string; extras: SeasonExtras | null }>(`/time-machine?sport=${sport}&season=${season}`);
  if (error) return <ErrorState error={error} retry={reload} />;
  if (!data) return <Loading />;
  const sm = data.summary;
  const ex = data.extras;
  const pollLine = ex?.poll ? `AP Top 25: ranked ${ex.poll.weeks_ranked} week${ex.poll.weeks_ranked === 1 ? '' : 's'}, as high as #${ex.poll.peak}${ex.poll.final ? `, finished #${ex.poll.final}` : ''}` : null;
  const draftLines = (ex?.draft ?? []).map((d) => `${d.name}: ${d.round ? `round ${d.round}` : ''}${d.overall ? `, #${d.overall} overall` : ''}${d.pro_team ? `, ${d.pro_team}` : ''}`);
  return (
    <>
    {(sm || pollLine || draftLines.length > 0) && (
      <section className="card card-pad season-summary">
        {sm?.record && <div className="season-record">{sm.record}</div>}
        <div className="small">
          {sm && [sm.conf_record && `${sm.conf_record} conference`, sm.conf_standing && `${sm.conf_standing} ${sm.conference ? `in the ${sm.conference.replace(/ Conference$/, '')}` : ''}`.trim(),
            !sm.conf_record && !sm.conf_standing && sm.conference].filter(Boolean).join(' · ')}
        </div>
        {sm?.coach && <div className="small">Coach: <strong>{sm.coach}</strong></div>}
        {sm?.postseason && <div className="small">Postseason: {sm.postseason}</div>}
        {pollLine && <div className="small">{pollLine}</div>}
        {draftLines.length > 0 && <div className="small">NBA Draft {Number(season.slice(0, 4)) + 1}: {draftLines.join(' · ')}</div>}
        {sm?.source === 'wikipedia' && sm.source_url && <div className="tiny muted" style={{ marginTop: 4 }}>Season record from <a href={sm.source_url} target="_blank" rel="noopener noreferrer">Wikipedia</a> (CC BY-SA).{pollLine || draftLines.length ? ' Poll and draft from CollegeBasketballData.com.' : ''}</div>}
        {!sm && (pollLine || draftLines.length > 0) && <div className="tiny muted" style={{ marginTop: 4 }}>From CollegeBasketballData.com.</div>}
      </section>
    )}
    {(ex?.leaders.length ?? 0) > 0 && <SeasonLeaders rows={ex!.leaders} />}
    <div className="row tm-links small" style={{ flexWrap: 'wrap', gap: 14 }}>
      {data.official && <a href={data.official.roster} target="_blank" rel="noopener noreferrer">Official {data.official.label} roster ↗</a>}
      {data.official && <a href={data.official.schedule} target="_blank" rel="noopener noreferrer">Official {data.official.label} schedule ↗</a>}
      <a href={data.media_guides} target="_blank" rel="noopener noreferrer">NM State media guides ↗</a>
    </div>
    <section className="card">
      <div className="section-head"><h2>Games</h2><span className="small muted">{data.games.length} played</span></div>
      {data.games.length ? data.games.map((g) => (
        // History is a plain results list: date, opponent, score. No calendar block or sport label (it reads like an upcoming game).
        <Link key={g.id} to={`/games/${g.id}`} className="list-row tm-row tm-game">
          <span className="grow">
            <strong>{matchup(g)}</strong>
            <span className="tiny muted" style={{ display: 'block' }}>
              {new Date(g.starts_at).toLocaleDateString('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric', year: 'numeric' })}
              {(g.posts || g.chats) ? ` · ${g.posts} posts · ${g.chats} chat messages` : ''}
            </span>
          </span>
          <Score game={g} />
        </Link>
      )) : <div className="empty">No games on file for this season{data.official ? ' yet. The official schedule link above has them.' : '.'}</div>}
    </section>
    <TmRoster sport={sport} season={season} />
    </>
  );
}

type SeasonExtras = {
  poll: { peak: number | null; final: number | null; weeks_ranked: number } | null;
  draft: { name: string; round: number | null; pick: number | null; overall: number | null; pro_team: string | null }[];
  leaders: { name: string; position: string | null; games: number; points: number; rebounds: number | null; assists: number | null; fg_pct: number | null; three_pct: number | null; ft_pct: number | null }[];
};

/** Season stat leaders (per game), as an accordion like the roster. */
function SeasonLeaders({ rows }: { rows: SeasonExtras['leaders'] }) {
  const per = (v: number) => v.toFixed(1);
  return (
    <section className="card">
      <details className="roster-acc" open>
        <summary className="section-head"><h2>Season leaders</h2><span className="small muted">per game</span></summary>
        <div className="table-scroll"><table className="simple stats-table"><thead><tr><th>Player</th><th>G</th><th>PTS</th><th>REB</th><th>AST</th></tr></thead><tbody>
          {rows.map((r) => (
            <tr key={r.name}><td>{r.name}{r.position ? <span className="tiny muted"> {r.position}</span> : null}</td><td>{r.games}</td>
              <td><strong>{per(r.points / r.games)}</strong></td><td>{r.rebounds == null ? '–' : per(r.rebounds / r.games)}</td><td>{r.assists == null ? '–' : per(r.assists / r.games)}</td></tr>
          ))}
        </tbody></table></div>
        <div className="card-pad tiny muted">From CollegeBasketballData.com.</div>
      </details>
    </section>
  );
}

type SeasonSummary = { season: number; record: string | null; conf_record: string | null; conf_standing: string | null; conference: string | null;
  postseason: string | null; coach: string | null; source: string; source_url: string | null };
type RosterPlayer = { id: number; name: string; jersey: string | null; position: string | null; class_year: string | null; height: string | null; weight: number | null; hometown: string | null; edited: boolean; locked: boolean };
const EMPTY_PLAYER = { name: '', jersey: '', position: '', class_year: '', height: '', weight: '', hometown: '' };

/** Season roster as an accordion: imported players plus anything members add or fix (e.g. from media guides). */
function TmRoster({ sport, season }: { sport: string; season: string }) {
  const { me, toast } = useApp();
  const { data, reload } = useApi<{ players: RosterPlayer[]; sources: { cfbd: boolean; cbbd?: boolean; espn: boolean; wikipedia: string | null; members: boolean }; official_url: string; official_label: string | null }>(`/time-machine/roster?sport=${sport}&season=${season}`);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [f, setF] = useState(EMPTY_PLAYER);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  if (!data) return null;
  const isMod = me?.role === 'admin' || me?.role === 'moderator';
  const sendPhoto = async (file: File) => {
    setSending(true);
    try {
      // Kept larger than discussion photos so small print in the media guide stays readable.
      const blob = await prepareImage(file, 2400);
      const form = new FormData();
      form.append('file', blob instanceof File ? blob : new File([blob], 'page.jpg', { type: blob.type || 'image/jpeg' }));
      form.append('sport', sport);
      form.append('season', season);
      await api('/rosters/photos', { form });
      toast('Thanks! We\'ll add the players as soon as we can.');
    } catch (err) { toast((err as Error).message); } finally { setSending(false); }
  };
  const open = (p: RosterPlayer | null) => {
    setEditing(p ? p.id : 'new');
    setF(p ? { name: p.name, jersey: p.jersey ?? '', position: p.position ?? '', class_year: p.class_year ?? '', height: p.height ?? '', weight: p.weight ? String(p.weight) : '', hometown: p.hometown ?? '' } : EMPTY_PLAYER);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { ...f, weight: f.weight ? Number(f.weight) : null };
      if (editing === 'new') await api('/rosters', { body: { ...body, sport, season: Number(season.slice(0, 4)) } });
      else await api(`/rosters/${editing}`, { method: 'PATCH', body });
      setEditing(null);
      reload();
    } catch (err) { toast((err as Error).message); } finally { setBusy(false); }
  };
  const remove = async (p: RosterPlayer) => {
    if (!confirm(`Remove ${p.name} from this roster?`)) return;
    try { await api(`/rosters/${p.id}`, { method: 'DELETE' }); reload(); } catch (err) { toast((err as Error).message); }
  };
  const set = (k: keyof typeof EMPTY_PLAYER) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const form = (
    <form className="card-pad stack roster-form" onSubmit={save}>
      <div className="roster-form-grid">
        <input className="input" placeholder="Name" value={f.name} onChange={set('name')} required aria-label="Name" />
        <input className="input" placeholder="#" value={f.jersey} onChange={set('jersey')} aria-label="Number" />
        <input className="input" placeholder="Pos" value={f.position} onChange={set('position')} aria-label="Position" />
        <input className="input" placeholder="Yr (Fr, So…)" value={f.class_year} onChange={set('class_year')} aria-label="Class" />
        <input className="input" placeholder="Ht (6-2)" value={f.height} onChange={set('height')} aria-label="Height" />
        <input className="input" placeholder="Wt" inputMode="numeric" value={f.weight} onChange={set('weight')} aria-label="Weight" />
        <input className="input" placeholder="Hometown" value={f.hometown} onChange={set('hometown')} aria-label="Hometown" />
      </div>
      <div className="row"><button className="btn small" disabled={busy || !f.name.trim()}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn small ghost" onClick={() => setEditing(null)}>Cancel</button></div>
    </form>
  );
  return (
    <section className="card">
      <details className="roster-acc">
        <summary className="section-head"><h2>Roster</h2><span className="small muted">{data.players.length ? `${data.players.length} players` : 'None yet'}</span></summary>
        {data.players.map((p) => editing === p.id ? <div key={p.id}>{form}</div> : (
          <div key={p.id} className="list-row roster-row">
            <span className="roster-num">{p.jersey ? `#${p.jersey}` : ''}</span>
            <span className="grow"><strong>{p.name}</strong>
              <span className="tiny muted" style={{ display: 'block' }}>{[p.position, p.class_year, p.height, p.weight ? `${p.weight} lb` : null, p.hometown].filter(Boolean).join(' · ')}</span>
            </span>
            {/* Imported rosters (ESPN, CollegeFootballData, Wikipedia) are locked: no editing. */}
            {me && !p.locked && <button className="btn small ghost" onClick={() => open(p)}>Fix</button>}
            {isMod && !p.locked && <button className="btn small ghost" onClick={() => remove(p)} aria-label={`Remove ${p.name}`}>✕</button>}
          </div>
        ))}
        {!data.players.length && editing !== 'new' && <div className="empty">No roster on file for this season yet.{me ? ' Have a media guide or yearbook? Add players below, or send a photo of the page.' : ''}</div>}
        {editing === 'new' ? form : me && (
          <div className="card-pad stack" style={{ gap: 6 }}>
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              <button className="btn small secondary" onClick={() => open(null)}>+ Add a player</button>
              <label className={`btn small secondary ${sending ? 'disabled' : ''}`}>
                📷 {sending ? 'Sending…' : 'Send a media guide page'}
                <input type="file" accept="image/*" hidden disabled={sending} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) sendPhoto(file); }} />
              </label>
            </div>
            <span className="tiny muted">Send a media guide page: we'll add the players as soon as we can.</span>
          </div>
        )}
        <div className="card-pad small"><a href={data.official_url} target="_blank" rel="noopener noreferrer">Official {data.official_label ? `${data.official_label} ` : ''}roster on nmstatesports.com ↗</a>{!data.official_label && <span className="tiny muted"> (pick the season there)</span>}</div>
        <div className="card-pad tiny muted" style={{ paddingTop: 0 }}>
          {[data.sources.espn && 'This season\'s roster from ESPN.', data.sources.cfbd && 'Football rosters from CollegeFootballData.com.', data.sources.cbbd && 'Roster from CollegeBasketballData.com.',
            data.sources.wikipedia && <>From <a href={data.sources.wikipedia} target="_blank" rel="noopener noreferrer">Wikipedia</a> (CC BY-SA).</>,
            data.sources.members && 'Some players added or corrected by members.'].filter(Boolean).map((x, i) => <span key={i}>{x} </span>)}
        </div>
      </details>
    </section>
  );
}

