import { NextResponse } from 'next/server';
import { fetchNbaData } from '@/lib/fetcher';
import { getLatestData, writeLatestData } from '@/lib/supabase';
import type { FreeAgent } from '@/lib/types';

export const maxDuration = 60;

async function runUpdate(req: Request) {
  const isCron = req.headers.get('x-vercel-cron') === '1';
  const isPost = req.method === 'POST';
  const authHeader = req.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;

  // POSTはサイト上の手動ボタンから呼ばれるため認証不要。
  // GETはCronまたはCRON_SECRETを持つ外部呼び出しのみ許可。
  if (!isCron && !isPost && cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    const data = await fetchNbaData();

    // 旧ロスターと比較してFA（どのチームにも所属しない選手）を計算
    try {
      const prev = await getLatestData();
      const newPlayerIds = new Set(data.players.map(p => p.id));
      const teamNameMap = new Map(data.teams.map(t => [t.abbreviation, t.name]));
      const freeAgents: FreeAgent[] = (prev.players ?? [])
        .filter(p => !newPlayerIds.has(p.id))
        .map(p => ({
          id: p.id,
          name: p.name,
          position: p.position,
          age: p.age,
          lastTeam: p.team,
          lastTeamName: teamNameMap.get(p.team) ?? p.team,
          lastSalary: p.salary,
          headshot: p.headshot,
          profile: p.profile,
          contractType: p.contractType,
        }));
      data.freeAgents = freeAgents;
    } catch {
      // 初回更新など前回データがない場合はスキップ
    }

    await writeLatestData(data);
    return NextResponse.json({ ok: true, updatedAt: data.meta.updatedAt });
  } catch (e) {
    console.error('Update failed:', e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

export const GET = runUpdate;
export const POST = runUpdate;
