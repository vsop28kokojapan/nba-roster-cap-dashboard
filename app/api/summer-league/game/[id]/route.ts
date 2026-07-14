import { NextResponse } from 'next/server';

const LEAGUES: Record<string, string> = {
  'las-vegas': 'nba-summer-las-vegas',
  'california': 'nba-summer-california',
  'utah': 'nba-summer-utah',
};
const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports/basketball';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const leagueKey = searchParams.get('league') ?? 'las-vegas';
  const leagueSlug = LEAGUES[leagueKey] ?? LEAGUES['las-vegas'];
  const ESPN = `${ESPN_BASE}/${leagueSlug}`;

  try {
    const r = await fetch(`${ESPN}/summary?event=${id}`, {
      headers: { 'user-agent': 'NBA-Roster-Cap-Dashboard/1.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(`ESPN ${r.status}`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await r.json();

    const bx = data.boxscore ?? {};
    const header = data.header ?? {};
    const comp = (header.competitions ?? [])[0] ?? {};
    const competitors = comp.competitors ?? [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const teamBoxScores = (bx.players ?? []).map((teamGroup: any) => {
      const stats = teamGroup.statistics ?? [];
      const mainStats = stats[0] ?? {};
      return {
        team: {
          abbr: teamGroup.team?.abbreviation ?? '',
          name: teamGroup.team?.shortDisplayName ?? teamGroup.team?.displayName ?? '',
          logo: teamGroup.team?.logo ?? '',
          color: teamGroup.team?.color ?? '1d1160',
        },
        labels: mainStats.labels ?? [],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        athletes: (mainStats.athletes ?? []).map((a: any) => ({
          id: a.athlete?.id ?? '',
          name: a.athlete?.displayName ?? '',
          position: a.athlete?.position?.abbreviation ?? '',
          headshot: a.athlete?.headshot?.href ?? '',
          profile: a.athlete?.id ? `https://www.espn.com/nba/player/_/id/${a.athlete.id}` : '',
          starter: !!a.starter,
          stats: a.stats ?? [],
          active: a.active !== false,
          didNotPlay: !!a.didNotPlay,
        })),
      };
    });

    const scoreComp = competitors.map((c: any) => ({
      abbr: c.team?.abbreviation,
      score: c.score,
      winner: c.winner,
    }));

    return NextResponse.json({ teamBoxScores, scoreComp });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
