import { NextResponse } from 'next/server';
import { translateTransaction } from '@/lib/fetcher';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';

// ESPN uses non-standard abbreviations for some teams
const ABBR_MAP: Record<string, string> = {
  UTAH: 'UTA', SA: 'SAS', GS: 'GSW', NY: 'NYK', NO: 'NOP',
  WSH: 'WAS', PHO: 'PHX', BKN: 'BKN',
};
function normalizeAbbr(a: string) { return ABBR_MAP[a] ?? a; }

export async function GET() {
  try {
    const r = await fetch(`${ESPN}/transactions?limit=300`, {
      headers: { 'user-agent': 'NBA-Roster-Cap-Dashboard/1.0' },
      signal: AbortSignal.timeout(10000),
      next: { revalidate: 300 }, // cache 5 min on Vercel edge
    });
    if (!r.ok) throw new Error(`ESPN ${r.status}`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await r.json();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const transactions = (data.transactions ?? []).map((x: any, i: number) => ({
      id: String(x.id ?? `espn-tx-${i}`),
      date: (x.date ?? '').slice(0, 10),
      team: normalizeAbbr(x.team?.abbreviation ?? ''),
      teamName: x.team?.displayName ?? '',
      description: x.description ?? '',
      descriptionJa: translateTransaction(x.description ?? ''),
      type: /trade|traded|acquired/i.test(x.description ?? '') ? 'トレード' : '契約・その他',
    }));
    return NextResponse.json({ transactions });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
