import { NextResponse } from 'next/server';

const LEAGUES: Record<string, string> = {
  'las-vegas': 'nba-summer-las-vegas',
  'california': 'nba-summer-california',
  'utah': 'nba-summer-utah',
};
const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports/basketball';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapGame(e: any) {
  const comp = e.competitions[0];
  const home = comp.competitors.find((c: any) => c.homeAway === 'home');
  const away = comp.competitors.find((c: any) => c.homeAway === 'away');
  const state: string = comp.status.type.state;
  return {
    id: e.id,
    date: e.date,
    homeTeam: {
      abbr: home.team.abbreviation,
      name: home.team.shortDisplayName,
      fullName: home.team.displayName,
      logo: home.team.logo ?? '',
      color: home.team.color ?? '1d1160',
      score: state !== 'pre' ? parseInt(home.score) || 0 : null,
    },
    awayTeam: {
      abbr: away.team.abbreviation,
      name: away.team.shortDisplayName,
      fullName: away.team.displayName,
      logo: away.team.logo ?? '',
      color: away.team.color ?? '1d1160',
      score: state !== 'pre' ? parseInt(away.score) || 0 : null,
    },
    state,
    statusDetail: comp.status.type.detail ?? '',
    shortDetail: comp.status.type.shortDetail ?? '',
    venue: comp.venue?.fullName ?? 'Thomas & Mack Center',
  };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const date = searchParams.get('date');
  const leagueKey = searchParams.get('league') ?? 'las-vegas';
  const leagueSlug = LEAGUES[leagueKey] ?? LEAGUES['las-vegas'];
  const ESPN = `${ESPN_BASE}/${leagueSlug}`;

  try {
    const url = date
      ? `${ESPN}/scoreboard?dates=${date}`
      : `${ESPN}/scoreboard`;
    const r = await fetch(url, {
      headers: { 'user-agent': 'NBA-Roster-Cap-Dashboard/1.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(`ESPN ${r.status}`);
    const data = await r.json();
    const games = (data.events ?? []).map(mapGame);
    return NextResponse.json({ date: date ?? 'today', games });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
