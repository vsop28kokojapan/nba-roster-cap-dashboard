export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';

const ESPN_SB = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard';

interface SeriesData { winner: string; loser: string; winsW: number; winsL: number }
interface CupGame { round: string; winner: string; loser: string }
interface PlayinGame { round: string; conf: string; winner: string; loser: string; scoreW: string; scoreL: string }
interface CupGroupEntry { abbr: string; wins: number; losses: number }

function extractTeams(comp: Record<string, unknown>) {
  const comps = (comp.competitors as Record<string, unknown>[]) ?? [];
  return comps.map(c => ({
    abbr: String((c.team as Record<string, unknown>)?.abbreviation ?? ''),
    won: Boolean(c.winner),
    score: String((c as Record<string, unknown>).score ?? ''),
  })).filter(t => t.abbr.length > 0);
}

function getHeadline(comp: Record<string, unknown>): string {
  const notes = (comp.notes as Array<Record<string, unknown> | string>) ?? [];
  return notes.map(n => typeof n === 'string' ? n : String(n.headline ?? '')).join(' ');
}

function isCompleted(comp: Record<string, unknown>): boolean {
  const stype = ((comp.status as Record<string, unknown>)?.type as Record<string, unknown>) ?? {};
  return Boolean(stype.completed);
}

async function fetchEvents(url: string): Promise<Record<string, unknown>[]> {
  try {
    const r = await fetch(url, { next: { revalidate: 3600 } });
    if (!r.ok) return [];
    const d = await r.json();
    return (d.events ?? []) as Record<string, unknown>[];
  } catch { return []; }
}

