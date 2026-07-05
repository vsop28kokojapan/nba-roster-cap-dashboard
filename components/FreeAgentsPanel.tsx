'use client';

import { useState, useMemo } from 'react';
import type { FreeAgent, NBAData } from '@/lib/types';
import { yen } from '@/lib/utils';

const POS_ORDER: Record<string, number> = { PG: 1, SG: 2, SF: 3, PF: 4, C: 5 };

function FATypeBadge({ faType }: { faType: string }) {
  const [show, setShow] = useState(false);
  const isRFA = faType.startsWith('RFA');
  const label = faType.split(' ')[0];
  return (
    <span style={{ position: 'relative', display: 'inline-block' }}>
      <span
        onMouseEnter={() => setShow(true)}
        onMouseLeave={() => setShow(false)}
        onTouchStart={() => setShow(v => !v)}
        style={{
          fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 4,
          background: isRFA ? '#fff3cd' : '#e8f0fe',
          color: isRFA ? '#7d5700' : '#2d5fc4',
          cursor: 'default', userSelect: 'none', display: 'inline-block',
        }}
      >
        {label}
      </span>
      {show && (
        <div style={{
          position: 'absolute', bottom: 'calc(100% + 8px)', right: 0,
          background: '#1e2d3d', color: '#fff', borderRadius: 10,
          padding: '12px 16px', fontSize: 13, lineHeight: 1.7,
          whiteSpace: 'nowrap', zIndex: 300,
          boxShadow: '0 6px 20px rgba(0,0,0,0.25)', pointerEvents: 'none',
        }}>
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>
            {isRFA ? 'RFA（Restricted Free Agent）' : 'UFA（Unrestricted Free Agent）'}
          </div>
          <div style={{ color: '#ccdbe8' }}>
            {isRFA ? '元チームが同条件でオファーにマッチする優先権あり' : 'どのチームとも制限なく自由に契約可能'}
          </div>
          <div style={{ color: '#7aaac8', fontSize: 11, marginTop: 6 }}>種別: {faType}</div>
        </div>
      )}
    </span>
  );
}

type SortKey = 'name' | 'lastSalary' | 'position' | 'age';

function posSort(a: FreeAgent, b: FreeAgent) {
  return (POS_ORDER[a.position] ?? 9) - (POS_ORDER[b.position] ?? 9);
}

export default function FreeAgentsPanel({ data }: { data: NBAData }) {
  const fas = data.freeAgents ?? [];
  const [sortKey, setSortKey] = useState<SortKey>('lastSalary');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [teamFilter, setTeamFilter] = useState('');

  const teams = useMemo(() => [...new Set(fas.map(f => f.lastTeam))].sort(), [fas]);

  const sorted = useMemo(() => {
    const list = teamFilter ? fas.filter(f => f.lastTeam === teamFilter) : [...fas];
    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortKey === 'lastSalary') cmp = (a.lastSalary ?? 0) - (b.lastSalary ?? 0);
      else if (sortKey === 'position') cmp = posSort(a, b);
      else if (sortKey === 'age') cmp = (a.age ?? 0) - (b.age ?? 0);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [fas, sortKey, sortDir, teamFilter]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir(key === 'name' ? 'asc' : 'desc'); }
  }
  function arrow(key: SortKey) {
    if (sortKey !== key) return '';
    return sortDir === 'asc' ? ' ↑' : ' ↓';
  }

  if (fas.length === 0) {
    return (
      <div style={{ padding: '40px 0', color: '#8097aa', textAlign: 'center' }}>
        <p>データ更新後にFA一覧が表示されます。「↻ データを更新」を実行してください。</p>
      </div>
    );
  }

  return (
    <section className="fa-panel">
      {/* Header */}
      <div className="fa-header">
        <div>
          <p className="eyebrow dark">FREE AGENTS</p>
          <h2 style={{ margin: 0 }}>フリーエージェント一覧</h2>
        </div>
        <p style={{ color: '#6a7f90', fontSize: 13 }}>Spotrac + ロスター差分 · {fas.length}名</p>
      </div>

      {/* Filters + Sort */}
      <div className="fa-controls">
        <select
          value={teamFilter}
          onChange={e => setTeamFilter(e.target.value)}
          className="fa-select"
        >
          <option value="">全チーム</option>
          {teams.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <div className="fa-sort-buttons">
          <span style={{ fontSize: 11, color: '#8097aa', marginRight: 4 }}>並び替え:</span>
          {(['lastSalary', 'name', 'position', 'age'] as SortKey[]).map(k => (
            <button
              key={k}
              onClick={() => toggleSort(k)}
              className={`fa-sort-btn${sortKey === k ? ' active' : ''}`}
            >
              {k === 'lastSalary' ? `年俸${arrow(k)}` : k === 'name' ? `名前${arrow(k)}` : k === 'position' ? `POS${arrow(k)}` : `年齢${arrow(k)}`}
            </button>
          ))}
        </div>
      </div>

      {/* Card list */}
      <div className="fa-list">
        {sorted.map(fa => (
          <div key={fa.id} className="fa-card">
            {/* Photo */}
            <div className="fa-card-photo">
              {fa.headshot
                ? <img src={fa.headshot} alt={fa.name} width={44} height={44} style={{ borderRadius: '50%', objectFit: 'cover', background: '#e8eef5' }} />
                : <span className="fa-card-photo-placeholder" />
              }
            </div>

            {/* Info */}
            <div className="fa-card-info">
              <div className="fa-card-name-row">
                {fa.profile
                  ? <a href={fa.profile} target="_blank" rel="noopener noreferrer" className="player-link" style={{ fontWeight: 700, fontSize: 14 }}>{fa.name}</a>
                  : <span style={{ fontWeight: 700, fontSize: 14 }}>{fa.name}</span>
                }
                {fa.position && <span className="fa-card-pos">{fa.position}</span>}
                {fa.age != null && <span className="fa-card-age">{fa.age}歳</span>}
              </div>
              <div className="fa-card-sub">
                <span className="fa-card-team">
                  <span style={{ fontWeight: 700 }}>{fa.lastTeam}</span>
                  <span style={{ color: '#8097aa', fontSize: 12, marginLeft: 4 }}>{fa.lastTeamName}</span>
                </span>
              </div>
            </div>

            {/* Right: salary + badge */}
            <div className="fa-card-right">
              <div className="fa-card-salary">
                {fa.lastSalary ? yen(fa.lastSalary) : '—'}
              </div>
              <div style={{ marginTop: 4 }}>
                {fa.faType && <FATypeBadge faType={fa.faType} />}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
