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
        style={{
          fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 4,
          background: isRFA ? '#fff3cd' : '#e8f0fe',
          color: isRFA ? '#7d5700' : '#2d5fc4',
          cursor: 'default',
          userSelect: 'none',
        }}
      >
        {label}
      </span>
      {show && (
        <div style={{
          position: 'absolute',
          bottom: 'calc(100% + 8px)',
          right: 0,
          background: '#1e2d3d',
          color: '#fff',
          borderRadius: 10,
          padding: '12px 16px',
          fontSize: 13,
          lineHeight: 1.7,
          whiteSpace: 'nowrap',
          zIndex: 200,
          boxShadow: '0 6px 20px rgba(0,0,0,0.25)',
          pointerEvents: 'none',
        }}>
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>
            {isRFA ? 'RFA（Restricted Free Agent）' : 'UFA（Unrestricted Free Agent）'}
          </div>
          <div style={{ color: '#ccdbe8' }}>
            {isRFA
              ? '元チームが他チームのオファーに同条件でマッチする優先権あり'
              : 'どのチームとも制限なく自由に契約可能'}
          </div>
          <div style={{ color: '#7aaac8', fontSize: 11, marginTop: 6 }}>種別: {faType}</div>
        </div>
      )}
    </span>
  );
}

function posSort(a: FreeAgent, b: FreeAgent): number {
  return (POS_ORDER[a.position] ?? 9) - (POS_ORDER[b.position] ?? 9);
}

export default function FreeAgentsPanel({ data }: { data: NBAData }) {
  const fas = data.freeAgents ?? [];
  const [sortKey, setSortKey] = useState<'name' | 'lastSalary' | 'position' | 'age'>('lastSalary');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [teamFilter, setTeamFilter] = useState('');

  const teams = useMemo(() => {
    const set = new Set(fas.map(f => f.lastTeam));
    return [...set].sort();
  }, [fas]);

  const sorted = useMemo(() => {
    let list = teamFilter ? fas.filter(f => f.lastTeam === teamFilter) : [...fas];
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

  function toggleSort(key: typeof sortKey) {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir(key === 'name' ? 'asc' : 'desc'); }
  }
  function mark(key: typeof sortKey) {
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
      <div className="section-heading compact" style={{ marginBottom: 16 }}>
        <div>
          <p className="eyebrow dark">FREE AGENTS</p>
          <h2>フリーエージェント一覧</h2>
        </div>
        <p style={{ color: '#6a7f90', fontSize: 13 }}>
          Spotrac + ロスター差分より算出 · {fas.length}名
        </p>
      </div>

      <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <select
          value={teamFilter}
          onChange={e => setTeamFilter(e.target.value)}
          style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d0dae4', fontSize: 13 }}
        >
          <option value="">全チーム</option>
          {teams.map(t => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      <div className="table-wrap">
        <table className="sortable-table">
          <thead>
            <tr>
              <th></th>
              <th><button onClick={() => toggleSort('name')}>選手名{mark('name')}</button></th>
              <th><button onClick={() => toggleSort('position')}>POS{mark('position')}</button></th>
              <th><button onClick={() => toggleSort('age')}>年齢{mark('age')}</button></th>
              <th>前チーム</th>
              <th><button onClick={() => toggleSort('lastSalary')}>前年俸{mark('lastSalary')}</button></th>
              <th>種別</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map(fa => (
              <tr key={fa.id}>
                <td style={{ width: 36, padding: '4px 6px' }}>
                  {fa.headshot ? (
                    <img
                      src={fa.headshot}
                      alt={fa.name}
                      style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', background: '#e8eef5' }}
                    />
                  ) : (
                    <span style={{ display: 'inline-block', width: 32, height: 32, borderRadius: '50%', background: '#e8eef5' }} />
                  )}
                </td>
                <td>
                  {fa.profile ? (
                    <a href={fa.profile} target="_blank" rel="noopener noreferrer" className="player-link">
                      {fa.name}
                    </a>
                  ) : fa.name}
                </td>
                <td>{fa.position || '—'}</td>
                <td>{fa.age != null ? `${fa.age}歳` : '—'}</td>
                <td>
                  <span style={{ fontWeight: 600 }}>{fa.lastTeam}</span>
                  <span style={{ color: '#6a7f90', fontSize: 12, marginLeft: 4 }}>{fa.lastTeamName}</span>
                </td>
                <td>{fa.lastSalary ? yen(fa.lastSalary) : '—'}</td>
                <td>
                  {fa.faType && <FATypeBadge faType={fa.faType} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
