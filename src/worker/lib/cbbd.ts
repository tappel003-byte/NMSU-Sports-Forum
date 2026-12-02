// Men's basketball from CollegeBasketballData.com (CBBD), the sister of CollegeFootballData: same key (CFBD_API_KEY),
// same shared monthly allowance (free tier: 1,000 calls for football and basketball together).
//   One-time history (a few calls per run): games 1949–2001 (ESPN covers 2001–02 on), rosters 2003 on,
//   player season stats 2005 on, AP poll peaks 1949 on, NBA draft picks 2001 on.
//   Daily: recruits and transfer portal (one call each), plus this season's roster, stats and poll.
// CBBD seasons use the ending year (2026 = 2025–26); the Time Machine uses the starting year (2025).
import type { Env } from '../env';
import { all, getSetting, run, setSetting, stmt } from '../db';
import { now } from '../util';
import { saveSeason, type HistoryGame } from './history';
import { saveRoster, type RosterRow } from './rosters';
import { upsert, type PlayerUpsert } from './recruiting';

export const CBBD_TEAM = 'New Mexico State';
const CBBD_TEAM_ID = 192;
/** Stop well before the shared monthly allowance runs out, so football recruiting keeps working. */
const KEEP_IN_RESERVE = 150;

type Named = { id?: number; name?: string } | string | null | undefined;
const nameOf = (t: Named) => (typeof t === 'string' ? t : t?.name ?? null);
const isUs = (id: number | null | undefined, name: string | null | undefined) => id === CBBD_TEAM_ID || name === CBBD_TEAM;
const heightText = (inches: number | null | undefined) => (inches ? `${Math.floor(inches / 12)}-${inches % 12}` : null);
const POS: Record<string, string> = { Guard: 'G', Forward: 'F', Center: 'C' };

