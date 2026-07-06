import { NextResponse } from 'next/server';

// Temporary diagnostic endpoint — tests whether Vercel can reach NBA.com player movement data
export async function GET() {
  const url = 'https://stats.nba.com/js/data/playermovement/NBA_Player_Movement.json';
  const start = Date.now();

  try {
    const r = await fetch(url, {
      headers: {
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Referer': 'https://www.nba.com/',
        'Origin': 'https://www.nba.com',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(12000),
    });

    const elapsed = Date.now() - start;

    if (!r.ok) {
      return NextResponse.json({ ok: false, status: r.status, elapsed });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await r.json();
    const rows = data?.NBA_Player_Movement?.rows ?? [];
    const rows2026 = rows.filter((r: any) => String(r.TRANSACTION_DATE ?? '').startsWith('2026'));

    return NextResponse.json({
      ok: true,
      status: r.status,
      elapsed,
      totalRows: rows.length,
      rows2026: rows2026.length,
      latest3: rows2026.slice(0, 3).map((r: any) => ({
        date: String(r.TRANSACTION_DATE).slice(0, 10),
        type: r.Transaction_Type,
        desc: String(r.TRANSACTION_DESCRIPTION).slice(0, 80),
      })),
    });
  } catch (e) {
    return NextResponse.json({
      ok: false,
      error: String(e),
      elapsed: Date.now() - start,
    });
  }
}
