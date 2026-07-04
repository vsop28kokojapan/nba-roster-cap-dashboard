import { NextResponse } from 'next/server';
import { fetchNbaData } from '@/lib/fetcher';
import { getLatestData, writeLatestData } from '@/lib/supabase';
import type { FreeAgent, Transaction } from '@/lib/types';

export const maxDuration = 60;

// "Waived F/G/C Pete Nance." や "Waived Gs Pat Connaughton and Mike Conley." から
// 選手名を抽出する。
function extractWaivedNames(transactions: Transaction[]): Array<{ name: string; lastTeam: string; lastTeamName: string }> {
  const result: Array<{ name: string; lastTeam: string; lastTeamName: string }> = [];
  for (const tx of transactions) {
    const desc = tx.description ?? '';
    // "Waived" で始まる文（複数文ある場合はその部分だけ）を対象にする
    const segments = desc.split(/\.\s+/);
    for (const seg of segments) {
      const m = seg.match(/^Waived\s+(?:[GFC]s?\s+)?(.+)$/i);
      if (!m) continue;
      // "Pat Connaughton and Mike Conley" → ['Pat Connaughton', 'Mike Conley']
      const names = m[1].split(/\s+and\s+/i);
      for (const rawName of names) {
        // 先頭のポジション略語を除去: "F Jeremy Sochan" → "Jeremy Sochan"
        const clean = rawName.replace(/^[GFC]s?\s+/, '').replace(/\.$/, '').trim();
        if (clean && clean.length > 3 && /^[A-Z]/.test(clean)) {
          result.push({ name: clean, lastTeam: tx.team, lastTeamName: tx.teamName });
        }
      }
    }
  }
  return result;
}

async function runUpdate(req: Request) {
  const isCron = req.headers.get('x-vercel-cron') === '1';
  const isPost = req.method === 'POST';
  const authHeader = req.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;

  if (!isCron && !isPost && cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    // 旧データを先取得（高速 ~100ms）してから遅いESPN fetchを実行することで
    // 60秒制限内に収める
    let prevData: { players: FreeAgent[]; freeAgents: FreeAgent[] } | null = null;
    try {
      const prev = await getLatestData();
      const teamNameMap0 = new Map((prev.teams ?? []).map(t => [t.abbreviation, t.name]));
      prevData = {
        players: (prev.players ?? []).map(p => ({
          id: p.id,
          name: p.name,
          position: p.position,
          age: p.age,
          lastTeam: p.team,
          lastTeamName: teamNameMap0.get(p.team) ?? p.team,
          lastSalary: p.salary,
          headshot: p.headshot,
          profile: p.profile,
          contractType: p.contractType,
        })),
        freeAgents: prev.freeAgents ?? [],
      };
    } catch { /* 初回 or Supabase接続失敗 */ }

    const data = await fetchNbaData();

    const newPlayerIds = new Set(data.players.map(p => p.id));
    const newPlayerNames = new Set(data.players.map(p => p.name.toLowerCase()));
    const teamNameMap = new Map(data.teams.map(t => [t.abbreviation, t.name]));

    const seen = new Set<string>();
    const freeAgents: FreeAgent[] = [];

    function addFA(fa: FreeAgent) {
      if (seen.has(fa.id) || seen.has(fa.name.toLowerCase())) return;
      seen.add(fa.id);
      seen.add(fa.name.toLowerCase());
      freeAgents.push(fa);
    }

    // ① 旧ロスターにいて新ロスターにいない選手（差分ベースFA）
    if (prevData) {
      for (const p of prevData.players) {
        if (!newPlayerIds.has(p.id)) {
          addFA({ ...p, lastTeamName: teamNameMap.get(p.lastTeam) ?? p.lastTeamName });
        }
      }
    }

    // ② 前回計算済みFAのうち、まだどこにも所属していない選手をキャリーオーバー
    if (prevData) {
      for (const f of prevData.freeAgents) {
        if (!newPlayerIds.has(f.id) && !newPlayerNames.has(f.name.toLowerCase())) {
          addFA(f);
        }
      }
    }

    // ③ トランザクション「Waived」からFA抽出（直近90日以内のウェイブ）
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const waivedEntries = extractWaivedNames(
      data.transactions.filter(tx => tx.date.slice(0, 10) >= cutoff)
    );
    for (const { name, lastTeam, lastTeamName } of waivedEntries) {
      if (!newPlayerNames.has(name.toLowerCase())) {
        addFA({
          id: `waived-${name.toLowerCase().replace(/\s+/g, '-')}`,
          name,
          position: '',
          age: null,
          lastTeam,
          lastTeamName: teamNameMap.get(lastTeam) ?? lastTeamName,
          lastSalary: null,
          headshot: '',
          profile: '',
          contractType: null,
        });
      }
    }

    data.freeAgents = freeAgents;

    await writeLatestData(data);
    return NextResponse.json({
      ok: true,
      updatedAt: data.meta.updatedAt,
      freeAgentsCount: freeAgents.length,
    });
  } catch (e) {
    console.error('Update failed:', e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

export const GET = runUpdate;
export const POST = runUpdate;