// ESPN scoreboard does NOT support date ranges — fetch each day individually
async function fetchEventsByDays(year: number, month: number, days: number[]): Promise<Record<string, unknown>[]> {
  const mm = String(month).padStart(2, '0');
  const results = await Promise.all(
    days.map(day => {
      const dd = String(day).padStart(2, '0');
      return fetchEvents(`${ESPN_SB}?dates=${year}${mm}${dd}&limit=50`);
    })
  );
  return results.flat();
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const season = searchParams.get('season') ?? '2025-26';
  const baseYear = parseInt(season.split('-')[0]);
  const endYear = baseYear + 1;

  // Cup knockout: QFs/SFs/Finals happen in first ~2 weeks of December
  const cupDecDays = Array.from({ length: 15 }, (_, i) => i + 1); // Dec 1-15
  // Play-in: typically April 13-22
  const playinDays = Array.from({ length: 10 }, (_, i) => i + 13); // Apr 13-22
  // Playoffs: April 18 – June 30 (fetch by day, batch by weeks to stay within maxDuration)
  const playoffAprilDays = Array.from({ length: 13 }, (_, i) => i + 18); // Apr 18-30
  const playoffMayDays  = Array.from({ length: 31 }, (_, i) => i + 1);   // May 1-31
  const playoffJuneDays = Array.from({ length: 22 }, (_, i) => i + 1);   // Jun 1-22

  // ── Fetch all data in parallel ────────────────────────────────────────────
  const [cupDecEvents, playinEvents, playoffApr, playoffMay, playoffJun] = await Promise.all([
    // Cup knockout (Dec 1-15)
    fetchEventsByDays(baseYear, 12, cupDecDays),
    // Play-in games (Apr 13-22)
    fetchEventsByDays(endYear, 4, playinDays),
    // Playoffs April
    fetchEventsByDays(endYear, 4, playoffAprilDays),
    // Playoffs May
    fetchEventsByDays(endYear, 5, playoffMayDays),
    // Playoffs June
    fetchEventsByDays(endYear, 6, playoffJuneDays),
  ]);

  const playoffEvents = [...playoffApr, ...playoffMay, ...playoffJun];
  const cupDec = cupDecEvents;

  // ── Playoff series ────────────────────────────────────────────────────────
  const matchups = new Map<string, Map<string, number>>();
  for (const e of playoffEvents) {
    const comp = (e.competitions as Record<string, unknown>[])?.[0];
    if (!comp || !isCompleted(comp as Record<string, unknown>)) continue;
    const teams = extractTeams(comp as Record<string, unknown>);
    if (teams.length !== 2) continue;
    const key = teams.map(t => t.abbr).sort().join('|');
    if (!matchups.has(key)) matchups.set(key, new Map());
    const wins = matchups.get(key)!;
    for (const t of teams) {
      if (t.won) wins.set(t.abbr, (wins.get(t.abbr) ?? 0) + 1);
    }
  }

  const rawSeries: SeriesData[] = [];
  for (const [key, wins] of matchups) {
    const [a, b] = key.split('|');
    const wa = wins.get(a) ?? 0;
    const wb = wins.get(b) ?? 0;
    const total = wa + wb;
    if (total < 4) continue;
    if (wa === wb) continue; // handle ties below
    const winner = wa > wb ? a : b;
    const loser = wa > wb ? b : a;
    const winsW = Math.max(wa, wb);
    const winsL = Math.min(wa, wb);
    if (winsW < 4) continue;
    rawSeries.push({ winner, loser, winsW, winsL });
  }

  // Resolve tied matchups (DET 4 - ORL 4): if one team appears as loser later, they won this
  for (const [key, wins] of matchups) {
    const [a, b] = key.split('|');
    const wa = wins.get(a) ?? 0;
    const wb = wins.get(b) ?? 0;
    if (wa !== wb || wa < 4) continue;
    const aLostLater = rawSeries.some(s => s.loser === a && s.winner !== b);
    const bLostLater = rawSeries.some(s => s.loser === b && s.winner !== a);
    if (aLostLater && !bLostLater) rawSeries.push({ winner: a, loser: b, winsW: 4, winsL: 4 });
    else if (bLostLater && !aLostLater) rawSeries.push({ winner: b, loser: a, winsW: 4, winsL: 4 });
  }

  const seenPairs = new Set<string>();
  const series: SeriesData[] = [];
  for (const s of rawSeries) {
    const pairKey = [s.winner, s.loser].sort().join('|');
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);
    series.push({ ...s, winsW: Math.min(s.winsW, 4) });
  }

  // ── Play-in games ─────────────────────────────────────────────────────────
  const playin: PlayinGame[] = [];
  for (const e of playinEvents) {
    const comp = (e.competitions as Record<string, unknown>[])?.[0];
    if (!comp || !isCompleted(comp as Record<string, unknown>)) continue;
    const headline = getHeadline(comp as Record<string, unknown>);
    if (!headline.includes('Play-In')) continue;
    const teams = extractTeams(comp as Record<string, unknown>);
    if (teams.length !== 2) continue;
    const winner = teams.find(t => t.won);
    const loser = teams.find(t => !t.won);
    if (!winner || !loser) continue;

    let round = '';
    let conf = '';
    if (headline.includes('East')) conf = 'East';
    else if (headline.includes('West')) conf = 'West';
    if (headline.includes('9th') || headline.includes('10th')) round = '9v10';
    else if (headline.includes('7th') || headline.includes('8th Place')) round = '7v8';
    else if (headline.includes('8th Seed')) round = 'consolation';
    if (!round || !conf) continue;

    playin.push({ round, conf, winner: winner.abbr, loser: loser.abbr, scoreW: winner.score, scoreL: loser.score });
  }

  // Cup group play: ESPN scoreboard doesn't expose group-stage cup notes,
  // so we skip group standings (cupGroup stays empty)
  const cupGroup: CupGroupEntry[] = [];

  // ── NBA Cup knockout ──────────────────────────────────────────────────────
  const cup: CupGame[] = [];
  for (const e of cupDec) {
    const comp = (e.competitions as Record<string, unknown>[])?.[0];
    if (!comp || !isCompleted(comp as Record<string, unknown>)) continue;
    const headline = getHeadline(comp as Record<string, unknown>);
    if (!headline.includes('Cup')) continue;
    const teams = extractTeams(comp as Record<string, unknown>);
    if (teams.length !== 2) continue;
    const winner = teams.find(t => t.won)?.abbr ?? null;
    const loser = teams.find(t => !t.won)?.abbr ?? null;
    if (!winner || !loser) continue;
    let round = '';
    if (headline.includes('Championship')) round = 'Final';
    else if (headline.includes('Semifinal')) round = 'Semifinal';
    else if (headline.includes('Quarterfinal')) round = 'Quarterfinal';
    else continue;
    cup.push({ round, winner, loser });
  }

  return NextResponse.json({ series, cup, playin, cupGroup });
}
