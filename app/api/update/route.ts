import { NextResponse } from 'next/server';
import { fetchNbaData, fetchSpotracFreeAgents } from '@/lib/fetcher';
import { getLatestData, writeLatestData } from '@/lib/supabase';
import type { FreeAgent, Transaction } from '@/lib/types';

export const maxDuration = 60;

const NBA_COM_MOVEMENT_URL = 'https://stats.nba.com/js/data/playermovement/NBA_Player_Movement.json';

const TEAM_ID_MAP: Record<number, string> = {
  1610612737: 'ATL', 1610612738: 'BOS', 1610612751: 'BKN', 1610612766: 'CHA',
  1610612741: 'CHI', 1610612739: 'CLE', 1610612742: 'DAL', 1610612743: 'DEN',
  1610612765: 'DET', 1610612744: 'GSW', 1610612745: 'HOU', 1610612754: 'IND',
  1610612746: 'LAC', 1610612747: 'LAL', 1610612763: 'MEM', 1610612748: 'MIA',
  1610612749: 'MIL', 1610612750: 'MIN', 1610612740: 'NOP', 1610612752: 'NYK',
  1610612760: 'OKC', 1610612753: 'ORL', 1610612755: 'PHI', 1610612756: 'PHX',
  1610612757: 'POR', 1610612758: 'SAC', 1610612759: 'SAS', 1610612761: 'TOR',
  1610612762: 'UTA', 1610612764: 'WAS',
};

// NBA.com player movement からWaive/Releaseされた選手を抽出
async function fetchNbaComWaivedPlayers(): Promise<Array<{ name: string; lastTeam: string; date: string }>> {
  const cutoff = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  try {
    const r = await fetch(NBA_COM_MOVEMENT_URL, {
      headers: {
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Referer': 'https://www.nba.com/',
        'Origin': 'https://www.nba.com',
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) return [];
    const data = await r.json();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows: any[] = data?.NBA_Player_Movement?.rows ?? [];
    return rows
      .filter(row => {
        const txType = String(row.Transaction_Type ?? '');
        const date = String(row.TRANSACTION_DATE ?? '').slice(0, 10);
        return (txType === 'Waive' || txType === 'Release') && date >= cutoff;
      })
      .map(row => {
        const teamId = Math.round(Number(row.TEAM_ID ?? 0));
        // PLAYER_SLUG like "reece-beekman" → "Reece Beekman"
        const slug = String(row.PLAYER_SLUG ?? '');
        const name = slug.split('-').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
        return {
          name,
          lastTeam: TEAM_ID_MAP[teamId] ?? String(row.TEAM_SLUG ?? '').toUpperCase().slice(0, 3),
          date: String(row.TRANSACTION_DATE ?? '').slice(0, 10),
        };
      })
      .filter(x => x.name.length > 3);
  } catch {
    return [];
  }
}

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
    // ① 旧データ + ② SpotracのFAページ + ③ NBA.comウェイブデータを並行フェッチ
    const [prevResult, spotracResult, nbaComWaivedResult] = await Promise.allSettled([
      getLatestData(),
      fetchSpotracFreeAgents(),
      fetchNbaComWaivedPlayers(),
    ]);

    const prev = prevResult.status === 'fulfilled' ? prevResult.value : null;
    const spotracFAs = spotracResult.status === 'fulfilled' ? spotracResult.value : [];
    const nbaComWaived = nbaComWaivedResult.status === 'fulfilled' ? nbaComWaivedResult.value : [];

    // prev FAデータからヘッドショットキャッシュを構築
    const headshotCache = new Map<string, { headshot: string; profile: string }>();
    for (const f of (prev?.freeAgents ?? [])) {
      if (f.headshot) headshotCache.set(f.name.toLowerCase(), { headshot: f.headshot, profile: f.profile });
    }

    // ③ ESPNフェッチ（SpotracのFAはESPNロスターに残っているためロスターから写真取得可能）
    const data = await fetchNbaData();

    // ESPNロスターデータからヘッドショットを取得（ほとんどのFA選手がここで補完される）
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

    // B: 前回計算済みFAのキャリーオーバー
    //    Spotrac取得成功時 → 新しいSpotracデータで上書きするのでESPN在籍チェックあり
    //    Spotrac取得失敗時 → 前回データを無条件で引き継ぐ（上書き防止）
    if (spotracFAs.length === 0) {
      for (const f of prevFAs) addFA(f);
    } else {
      for (const f of prevFAs) {
        if (!newPlayerIds.has(f.id) && !newPlayerNames.has(f.name.toLowerCase())) {
          addFA(f);
        }
      }
    }

    // C: Spotracの未署名FA一覧（7セル行=未署名が権威的 → newPlayerNamesで弾かない）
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

    // D: トランザクション「Waived」（直近90日・未所属の選手）— ESPN分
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
          headshot: headshotCache.get(name.toLowerCase())?.headshot ?? '',
          profile: headshotCache.get(name.toLowerCase())?.profile ?? '',
          contractType: null,
        });
      }
    }

    // E: NBA.com player movement Waive/Release（直近180日・未所属の選手）
    for (const { name, lastTeam } of nbaComWaived) {
      if (!newPlayerNames.has(name.toLowerCase())) {
        addFA({
          id: `waived-${name.toLowerCase().replace(/\s+/g, '-')}`,
          name,
          position: '',
          age: null,
          lastTeam,
          lastTeamName: teamNameMap.get(lastTeam) ?? lastTeam,
          lastSalary: null,
          headshot: headshotCache.get(name.toLowerCase())?.headshot ?? '',
          profile: headshotCache.get(name.toLowerCase())?.profile ?? '',
          contractType: null,
        });
      }
    }

    // Spotrac失敗かつprevFAsもない場合は上書きしない（prev freeAgentsを保持）
    const finalFAs = freeAgents.length > 0 ? freeAgents : (prev?.freeAgents ?? []);
    data.freeAgents = finalFAs;

    // FAリストにいる選手を通常ロスターから除外（FAリストが空なら実行しない）
    if (finalFAs.length > 0) {
      const faNameSet = new Set(finalFAs.map(f => f.name.toLowerCase()));
      data.players = data.players.filter(p => !faNameSet.has(p.name.toLowerCase()));

      // チームの選手数・ロスター給与を再計算
      for (const team of data.teams) {
        const tp = data.players.filter(p => p.team === team.abbreviation);
        team.playerCount = tp.length;
        team.rosterSalary = tp.reduce((sum, p) => sum + (p.salary ?? 0), 0);
      }
    }

    await writeLatestData(data);
    return NextResponse.json({
      ok: true,
      updatedAt: data.meta.updatedAt,
      freeAgentsCount: freeAgents.length,
      spotracCount: spotracFAs.length,
      nbaComWaivedCount: nbaComWaived.length,
    });
  } catch (e) {
    console.error('Update failed:', e);
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

export const GET = runUpdate;
export const POST = runUpdate;
