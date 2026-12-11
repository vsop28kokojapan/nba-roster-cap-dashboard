'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import Link from 'next/link';
import type { NBAData, Player, Team, Transaction } from '@/lib/types';
import { yen, million, fmtDate, badgeClass, distanceText, lineDifference, capScale, getTeamPhase } from '@/lib/utils';
import PhaseBadge from './PhaseBadge';
import AdBanner from './AdBanner';
import CapTrack from './CapTrack';
import ThresholdCards from './ThresholdCards';
import RuleGuide from './RuleGuide';
import ContractBadge from './ContractBadge';
import HistoryPanel from './HistoryPanel';
import AwardsPanel from './AwardsPanel';
import Scoreboard from './Scoreboard';
import StandingsHero from './StandingsHero';
import TournamentSection from './TournamentSection';
import GlossaryModal from './GlossaryModal';
import TradeSimulator from './TradeSimulator';
import FreeAgentsPanel from './FreeAgentsPanel';
import SummerLeaguePanel from './SummerLeaguePanel';

type Tab = 'teams' | 'players' | 'trades' | 'history' | 'awards' | 'simulator' | 'fa' | 'summer';

const SB_URL = 'https://wbojovciyyhkxewjfllz.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indib2pvdmNpeXloa3hld2pmbGx6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIyMDc0NzQsImV4cCI6MjA5Nzc4MzQ3NH0.kfjq4Ww3NKppkbU9GQcKXPAPO2FNnz_BkZseiGhKHDc';

async function sbGet(path: string) {
  const r = await fetch(`${SB_URL}${path}`, {
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
  });
  if (!r.ok) throw new Error(`Supabase ${r.status}`);
  return r.json();
}

async function fetchUpdatedAt(): Promise<string | null> {
  try {
    const rows = await sbGet('/rest/v1/nba_data?select=updated_at&id=eq.1');
    return rows[0]?.updated_at ?? null;
  } catch {
    return null;
  }
}

async function fetchLatestData(): Promise<NBAData | null> {
  try {
    const rows = await sbGet('/rest/v1/nba_data?select=data&id=eq.1');
    return rows[0]?.data ?? null;
  } catch {
    return null;
  }
}

function Badge({ status }: { status: string }) {
  return <span className={`badge ${badgeClass(status)}`}>{status}</span>;
}


function tenureLabel(years: number | null): string {
  if (years == null) return '—';
  if (years === 1) return '今季';
  return `${years}年目`;
}