async function cbbd<T>(env: Env, path: string): Promise<{ data: T; remaining: number | null }> {
  const base = (env.CBBD_BASE || 'https://api.collegebasketballdata.com').replace(/\/$/, '');
  const res = await fetch(base + path, { headers: { Authorization: `Bearer ${env.CFBD_API_KEY}`, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`CollegeBasketballData ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const left = Number(res.headers.get('X-CallLimit-Remaining'));
  return { data: (await res.json()) as T, remaining: Number.isFinite(left) && res.headers.has('X-CallLimit-Remaining') ? left : null };
}

// ---------- Pure mappers (unit-tested) ----------

type CbbdGame = { id?: number; startDate?: string; startTimeTbd?: boolean; status?: string; neutralSite?: boolean; venue?: string | null;
  homeTeam?: string; homeTeamId?: number; homePoints?: number | null; awayTeam?: string; awayTeamId?: number; awayPoints?: number | null };

export function parseCbbdGames(json: unknown): HistoryGame[] {
  if (!Array.isArray(json)) return [];
  const out: HistoryGame[] = [];
  for (const g of json as CbbdGame[]) {
    const home = isUs(g.homeTeamId, g.homeTeam), away = isUs(g.awayTeamId, g.awayTeam);
    if ((!home && !away) || g.id === undefined || !g.startDate || (g.status && g.status !== 'final')) continue;
    const a = home ? g.homePoints : g.awayPoints, b = home ? g.awayPoints : g.homePoints;
    const t = Date.parse(g.startDate);
    if (a == null || b == null || !Number.isFinite(t) || a + b <= 2 || a === b) continue;
    out.push({
      uid: `cbbd:mbb:${g.id}`, sport: 'mbb', opponent: (home ? g.awayTeam : g.homeTeam) || 'TBA',
      home_away: g.neutralSite ? 'neutral' : home ? 'home' : 'away', venue: g.venue ?? null, starts_at: t,
      time_tba: g.startTimeTbd === false ? 0 : 1, result: a > b ? 'W' : 'L', nmsu_score: a, opp_score: b,
    });
  }
  return out;
}

type CbbdRosterPlayer = { id?: number; name?: string; firstName?: string; lastName?: string; jersey?: string | null; position?: string | null;
  height?: number | null; weight?: number | null; hometown?: { city?: string | null; state?: string | null; country?: string | null } | null };

export function parseCbbdRoster(json: unknown): (RosterRow & { key: string })[] {
  const team = Array.isArray(json) ? (json as { players?: CbbdRosterPlayer[] }[])[0] : null;
  return (team?.players ?? []).flatMap((p) => {
    const name = (p.name || [p.firstName, p.lastName].filter(Boolean).join(' ')).trim();
    if (!name || p.id === undefined) return [];
    return [{
      key: String(p.id), name,
      jersey: p.jersey?.trim() || null,
      position: p.position ? POS[p.position] ?? p.position : null,
      class_year: null, // not reliable for transfers; left blank rather than guessed
      height: heightText(p.height), weight: p.weight ?? null,
      hometown: [p.hometown?.city, p.hometown?.state ?? p.hometown?.country].filter(Boolean).join(', ') || null,
    }];
  });
}

type CbbdRecruit = { id?: number; name?: string; position?: string | null; school?: string | null; year?: number;
  hometown?: { city?: string | null; state?: string | null } | null; committedTo?: Named; stars?: number | null; rating?: number | null; ranking?: number | null };

export function mapCbbdRecruit(r: CbbdRecruit): PlayerUpsert | null {
  if (r.id === undefined || !r.name || !r.year) return null;
  const to = nameOf(r.committedTo);
  return {
    source_key: `cbbd-r-${r.id}`, kind: 'recruit', name: r.name, position: r.position ?? null, class_year: r.year,
    school: r.school ?? null, hometown: [r.hometown?.city, r.hometown?.state].filter(Boolean).join(', ') || null,
    stars: r.stars ?? null, rating: r.rating ?? null, ranking: r.ranking ?? null,
    status: to === CBBD_TEAM ? 'committed' : to ? 'committed_elsewhere' : 'tracking',
    other_school: to && to !== CBBD_TEAM ? to : null,
  };
}

type CbbdPortal = { id?: number; year?: number; firstName?: string; lastName?: string; position?: string | null; origin?: Named; destination?: Named; stars?: number | null; rating?: number | null };

/** Portal entries involving NM State only; others return null. */
export function mapCbbdPortal(p: CbbdPortal): PlayerUpsert | null {
  const from = nameOf(p.origin), to = nameOf(p.destination);
  const out = from === CBBD_TEAM, into = to === CBBD_TEAM;
  if ((!out && !into) || p.id === undefined || !p.year) return null;
  const name = `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim();
  if (!name) return null;
  return {
    source_key: `cbbd-p-${p.id}`, kind: into ? 'transfer_in' : 'transfer_out', name, position: p.position ?? null, class_year: p.year,
    school: from, hometown: null, stars: p.stars ?? null, rating: p.rating ?? null, ranking: null,
    status: into ? 'committed' : to ? 'transferred' : 'in_portal', other_school: out ? to : null,
  };
}

type CbbdStat = { name?: string; position?: string | null; games?: number; starts?: number; minutes?: number; points?: number; assists?: number; steals?: number; blocks?: number;
  rebounds?: { total?: number }; fieldGoals?: { pct?: number | null }; threePointFieldGoals?: { pct?: number | null }; freeThrows?: { pct?: number | null } };

export function parseCbbdStats(json: unknown): { name: string; position: string | null; games: number; starts: number | null; minutes: number | null; points: number;
  rebounds: number | null; assists: number | null; steals: number | null; blocks: number | null; fg_pct: number | null; three_pct: number | null; ft_pct: number | null }[] {
  if (!Array.isArray(json)) return [];
  return (json as CbbdStat[]).filter((s) => s.name && (s.games ?? 0) > 0).map((s) => ({
    name: s.name!, position: s.position ?? null, games: s.games ?? 0, starts: s.starts ?? null, minutes: s.minutes ?? null, points: s.points ?? 0,
    rebounds: s.rebounds?.total ?? null, assists: s.assists ?? null, steals: s.steals ?? null, blocks: s.blocks ?? null,
    fg_pct: s.fieldGoals?.pct ?? null, three_pct: s.threePointFieldGoals?.pct ?? null, ft_pct: s.freeThrows?.pct ?? null,
  }));
}

type CbbdPoll = { pollType?: string; week?: number; seasonType?: string; pollDate?: string; ranking?: number | null };

/** Best and final AP ranking for a season (null when never ranked). */
export function summarizePolls(json: unknown, poll = 'AP Top 25'): { peak: number | null; final: number | null; weeks: number } {
  const rows = Array.isArray(json) ? (json as CbbdPoll[]).filter((r) => r.pollType === poll) : [];
  const ranked = rows.filter((r) => r.ranking != null);
  if (!ranked.length) return { peak: null, final: null, weeks: 0 };
  const last = [...rows].sort((a, b) => Date.parse(a.pollDate ?? '') - Date.parse(b.pollDate ?? '') || (a.week ?? 0) - (b.week ?? 0)).pop();
  return { peak: Math.min(...ranked.map((r) => r.ranking!)), final: last?.ranking ?? null, weeks: ranked.length };
}

type CbbdPick = { name?: string; year?: number; round?: number; pick?: number; overall?: number; draftTeam?: string; position?: string | null;
  sourceTeamCollegeId?: number | null; sourceTeamLocation?: string | null };

export function parseCbbdDraft(json: unknown): { name: string; year: number; round: number | null; pick: number | null; overall: number | null; pro_team: string | null; position: string | null }[] {
  if (!Array.isArray(json)) return [];
  return (json as CbbdPick[]).filter((p) => p.name && p.year && (p.sourceTeamCollegeId === CBBD_TEAM_ID || p.sourceTeamLocation === CBBD_TEAM))
    .map((p) => ({ name: p.name!, year: p.year!, round: p.round ?? null, pick: p.pick ?? null, overall: p.overall ?? null, pro_team: p.draftTeam ?? null, position: p.position ?? null }));
}

// ---------- Saving ----------

async function saveStats(env: Env, season: number, rows: ReturnType<typeof parseCbbdStats>) {
  if (!rows.length) return;
  await env.DB.batch(rows.map((r) => stmt(env,
    `INSERT OR REPLACE INTO player_season_stats (sport, season, name, position, games, starts, minutes, points, rebounds, assists, steals, blocks, fg_pct, three_pct, ft_pct, source)
     VALUES ('mbb', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'cbbd')`,
    season, r.name, r.position, r.games, r.starts, r.minutes, r.points, r.rebounds, r.assists, r.steals, r.blocks, r.fg_pct, r.three_pct, r.ft_pct)));
}

async function savePoll(env: Env, season: number, s: ReturnType<typeof summarizePolls>) {
  if (!s.weeks) return;
  await run(env, `INSERT OR REPLACE INTO season_polls (sport, season, poll, peak, final, weeks_ranked) VALUES ('mbb', ?, 'AP', ?, ?, ?)`, season, s.peak, s.final, s.weeks);
}

async function saveDraft(env: Env, rows: ReturnType<typeof parseCbbdDraft>) {
  if (!rows.length) return;
  await env.DB.batch(rows.map((r) => stmt(env,
    `INSERT OR REPLACE INTO draft_picks (sport, year, name, round, pick, overall, pro_team, position) VALUES ('mbb', ?, ?, ?, ?, ?, ?, ?)`,
    r.year, r.name, r.round, r.pick, r.overall, r.pro_team, r.position)));
}

const team = encodeURIComponent(CBBD_TEAM);
const thisEndingSeason = () => { const d = new Date(now()); return d.getUTCMonth() >= 6 ? d.getUTCFullYear() + 1 : d.getUTCFullYear(); };

/** One step of the one-time history import. Returns calls used. Walks each job newest to oldest, a few calls per run. */
export async function runCbbdHistory(env: Env, budget: number): Promise<number> {
  if (!env.CFBD_API_KEY || budget <= 0) return 0;
  let state: Record<string, number> = {};
  try { state = JSON.parse(await getSetting(env, 'cbbd_history') || '{}'); } catch { /* start over */ }
  if (state.paused && now() < state.paused) return 0;
  const top = thisEndingSeason();
  const jobs: { key: string; from: number; to: number; run: (y: number) => Promise<number | null> }[] = [
    // Games before ESPN's records (ESPN has 2001–02 on).
    { key: 'games', from: 2001, to: 1949, run: async (y) => { const r = await cbbd<unknown>(env, `/games?season=${y}&team=${team}`); await saveSeason(env, parseCbbdGames(r.data)); return r.remaining; } },
    { key: 'rosters', from: top, to: 2003, run: async (y) => { const r = await cbbd<unknown>(env, `/teams/roster?season=${y}&team=${team}`); await saveRoster(env, 'mbb', y - 1, 'cbbd', null, parseCbbdRoster(r.data)); return r.remaining; } },
    { key: 'stats', from: top, to: 2005, run: async (y) => { const r = await cbbd<unknown>(env, `/stats/player/season?season=${y}&team=${team}`); await saveStats(env, y - 1, parseCbbdStats(r.data)); return r.remaining; } },
    { key: 'polls', from: top, to: 1949, run: async (y) => { const r = await cbbd<unknown>(env, `/rankings?season=${y}&team=${team}`); await savePoll(env, y - 1, summarizePolls(r.data)); return r.remaining; } },
    { key: 'portal', from: top, to: 2021, run: async (y) => { const r = await cbbd<unknown[]>(env, `/recruiting/portal?season=${y}`); for (const x of r.data) { const p = mapCbbdPortal(x as CbbdPortal); if (p) await upsert(env, p, 'mbb'); } return r.remaining; } },
    { key: 'recruits', from: 1, to: 1, run: async () => { const r = await cbbd<unknown[]>(env, `/recruiting/players?team=${team}`); for (const x of r.data) { const p = mapCbbdRecruit(x as CbbdRecruit); if (p) await upsert(env, p, 'mbb'); } return r.remaining; } },
    { key: 'draft', from: top, to: 2001, run: async (y) => { const r = await cbbd<unknown>(env, `/draft/picks?year=${y}`); await saveDraft(env, parseCbbdDraft(r.data)); return r.remaining; } },
  ];
  let used = 0;
  for (const job of jobs) {
    let y = state[job.key] ?? job.from;
    while (y >= job.to && used < budget) {
      used++;
      try {
        const remaining = await job.run(y);
        if (remaining !== null && remaining < KEEP_IN_RESERVE) { state.paused = now() + 24 * 3_600_000; y--; break; }
      } catch (e) {
        await setSetting(env, 'cbbd_last_error', `${new Date().toISOString()} ${job.key} ${y}: ${String(e).slice(0, 200)}`);
        break; // try this season again next run
      }
      y--;
    }
    state[job.key] = y;
    if (used >= budget || state.paused) break;
  }
  await setSetting(env, 'cbbd_history', JSON.stringify(state));
  return used;
}

/** Daily: men's basketball recruits and transfer portal (one call each, every cycle at once), plus this season's roster, stats and AP poll. */
export async function syncCbbdDaily(env: Env): Promise<{ ok: boolean; added?: number; error?: string }> {
  if (!env.CFBD_API_KEY) return { ok: false, error: 'no key' };
  const last = Number(await getSetting(env, 'cbbd_daily_at')) || 0;
  if (now() - last < 20 * 3_600_000) return { ok: true, added: 0 };
  let added = 0;
  try {
    const recruits = await cbbd<unknown[]>(env, `/recruiting/players?team=${team}`);
    for (const r of recruits.data) { const p = mapCbbdRecruit(r as CbbdRecruit); if (p && (await upsert(env, p, 'mbb')) === 'added') added++; }
    const portal = await cbbd<unknown[]>(env, `/recruiting/portal?season=${thisEndingSeason()}`);
    for (const r of portal.data) { const p = mapCbbdPortal(r as CbbdPortal); if (p && (await upsert(env, p, 'mbb')) === 'added') added++; }
    const y = thisEndingSeason();
    const roster = await cbbd<unknown>(env, `/teams/roster?season=${y}&team=${team}`);
    await saveRoster(env, 'mbb', y - 1, 'cbbd', null, parseCbbdRoster(roster.data));
    const stats = await cbbd<unknown>(env, `/stats/player/season?season=${y}&team=${team}`);
    await saveStats(env, y - 1, parseCbbdStats(stats.data));
    const polls = await cbbd<unknown>(env, `/rankings?season=${y}&team=${team}`);
    await savePoll(env, y - 1, summarizePolls(polls.data));
    await setSetting(env, 'cbbd_daily_at', String(now()));
    return { ok: true, added };
  } catch (e) {
    await setSetting(env, 'cbbd_last_error', `${new Date().toISOString()} daily: ${String(e).slice(0, 200)}`);
    return { ok: false, error: String(e) };
  }
}

/** Season extras for the Time Machine page: AP poll, NBA draft picks that spring, and stat leaders. */
export async function seasonExtras(env: Env, sport: string, season: number) {
  const [poll, draft, leaders] = await Promise.all([
    all<{ peak: number | null; final: number | null; weeks_ranked: number }>(env, "SELECT peak, final, weeks_ranked FROM season_polls WHERE sport = ? AND season = ? AND poll = 'AP'", sport, season),
    all<{ name: string; round: number | null; pick: number | null; overall: number | null; pro_team: string | null }>(env,
      'SELECT name, round, pick, overall, pro_team FROM draft_picks WHERE sport = ? AND year = ? ORDER BY overall', sport, season + 1),
    all<{ name: string; position: string | null; games: number; points: number; rebounds: number | null; assists: number | null; fg_pct: number | null; three_pct: number | null; ft_pct: number | null }>(env,
      `SELECT name, position, games, points, rebounds, assists, fg_pct, three_pct, ft_pct FROM player_season_stats
        WHERE sport = ? AND season = ? AND games > 0 ORDER BY CAST(points AS REAL) / games DESC LIMIT 12`, sport, season),
  ]);
  return { poll: poll[0] ?? null, draft, leaders };
}
