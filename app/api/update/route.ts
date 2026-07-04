import { NextResponse } from 'next/server';
import { fetchNbaData, fetchSpotracFreeAgents, lookupEspnHeadshots } from '@/lib/fetcher';
import { getLatestData, writeLatestData } from '@/lib/supabase';
import type { FreeAgent, Transaction } from '@/lib/types';

export const maxDuration = 60;

function extractWaivedNames(transactions: Transaction[]): Array<{ name: string; lastTeam: string; lastTeamName: string }> {
  const result: Array<{ name: string; lastTeam: string; lastTeamName: string }> = [];
  const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  for (const tx of transactions) {
    if (tx.date.slice(0, 10) < cutoff) continue;
    const segments = (tx.description ?? '').split(/\.\s+/);
    for (const seg of segments) {
      const m = seg.match(/^Waived\s+(?:[GFC]s?\s+)?(.+)$/i);
      if (!m) continue;
      for (const rawName of m[1].split(/\s+and\s+/i)) {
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
    // ① 旧データ + ② SpotracのFAページを並行フェッチ（高速 or 中速）
    const [prevResult, spotracResult] = await Promise.allSettled([
      getLatestData(),
      fetchSpotracFreeAgents(),
    ]);

    const prev = prevResult.status === 'fulfilled' ? prevResult.value : null;
    const spotracFAs = spotracResult.status === 'fulfilled' ? spotracResult.value : [];

    // prev FAデータからヘッドショットキャッシュを構築
    const headshotCache = new Map<string, { headshot: string; profile: string }>();
    for (const f of (prev?.freeAgents ?? [])) {
      if (f.headshot) headshotCache.set(f.name.toLowerCase(), { headshot: f.headshot, profile: f.profile });
    }

    // キャッシュに無いSpotrac FAのみESPN検索（fetchNbaDataと並行実行して時間節約）
    const namesToLookup = spotracFAs
      .filter(f => !headshotCache.has(f.name.toLowerCase()))
      .map(f => f.name);

    // ③ 低速ESPNフェッチ と ④ ヘッドショット検索 を並行実行
    const [data, freshHeadshots] = await Promise.all([
      fetchNbaData(),
      lookupEspnHeadshots(namesToLookup),
    ]);

    // ESPN検索結果をキャッシュにマージ
    for (const [k, v] of freshHeadshots) headshotCache.set(k, v);

    // ESPNロスターデータからもヘッドショットを補完（ほとんどのSpotrac FAはESPN上にまだ存在する）
    for (const p of data.players) {
      if (p.headshot && !headshotCache.has(p.name.toLowerCase())) {
        headshotCache.set(p.name.toLowerCase(), { headshot: p.headshot, profile: p.profile });
      }
    }

    const prevPlayers: FreeAgent[] = prev?.players?.map(p => ({
      id: p.id,
      name: p.name,
      position: p.position,
      age: p.age,
      lastTeam: p.team,
      lastTeamName: p.team,
      lastSalary: p.salary,
      headshot: p.headshot,
      profile: p.profile,
      contractType: p.contractType,
    })) ?? [];
    const prevFAs: FreeAgent[] = prev?.freeAgents ?? [];

    const newPlayerIds = new Set(data.players.map(p => p.id));
    const newPlayerNames = new Set(data.players.map(p => p.name.toLowerCase()));
    const teamNameMap = new Map(data.teams.map(t => [t.abbreviation, t.name]));

    const seen = new Set<string>();
    const freeAgents: FreeAgent[] = [];

    function addFA(fa: FreeAgent) {
      const key = fa.id.startsWith('spotrac-') || fa.id.startsWith('waived-')
        ? fa.name.toLowerCase()
        : fa.id;
      if (seen.has(key)) return;
      seen.add(key);
      seen.add(fa.name.toLowerCase());
      freeAgents.push(fa);
    }

    // A: ロスター差分ベース
    for (const p of prevPlayers) {
      if (!newPlayerIds.has(p.id)) {
        addFA({ ...p, lastTeamName: teamNameMap.get(p.lastTeam) ?? p.lastTeam });
      }
    }

    // B: 前回計算済みFA（キャリーオーバー）- まだどこにも所属していない選手
    for (const f of prevFAs) {
      if (!newPlayerIds.has(f.id) && !newPlayerNames.has(f.name.toLowerCase())) {
        addFA(f);
      }
    }

    // C: Spotracの未署名FA一覧（7セル行=未署名が権威的 → newPlayerNamesで弾かない）
    //    ESPNは前シーズンのロスターをオフシーズン中も保持するため、
    //    Spotracの7セル行(unsigned)を信頼してフィルタなしで追加する
    for (const sfa of spotracFAs) {
      addFA({
        id: `spotrac-${sfa.name.toLowerCase().replace(/\s+/g, '-')}`,
        name: sfa.name,
        position: sfa.position,
        age: sfa.age,
        lastTeam: sfa.lastTeam,
        lastTeamName: teamNameMap.get(sfa.lastTeam) ?? sfa.lastTeam,
        lastSalary: sfa.lastSalary,
        headshot: headshotCache.get(sfa.name.toLowerCase())?.headshot ?? '',
        profile: headshotCache.get(sfa.name.toLowerCase())?.profile ?? '',
        contractType: null,
        faType: sfa.faType,
      });
    }

    // D: トランザクション「Waived」（直近90日・未所属の選手）
    for (const { name, lastTeam, lastTeamName } of extractWaivedNames(data.transactions)) {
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

    // FAリストにいる選手を通常ロスターから除外（重複表示を防ぐ）
    const faNameSet = new Set(freeAgents.map(f => f.name.toLowerCase()));
    data.players = data.players.filter(p => !faNameSet.has(p.name.toLowerCase()));

    // チームの選手数・ロスター給与を再計算
    for (const team of data.teams) {
      const tp = data.players.filter(p => p.team === team.abbreviation);
      team.playerCount = tp.length;
      team.rosterSalary = tp.reduce((sum, p) => sum + (p.salary ?? 0), 0);
    }

    await writeLatestData(data);
    return NextResponse.json({
      ok: true,
      updatedAt: data.meta.updatedAt,
      freeAgentsCount: freeAgents.length,
      spotracCount: spotracFAs.length,
    });
  } catch (e) {
    console.error('Update failed:', e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

export const GET = runUpdate;
export const POST = runUpdate;
