import { NextResponse } from 'next/server';
import { translateTransaction } from '@/lib/fetcher';

const NBA_COM_URL = 'https://stats.nba.com/js/data/playermovement/NBA_Player_Movement.json';
const ESPN_URL = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/transactions?limit=300';

// NBA.com team ID → abbreviation / display name
const TEAM_MAP: Record<number, { abbr: string; name: string }> = {
  1610612737: { abbr: 'ATL', name: 'Atlanta Hawks' },
  1610612738: { abbr: 'BOS', name: 'Boston Celtics' },
  1610612751: { abbr: 'BKN', name: 'Brooklyn Nets' },
  1610612766: { abbr: 'CHA', name: 'Charlotte Hornets' },
  1610612741: { abbr: 'CHI', name: 'Chicago Bulls' },
  1610612739: { abbr: 'CLE', name: 'Cleveland Cavaliers' },
  1610612742: { abbr: 'DAL', name: 'Dallas Mavericks' },
  1610612743: { abbr: 'DEN', name: 'Denver Nuggets' },
  1610612765: { abbr: 'DET', name: 'Detroit Pistons' },
  1610612744: { abbr: 'GSW', name: 'Golden State Warriors' },
  1610612745: { abbr: 'HOU', name: 'Houston Rockets' },
  1610612754: { abbr: 'IND', name: 'Indiana Pacers' },
  1610612746: { abbr: 'LAC', name: 'Los Angeles Clippers' },
  1610612747: { abbr: 'LAL', name: 'Los Angeles Lakers' },
  1610612763: { abbr: 'MEM', name: 'Memphis Grizzlies' },
  1610612748: { abbr: 'MIA', name: 'Miami Heat' },
  1610612749: { abbr: 'MIL', name: 'Milwaukee Bucks' },
  1610612750: { abbr: 'MIN', name: 'Minnesota Timberwolves' },
  1610612740: { abbr: 'NOP', name: 'New Orleans Pelicans' },
  1610612752: { abbr: 'NYK', name: 'New York Knicks' },
  1610612760: { abbr: 'OKC', name: 'Oklahoma City Thunder' },
  1610612753: { abbr: 'ORL', name: 'Orlando Magic' },
  1610612755: { abbr: 'PHI', name: 'Philadelphia 76ers' },
  1610612756: { abbr: 'PHX', name: 'Phoenix Suns' },
  1610612757: { abbr: 'POR', name: 'Portland Trail Blazers' },
  1610612758: { abbr: 'SAC', name: 'Sacramento Kings' },
  1610612759: { abbr: 'SAS', name: 'San Antonio Spurs' },
  1610612761: { abbr: 'TOR', name: 'Toronto Raptors' },
  1610612762: { abbr: 'UTA', name: 'Utah Jazz' },
  1610612764: { abbr: 'WAS', name: 'Washington Wizards' },
};

// NBA.com descriptions start with "Team Name verb ..." — strip it and normalize to ESPN-style
function normalizeNbaDesc(raw: string, teamName: string): string {
  let s = raw.trim().replace(/\.$/, '');
  if (teamName && s.toLowerCase().startsWith(teamName.toLowerCase())) {
    s = s.slice(teamName.length).trim();
  }
  // Normalize NBA.com verbs → ESPN-compatible verbs
  s = s
    .replace(/^received\b/i, 'Acquired')
    .replace(/^traded\b/i, 'Traded')
    .replace(/^waived\b/i, 'Waived')
    .replace(/^signed\b/i, 'Signed')
    .replace(/^re-signed\b/i, 'Re-signed')
    .replace(/^converted the contract of\b/i, 'Converted the contract of');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchNbaCom(): Promise<any[]> {
  const r = await fetch(NBA_COM_URL, {
    headers: {
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      'Referer': 'https://www.nba.com/',
      'Origin': 'https://www.nba.com',
    },
    signal: AbortSignal.timeout(12000),
    next: { revalidate: 300 },
  });
  if (!r.ok) throw new Error(`NBA.com ${r.status}`);
  const data = await r.json();
  const rows: any[] = data?.NBA_Player_Movement?.rows ?? [];

  // Filter to current season (2025-26) and beyond
  const rows2026 = rows.filter(row =>
    String(row.TRANSACTION_DATE ?? '').startsWith('2025') ||
    String(row.TRANSACTION_DATE ?? '').startsWith('2026')
  );

  return rows2026.map((row, i) => {
    const teamId = Math.round(Number(row.TEAM_ID ?? 0));
    const teamInfo = TEAM_MAP[teamId] ?? { abbr: String(row.TEAM_SLUG ?? '').toUpperCase().slice(0, 3), name: String(row.TEAM_SLUG ?? '') };
    const rawDesc = String(row.TRANSACTION_DESCRIPTION ?? '');
    const normalized = normalizeNbaDesc(rawDesc, teamInfo.name);
    const txType = String(row.Transaction_Type ?? '');
    return {
      id: `nba-${i}-${teamId}-${String(row.TRANSACTION_DATE).slice(0, 10)}`,
      date: String(row.TRANSACTION_DATE ?? '').slice(0, 10),
      team: teamInfo.abbr,
      teamName: teamInfo.name,
      description: rawDesc,
      descriptionJa: translateTransaction(normalized + '.'),
      type: txType === 'Trade' ? 'トレード' : txType === 'Waive' ? 'ウェイブ' : '契約・その他',
    };
  }).sort((a, b) => b.date.localeCompare(a.date));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchEspn(): Promise<any[]> {
  const r = await fetch(ESPN_URL, {
    headers: { 'user-agent': 'NBA-Roster-Cap-Dashboard/1.0' },
    signal: AbortSignal.timeout(10000),
    next: { revalidate: 300 },
  });
  if (!r.ok) throw new Error(`ESPN ${r.status}`);
  const data = await r.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data.transactions ?? []).map((x: any, i: number) => ({
    id: String(x.id ?? `espn-tx-${i}`),
    date: (x.date ?? '').slice(0, 10),
    team: x.team?.abbreviation ?? '',
    teamName: x.team?.displayName ?? '',
    description: x.description ?? '',
    descriptionJa: translateTransaction(x.description ?? ''),
    type: /trade|traded|acquired/i.test(x.description ?? '') ? 'トレード' : '契約・その他',
  }));
}

export async function GET() {
  try {
    const transactions = await fetchNbaCom();
    return NextResponse.json({ transactions, source: 'nba.com' });
  } catch (e) {
    // Fallback to ESPN
    try {
      const transactions = await fetchEspn();
      return NextResponse.json({ transactions, source: 'espn-fallback' });
    } catch (e2) {
      return NextResponse.json({ error: String(e2) }, { status: 500 });
    }
  }
}
