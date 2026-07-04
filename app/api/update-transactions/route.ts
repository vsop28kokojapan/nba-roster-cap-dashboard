import { NextResponse } from 'next/server';
import { translateTransaction } from '@/lib/fetcher';
import { getLatestData, writeLatestData } from '@/lib/supabase';

export const maxDuration = 30;

const ESPN_TX = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/transactions';
const NBA_TX  = 'https://stats.nba.com/stats/leaguetransactions';

// ESPN transactions → 統一フォーマット
async function fromEspn(seasonStart: number): Promise<import('@/lib/types').Transaction[]> {
  const url = `${ESPN_TX}?limit=500&season=${seasonStart}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, cache: 'no-store' });
  if (!res.ok) throw new Error(`ESPN TX ${res.status}`);
  const json = await res.json();
  return (json.transactions as Record<string, unknown>[] ?? []).map((x, i) => ({
    id:            `${x.date}-${(x.team as Record<string, string> | undefined)?.abbreviation ?? 'NBA'}-${i}`,
    date:          x.date as string,
    team:          (x.team as Record<string, string> | undefined)?.abbreviation ?? 'NBA',
    teamName:      (x.team as Record<string, string> | undefined)?.displayName ?? 'NBA',
    description:   x.description as string,
    descriptionJa: translateTransaction(x.description as string),
    type:          classifyType(x.description as string),
  }));
}

// NBA公式 stats API → 統一フォーマット（ESPNフォールバック用）
async function fromNbaStats(season: string): Promise<import('@/lib/types').Transaction[]> {
  const url = `${NBA_TX}?LeagueID=00&Season=${season}&Sorter=TRANSACTION_DATE&Direction=DESC`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':         'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      'Referer':            'https://www.nba.com/',
      'x-nba-stats-origin': 'fetch',
      'x-nba-stats-token':  'true',
      'Accept':             'application/json',
    },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`NBA stats TX ${res.status}`);
  const json = await res.json();
  const rs = (json.resultSets as Array<{ name: string; headers: string[]; rowSet: unknown[][] }>)
    ?.find(r => r.name === 'LeagueTransactions');
  if (!rs) return [];

  const h = rs.headers;
  const idx = (k: string) => h.indexOf(k);
  const iDate  = idx('TRANSACTION_DATE');
  const iType  = idx('TRANSACTION_TYPE');
  const iPname = idx('PLAYER_NAME');
  const iFCity = idx('FROM_TEAM_CITY');
  const iFName = idx('FROM_TEAM_NAME');
  const iTCity = idx('TEAM_CITY');
  const iTName = idx('TEAM_NAME');
  const iTAbbr = idx('TEAM_ABBREVIATION');

  return rs.rowSet.map((row, i) => {
    const date     = String(row[iDate] ?? '').slice(0, 10);
    const txType   = String(row[iType] ?? '');
    const player   = String(row[iPname] ?? '');
    const fromCity = String(row[iFCity] ?? '');
    const fromName = String(row[iFName] ?? '');
    const toCity   = String(row[iTCity] ?? '');
    const toName   = String(row[iTName] ?? '');
    const toAbbr   = String(row[iTAbbr] ?? 'NBA');
    const from     = fromCity && fromName ? `${fromCity} ${fromName}` : null;
    const to       = toCity && toName     ? `${toCity} ${toName}`     : null;

    // 英語description を合成して既存のtranslateTransactionを流用
    let desc = player;
    if (/trade/i.test(txType)) {
      desc = from ? `Acquired ${player} from ${from}` : `Traded ${player} to ${to ?? 'Unknown'}`;
    } else if (/sign/i.test(txType)) {
      desc = `Signed ${player} to a contract`;
    } else if (/waiv|releas/i.test(txType)) {
      desc = `Waived ${player}`;
    }

    return {
      id:            `nba-${date}-${toAbbr}-${i}`,
      date,
      team:          toAbbr,
      teamName:      to ?? 'NBA',
      description:   desc,
      descriptionJa: translateTransaction(desc),
      type:          classifyType(txType),
    };
  });
}

function classifyType(s = ''): string {
  if (/trade|traded|acquired/i.test(s)) return 'トレード';
  if (/sign|contract|waiv|releas/i.test(s)) return '契約・ウェイブ';
  return 'その他';
}

async function runUpdate(req: Request) {
  const isCron = req.headers.get('x-vercel-cron') === '1';
  const authHeader = req.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;

  if (!isCron && cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  const now = new Date();
  const seasonStart = now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1;
  const season = `${seasonStart}-${String(seasonStart + 1).slice(-2)}`;

  // NBAオフィシャル優先、失敗時はESPNにフォールバック
  let transactions: import('@/lib/types').Transaction[];
  let source: string;
  try {
    transactions = await fromNbaStats(season);
    source = 'NBA Stats API';
  } catch {
    transactions = await fromEspn(seasonStart);
    source = 'ESPN';
  }

  const current = await getLatestData();
  current.transactions = transactions;
  current.meta.updatedAt = now.toISOString();
  await writeLatestData(current);

  return NextResponse.json({
    ok: true,
    source,
    count: transactions.length,
    updatedAt: current.meta.updatedAt,
  });
}

export const GET = runUpdate;
export const POST = runUpdate;
