import { NextResponse } from 'next/server';
import { translateTransaction } from '@/lib/fetcher';
import { getLatestData, writeLatestData } from '@/lib/supabase';

export const maxDuration = 30;

const ESPN_TX = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/transactions';

// seasonパラメータなしで叩くと常に最新シーズン（オフシーズン含む）を返す
async function fromEspn(): Promise<import('@/lib/types').Transaction[]> {
  const res = await fetch(`${ESPN_TX}?limit=500`, { cache: 'no-store' });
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

  const transactions = await fromEspn();

  const current = await getLatestData();
  current.transactions = transactions;
  current.meta.updatedAt = new Date().toISOString();
  await writeLatestData(current);

  return NextResponse.json({
    ok: true,
    source: 'ESPN',
    count: transactions.length,
    updatedAt: current.meta.updatedAt,
  });
}

export const GET = runUpdate;
export const POST = runUpdate;
