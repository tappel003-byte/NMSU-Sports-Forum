import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { mapCbbdPortal, mapCbbdRecruit, parseCbbdDraft, parseCbbdGames, parseCbbdRoster, parseCbbdStats, summarizePolls } from '../../src/worker/lib/cbbd';

const fx = (f: string) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), 'utf8'));

describe('CollegeBasketballData (men\'s basketball), real samples', () => {
  it('games: 1997–98, NM State first, home/away from the team id', () => {
    const games = parseCbbdGames(fx('cbbd-games-1998.json'));
    expect(games.length).toBeGreaterThan(20);
    expect(games[0]).toMatchObject({ uid: 'cbbd:mbb:345315', opponent: 'New Mexico', home_away: 'away', nmsu_score: 79, opp_score: 80, result: 'L', time_tba: 1 });
    expect(games.every((g) => g.sport === 'mbb' && g.nmsu_score !== g.opp_score)).toBe(true);
  });
  it('roster: 2007–08 with height, weight, hometown and short positions', () => {
    const rows = parseCbbdRoster(fx('cbbd-roster-2008.json'));
    const pope = rows.find((r) => r.name === 'Herb Pope')!;
    expect(pope).toMatchObject({ jersey: '15', position: 'F', height: '6-8', weight: 236, hometown: 'Aliquippa, PA', class_year: null });
    expect(rows.length).toBeGreaterThan(10);
  });
  it('recruits: commitments to NM State', () => {
    const r = fx('cbbd-recruits-sample.json').map(mapCbbdRecruit);
    expect(r[0]).toMatchObject({ source_key: 'cbbd-r-37937', kind: 'recruit', name: 'Jacob Canton', class_year: 2027, stars: 3, ranking: 225, status: 'committed', hometown: 'Lanham, MD' });
  });
  it('portal: only moves involving NM State, in or out', () => {
    const rows = fx('cbbd-portal-sample.json').map(mapCbbdPortal).filter(Boolean);
    expect(rows.length).toBe(11); // the Cincinnati → Florida State sample row is not ours
    const dudley = rows.find((p: { name: string }) => p.name === 'DJ Dudley');
    expect(dudley).toMatchObject({ kind: 'transfer_in', school: 'Louisiana Tech', status: 'committed' });
    const malonga = rows.find((p: { name: string; kind: string }) => p.name === 'Cyr Malonga' && p.kind === 'transfer_out');
    expect(malonga).toMatchObject({ status: 'transferred', other_school: 'Wichita State' });
  });
  it('season stats: totals for per-game leaders (Sir\'Jabari Rice 2021–22: 381 points in 32 games)', () => {
    const rows = parseCbbdStats(fx('cbbd-stats-2022.json'));
    expect(rows.find((r) => r.name === "Sir'Jabari Rice")).toMatchObject({ games: 32, points: 381 });
    expect(rows.every((r) => r.games > 0 && typeof r.points === 'number')).toBe(true);
  });
  it('AP poll: 1969–70 Final Four team ranked as high as #3', () => {
    const s = summarizePolls(fx('cbbd-polls-1970.json'));
    expect(s.peak).toBe(3);
    expect(s.weeks).toBe(15);
    expect(summarizePolls([])).toEqual({ peak: null, final: null, weeks: 0 });
  });
  it('NBA draft: only NM State players (Pascal Siakam, 2016, #27, Toronto)', () => {
    expect(parseCbbdDraft(fx('cbbd-draft-2016.json'))).toEqual([{ name: 'Pascal Siakam', year: 2016, round: 1, pick: 27, overall: 27, pro_team: 'Toronto Raptors', position: 'PF' }]);
  });
});