function CapChartSection({ teams, data, max }: { teams: Team[]; data: NBAData; max: number }) {
  const sorted = [...teams].sort((a, b) => (b.totalCap ?? b.rosterSalary) - (a.totalCap ?? a.rosterSalary));
  return (
    <div className="cap-comparison">
      <div className="section-heading compact">
        <div>
          <p className="eyebrow dark">LEAGUE COMPARISON</p>
          <h2>30チーム キャップ比較</h2>
        </div>
        <p>棒の右端がチーム総額。縦線が各基準です。</p>
      </div>
      <div className="chart-legend">
        <span className="lg-cap">キャップ</span>
        <span className="lg-tax">税ライン</span>
        <span className="lg-first">第1</span>
        <span className="lg-second">第2</span>
      </div>
      <div className="cap-chart">
        {sorted.map((t, i) => {
          const total = t.totalCap ?? t.rosterSalary;
          return (
            <Link key={t.abbreviation} className="cap-row" href={`/team/${t.abbreviation}`} style={{ borderLeftColor: t.color }}>
              <span className="cap-rank">{i + 1}</span>
              <div className="cap-team">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={t.logo} alt={t.abbreviation} width={25} height={25} />
                <b>{t.abbreviation}</b>
              </div>
              <div>
                <CapTrack total={total} color={t.color} thresholds={data.thresholds} max={max} />
                <small>{distanceText(total, data.thresholds)}</small>
              </div>
              <strong>{million(total)}</strong>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

type TeamSortKey = 'rank' | 'name' | 'total' | 'roster' | 'dead' | 'space' | 'players';

function TeamGrid({ teams, data, max }: { teams: Team[]; data: NBAData; max: number }) {
  const [sortKey, setSortKey] = useState<TeamSortKey>('total');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  void max;

  function handleSort(key: TeamSortKey) {
    if (key === sortKey) setSortDir(d => d === 'desc' ? 'asc' : 'desc');
    else { setSortKey(key); setSortDir('desc'); }
  }

  const sorted = useMemo(() => {
    return [...teams].sort((a, b) => {
      let va: number | string = 0, vb: number | string = 0;
      if (sortKey === 'name') { va = a.name; vb = b.name; }
      else if (sortKey === 'total') { va = a.totalCap ?? a.rosterSalary; vb = b.totalCap ?? b.rosterSalary; }
      else if (sortKey === 'roster') { va = a.rosterSalary; vb = b.rosterSalary; }
      else if (sortKey === 'dead') { va = a.deadCap ?? 0; vb = b.deadCap ?? 0; }
      else if (sortKey === 'space') { va = a.capSpace ?? 0; vb = b.capSpace ?? 0; }
      else if (sortKey === 'players') { va = a.playerCount; vb = b.playerCount; }
      else { va = a.totalCap ?? a.rosterSalary; vb = b.totalCap ?? b.rosterSalary; }
      if (typeof va === 'string') return sortDir === 'asc' ? va.localeCompare(vb as string) : (vb as string).localeCompare(va);
      return sortDir === 'asc' ? (va - (vb as number)) : ((vb as number) - va);
    });
  }, [teams, sortKey, sortDir]);

  if (teams.length === 0) return <p className="empty-note">該当するチームがありません。</p>;

  function thClass(key: TeamSortKey) {
    return `num${sortKey === key ? (sortDir === 'desc' ? ' sort-desc' : ' sort-asc') : ''}`;
  }

  function salaryClass(total: number) {
    const { secondApron, firstApron, luxuryTax, salaryCap } = data.thresholds;
    if (total >= secondApron) return 'et-salary over';
    if (total >= firstApron) return 'et-salary over';
    if (total >= luxuryTax) return 'et-salary near';
    if (total >= salaryCap) return 'et-salary near';
    return 'et-salary ok';
  }

  return (
    <div className="espn-table-wrap">
      <table className="espn-table">
        <thead>
          <tr>
            <th style={{ width: 32 }}>#</th>
            <th onClick={() => handleSort('name')} className={sortKey === 'name' ? (sortDir === 'desc' ? 'sort-desc' : 'sort-asc') : ''}>チーム</th>
            <th>ステータス</th>
            <th onClick={() => handleSort('players')} className={thClass('players')}>人数</th>
            <th onClick={() => handleSort('total')} className={thClass('total')}>総キャップ</th>
            <th onClick={() => handleSort('roster')} className={thClass('roster')}>ロスター給与</th>
            <th onClick={() => handleSort('dead')} className={thClass('dead')}>デッドキャップ</th>
            <th onClick={() => handleSort('space')} className={thClass('space')}>キャップ余剰</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((t, i) => {
            const total = t.totalCap ?? t.rosterSalary;
            const phase = getTeamPhase(t.abbreviation, data);
            return (
              <tr key={t.abbreviation}>
                <td className="rank-cell muted">{i + 1}</td>
                <td>
                  <Link href={`/team/${t.abbreviation}`} className="team-cell">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={t.logo} alt={t.abbreviation} width={24} height={24} />
                    <div>
                      <div className="tc-name">{t.abbreviation}</div>
                      <div className="tc-full">{t.name}</div>
                    </div>
                  </Link>
                </td>
                <td>
                  <Badge status={t.apronStatus} />
                  {phase && <> <PhaseBadge phase={phase} /></>}
                </td>
                <td className="num pt-muted">{t.playerCount}</td>
                <td className="num"><span className={salaryClass(total)}>{million(total)}</span></td>
                <td className="num pt-muted">{million(t.rosterSalary)}</td>
                <td className="num pt-dimmer">{t.deadCap != null ? million(t.deadCap) : '—'}</td>
                <td className="num pt-muted">{t.capSpace != null ? million(t.capSpace) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function buildAwardBadges(awards: NBAData['awards']): Map<string, { icon: string; label: string; season: string }[]> {
  const map = new Map<string, { icon: string; label: string; season: string }[]>();
  const add = (id: string | undefined, icon: string, label: string, season: string) => {
    if (!id) return;
    const list = map.get(id) ?? [];
    if (!list.some(b => b.label === label && b.season === season)) list.push({ icon, label, season });
    map.set(id, list);
  };
  for (const s of (awards ?? [])) {
    add(s.mvp?.athleteId, '👑', 'MVP', s.season);
    add(s.dpoy?.athleteId, '🛡', 'DPOY', s.season);
    add(s.roy?.athleteId, '⭐', 'ROY', s.season);
    add(s.finalsMvp?.athleteId, '🏆', 'Finals', s.season);
    for (const e of s.allNba1) add(e.athleteId, '★', 'All-NBA 1st', s.season);
    for (const e of s.allNba2) add(e.athleteId, '☆', 'All-NBA 2nd', s.season);
  }
  return map;
}

type PlayerSortKey = 'name' | 'team' | 'salary' | 'years' | 'age' | 'tenure';

function PlayerList({ players, awards, teamMap }: { players: Player[]; awards: NBAData['awards']; teamMap: Map<string, Team> }) {
  const [sortKey, setSortKey] = useState<PlayerSortKey>('salary');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const badges = buildAwardBadges(awards ?? []);

  function handleSort(key: PlayerSortKey) {
    if (key === sortKey) setSortDir(d => d === 'desc' ? 'asc' : 'desc');
    else { setSortKey(key); setSortDir('desc'); }
  }

  const sorted = useMemo(() => {
    return [...players].sort((a, b) => {
      let va: number | string = 0, vb: number | string = 0;
      if (sortKey === 'name') { va = a.name; vb = b.name; }
      else if (sortKey === 'team') { va = a.team; vb = b.team; }
      else if (sortKey === 'salary') { va = a.salary ?? 0; vb = b.salary ?? 0; }
      else if (sortKey === 'years') { va = a.yearsRemaining ?? -1; vb = b.yearsRemaining ?? -1; }
      else if (sortKey === 'age') { va = a.age ?? 0; vb = b.age ?? 0; }
      else if (sortKey === 'tenure') { va = a.yearsWithTeam ?? 0; vb = b.yearsWithTeam ?? 0; }
      if (typeof va === 'string') return sortDir === 'asc' ? va.localeCompare(vb as string) : (vb as string).localeCompare(va);
      return sortDir === 'asc' ? (va - (vb as number)) : ((vb as number) - va);
    });
  }, [players, sortKey, sortDir]);

  if (players.length === 0) return <p className="empty-note">該当する選手がいません。</p>;

  function thCls(key: PlayerSortKey, num = false) {
    const active = sortKey === key ? (sortDir === 'desc' ? ' sort-desc' : ' sort-asc') : '';
    return num ? `num${active}` : active || undefined;
  }

  return (
    <div className="player-table-wrap">
      <table className="player-table">
        <thead>
          <tr>
            <th onClick={() => handleSort('team')}>チーム</th>
            <th>#</th>
            <th onClick={() => handleSort('name')} className={thCls('name')}>選手名</th>
            <th>POS</th>
            <th onClick={() => handleSort('age')} className={thCls('age', true)}>年齢</th>
            <th onClick={() => handleSort('salary')} className={thCls('salary', true)}>サラリー</th>
            <th onClick={() => handleSort('years')} className={thCls('years', true)}>残年</th>
            <th>契約</th>
            <th onClick={() => handleSort('tenure')} className={thCls('tenure', true)}>在籍</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map(p => {
            const team = teamMap.get(p.team);
            const pBadges = badges.get(p.id) ?? [];
            return (
              <tr key={p.id} style={{ borderLeft: `3px solid #${team?.color ?? '333'}` }}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {team?.logo && <img className="pt-team-logo" src={team.logo} alt="" width={20} height={20} />}
                    <span className="pt-muted" style={{ fontSize: 11, fontWeight: 700 }}>{p.team}</span>
                  </div>
                </td>
                <td className="pt-dimmer" style={{ fontSize: 11 }}>#{p.jersey}</td>
                <td>
                  <div className="pt-player-cell">
                    {p.headshot
                      ? <img className="pt-headshot" src={p.headshot} alt="" width={30} height={30} />
                      : <span className="pt-headshot-ph">{p.name.slice(0, 1)}</span>
                    }
                    <div>
                      <div className="pt-name">
                        {p.profile
                          ? <a href={p.profile} target="_blank" rel="noopener noreferrer">{p.name}</a>
                          : p.name}
                        {pBadges.map(b => (
                          <span key={b.label + b.season} className="player-badge" style={{ marginLeft: 5, fontSize: 9 }}>
                            {b.icon} {b.label}
                          </span>
                        ))}
                        {p.tradeRestricted && <span className="pt-badge" style={{ marginLeft: 5 }}>TR</span>}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="pt-dimmer" style={{ fontSize: 11 }}>{p.position}</td>
                <td className="num pt-muted">{p.age ?? '—'}</td>
                <td className="num"><span className="pt-salary">{yen(p.salary)}</span></td>
                <td className="num pt-muted">
                  {p.yearsRemaining == null ? '—'
                    : p.yearsRemaining === 0 ? <span className="badge-fa badge">FA</span>
                    : p.yearsRemaining}
                </td>
                <td><ContractBadge type={p.contractType} /></td>
                <td className="num pt-dimmer">{tenureLabel(p.yearsWithTeam)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function TradeList({ transactions }: { transactions: Transaction[] }) {
  if (transactions.length === 0) return <p className="empty-note">該当するトレード情報がありません。</p>;
  return (
    <div className="trade-list">
      {transactions.map(x => (
        <article key={x.id} className="trade">
          <time>{fmtDate(x.date)}</time>
          <b>{x.team}</b>
          <span className={`type${x.type === 'トレード' ? '' : ' contract'}`}>{x.type}</span>
          <div className="desc">
            <strong>{x.descriptionJa || x.description}</strong>
            {x.description && x.descriptionJa && x.description !== x.descriptionJa && (
              <details>
                <summary>英語原文</summary>
                <p>{x.description}</p>
              </details>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

export default function Dashboard({ initialData }: { initialData: NBAData | null }) {
  const [data, setData] = useState<NBAData | null>(initialData);
  const [tab, setTab] = useState<Tab>('teams');
  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [contractFilter, setContractFilter] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [liveTransactions, setLiveTransactions] = useState<Transaction[] | null>(null);
  const [txLoading, setTxLoading] = useState(false);
  const [txSource, setTxSource] = useState('');

  // Live transaction fetch when trades tab is opened
  useEffect(() => {
    if (tab !== 'trades') return;
    if (liveTransactions) return; // already loaded
    setTxLoading(true);
    fetch('/api/transactions')
      .then(r => r.json())
      .then(d => {
        if (d.transactions) {
          setLiveTransactions(d.transactions);
          setTxSource(d.source ?? '');
        }
      })
      .catch(() => {})
      .finally(() => setTxLoading(false));
  }, [tab, liveTransactions]);

  // 60-second polling: lightweight updatedAt check first, full fetch only if changed
  useEffect(() => {
    if (!data) return;
    const id = setInterval(async () => {
      const ua = await fetchUpdatedAt();
      if (!ua || ua === data.meta.updatedAt) return;
      const next = await fetchLatestData();
      if (next) setData(next);
    }, 60_000);
    return () => clearInterval(id);
  }, [data?.meta?.updatedAt]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/update', { method: 'POST' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        alert(`データ更新失敗 (${res.status}): ${body.error ?? '不明なエラー'}`);
        return;
      }
      const next = await fetchLatestData();
      if (next) setData(next);
    } catch (e) {
      alert(`データ更新失敗: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setRefreshing(false);
    }
  }, []);

  if (!data) {
    return (
      <>
        <header>
          <div>
            <p className="eyebrow">NBA OPERATIONS DESK</p>
            <h1>Roster &amp; Cap Board</h1>
          </div>
        </header>
        <main>
          <p style={{ padding: '48px', textAlign: 'center', color: '#5a6d80' }}>
            データを読み込んでいます… Supabase に接続中。
          </p>
        </main>
      </>
    );
  }

  const max = useMemo(() => capScale(data.teams, data.thresholds.secondApron), [data]);
  const teamMap = useMemo(() => new Map(data.teams.map(t => [t.abbreviation, t])), [data.teams]);
  const q = search.trim().toLowerCase();

  const filteredTeams = useMemo(() => data.teams.filter(t =>
    (!teamFilter || t.abbreviation === teamFilter) &&
    (!statusFilter || t.apronStatus === statusFilter) &&
    (!q || `${t.name} ${t.abbreviation}`.toLowerCase().includes(q))
  ), [data.teams, teamFilter, statusFilter, q]);

  const filteredPlayers = useMemo(() => data.players.filter(p =>
    (!teamFilter || p.team === teamFilter) &&
    (!contractFilter || p.contractType === contractFilter) &&
    (!q || `${p.name} ${p.team} ${p.jersey}`.toLowerCase().includes(q))
  ), [data.players, teamFilter, contractFilter, q]);

  const displayTransactions = liveTransactions ?? data.transactions;
  const filteredTrades = useMemo(() => displayTransactions.filter(x =>
    (!teamFilter || x.team === teamFilter) &&
    (!q || `${x.descriptionJa ?? ''} ${x.description} ${x.teamName}`.toLowerCase().includes(q)) &&
    (tab !== 'trades' || x.type === 'トレード')
  ), [displayTransactions, teamFilter, q, tab]);

  function handleCSV() {
    let rows: Record<string, unknown>[];
    if (tab === 'teams') {
      rows = filteredTeams.map(t => ({
        Team: t.abbreviation, Name: t.name, Players: t.playerCount,
        TotalCap: t.totalCap, RosterSalary: t.rosterSalary, DeadCap: t.deadCap, Apron: t.apronStatus,
      }));
    } else if (tab === 'players') {
      rows = filteredPlayers.map(p => ({
        Team: p.team, Player: p.name, Jersey: p.jersey, Position: p.position,
        Salary: p.salary, YearsRemaining: p.yearsRemaining,
        ContractType: p.contractType ?? 'standard',
        YearsWithTeam: p.yearsWithTeam,
        TeamJoinedSeason: p.teamJoinedSeason,
        TradeRestricted: p.tradeRestricted,
      }));
    } else {
      rows = filteredTrades.map(x => ({
        Date: x.date, Team: x.team, Type: x.type, Japanese: x.descriptionJa, English: x.description,
      }));
    }
    const keys = Object.keys(rows[0] ?? {});
    const text = [
      keys.join(','),
      ...rows.map(r => keys.map(k => `"${String(r[k] ?? '').replaceAll('"', '""')}"`).join(',')),
    ].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' }));
    a.download = `nba-${tab}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const showToolbar = tab !== 'history' && tab !== 'awards' && tab !== 'simulator' && tab !== 'fa' && tab !== 'summer';

  return (
    <>
      <header>
        <div>
          <p className="eyebrow">NBA ANALYTICS</p>
          <h1>THE FRONT OFFICE</h1>
          <p className="meta">
            {data.meta.season} · 更新 {new Date(data.meta.updatedAt).toLocaleString('ja-JP')} · {data.players.length}選手
          </p>
        </div>
        <div className="header-actions">
          <span className="glossary-header-desktop-only">
            <GlossaryModal triggerClassName="glossary-link" />
          </span>
          <a className="glossary-link glossary-header-mobile-only" href="/glossary" target="_blank" rel="noopener noreferrer">
            📖 用語集
          </a>
          <button onClick={handleRefresh} disabled={refreshing} style={{ whiteSpace: 'nowrap' }}>
            {refreshing ? '更新中…' : '↻ データを更新'}
          </button>
        </div>
      </header>

      <main>
        <Scoreboard />
        {(data.standings?.length ?? 0) > 0 && (() => {
          const curStandings = data.standings.find(s => s.season === data.meta.season) ?? data.standings[0];
          const curAwards = data.awards?.find(a => a.season === data.meta.season) ?? data.awards?.[0];
          return (
            <>
              <StandingsHero standings={curStandings} />
              <TournamentSection standings={curStandings} awards={curAwards} />
            </>
          );
        })()}
        <ThresholdCards thresholds={data.thresholds} />
        <RuleGuide thresholds={data.thresholds} />

        <nav className="tabs">
          {(['teams', 'players', 'fa', 'summer', 'awards', 'history', 'trades', 'simulator'] as Tab[]).map(t => (
            <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
              {t === 'teams' ? 'チーム一覧'
                : t === 'players' ? '選手'
                : t === 'fa' ? '🆓 FA一覧'
                : t === 'summer' ? '🏀 サマーリーグ'
                : t === 'awards' ? '🏆 アワード'
                : t === 'history' ? '📊 履歴'
                : t === 'simulator' ? '🔀 トレードシミュレーター'
                : 'トレード・異動'}
            </button>
          ))}
        </nav>

        {showToolbar && (
          <section className="toolbar">
            <input
              type="search"
              placeholder="チーム・選手・背番号を検索"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <select value={teamFilter} onChange={e => setTeamFilter(e.target.value)}>
              <option value="">全チーム</option>
              {data.teams.map(t => (
                <option key={t.abbreviation} value={t.abbreviation}>{t.abbreviation} · {t.name}</option>
              ))}
            </select>
            {tab === 'teams' && (
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                <option value="">全ステータス</option>
                <option>第2エプロン超</option>
                <option>第1エプロン超</option>
                <option>ラグジュアリータックス超</option>
                <option>サラリーキャップ超</option>
                <option>キャップ内</option>
              </select>
            )}
            {tab === 'players' && (
              <select value={contractFilter} onChange={e => setContractFilter(e.target.value)}>
                <option value="">全契約タイプ</option>
                <option value="2-way">2-WAY</option>
                <option value="10-day">10日間</option>
                <option value="exhibit-10">Exhibit 10</option>
              </select>
            )}
            {tab === 'trades' && <span />}
            <button onClick={handleCSV}>CSVを書き出す</button>
          </section>
        )}

        {tab === 'teams' && (
          <section className="panel active">
            <CapChartSection teams={filteredTeams} data={data} max={max} />
            <AdBanner slot="1234567890" format="horizontal" style={{ minHeight: 90, marginBottom: 16 }} />
            <TeamGrid teams={filteredTeams} data={data} max={max} />
          </section>
        )}
        {tab === 'players' && (
          <section className="panel active">
            <PlayerList players={filteredPlayers} awards={data.awards ?? []} teamMap={teamMap} />
          </section>
        )}
        {tab === 'fa' && (
          <section className="panel active">
            <FreeAgentsPanel data={data} />
          </section>
        )}
        {tab === 'trades' && (
          <section className="panel active">
            {txLoading && <p style={{ color: '#8097aa', padding: '16px 0', fontSize: 13 }}>最新データを取得中…</p>}
            {liveTransactions && (
              <p style={{ color: '#8097aa', fontSize: 12, marginBottom: 12 }}>
                {txSource === 'nba.com' ? 'NBA.com 公式' : 'ESPN'} リアルタイム · {liveTransactions.length}件
              </p>
            )}
            <TradeList transactions={filteredTrades} />
          </section>
        )}
        {tab === 'history' && (
          <section className="panel active">
            <HistoryPanel currentData={data} />
          </section>
        )}
        {tab === 'awards' && (
          <section className="panel active">
            {(data.awards?.length ?? 0) > 0
              ? <AwardsPanel data={data} />
              : <p style={{ color: '#8097aa', padding: '40px 0' }}>アワードデータがまだ取得されていません。「↻ データを更新」を実行してください。</p>
            }
          </section>
        )}
        {tab === 'simulator' && (
          <section className="panel active">
            <TradeSimulator data={data} />
          </section>
        )}
        {tab === 'summer' && (
          <section className="panel active">
            <SummerLeaguePanel />
          </section>
        )}

        <AdBanner slot="0987654321" format="auto" style={{ minHeight: 90, margin: '0 max(24px, calc((100vw - 1440px) / 2)) 12px' }} />

        <p className="footnote">
          {data.meta.notes.join(' ')}
          {data.meta.warning ? ' ' + data.meta.warning : ''}
        </p>
      </main>
    </>
  );
}

export { lineDifference };
