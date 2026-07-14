'use client';

import { useState, useEffect } from 'react';

interface SLTeam {
  abbr: string; name: string; fullName?: string; logo: string; color: string;
  score: number | null;
}
interface SLGame {
  id: string; date: string;
  homeTeam: SLTeam; awayTeam: SLTeam;
  state: 'pre' | 'in' | 'post';
  statusDetail: string; shortDetail: string; venue: string;
}
interface BoxAthlete {
  id: string; name: string; position: string; headshot: string; profile: string;
  starter: boolean; stats: string[]; active: boolean; didNotPlay: boolean;
}
interface TeamBoxScore {
  team: { abbr: string; name: string; logo: string; color: string };
  labels: string[];
  athletes: BoxAthlete[];
}

type LeagueKey = 'las-vegas' | 'california' | 'utah';

const LEAGUE_CONFIG: Record<LeagueKey, { label: string; dates: string[]; venue: string }> = {
  'california': {
    label: 'California Classic',
    dates: ['20260704'],
    venue: 'Chase Center, San Francisco',
  },
  'utah': {
    label: 'Utah Summer League',
    dates: ['20260704'],
    venue: 'Delta Center, Salt Lake City',
  },
  'las-vegas': {
    label: 'Las Vegas SL',
    dates: ['20260709','20260710','20260711','20260712','20260713',
            '20260714','20260715','20260716','20260717','20260718','20260719'],
    venue: 'Thomas & Mack Center / Cox Pavilion',
  },
};

function dateLabel(d: string) {
  const dt = new Date(`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}T12:00:00`);
  return `${dt.getMonth()+1}/${dt.getDate()}`;
}

function StatusBadge({ state, short }: { state: string; short: string }) {
  if (state === 'post') return <span style={{ fontSize: 10, fontWeight: 700, color: '#6a7f90' }}>Final</span>;
  if (state === 'in') return <span style={{ fontSize: 10, fontWeight: 700, color: '#e85c33', background: '#fff1ed', padding: '1px 5px', borderRadius: 4 }}>LIVE</span>;
  return <span style={{ fontSize: 11, color: '#8097aa' }}>{short.split(' - ')[1] ?? short}</span>;
}

const LEAGUE_ABBR: Record<LeagueKey, string> = { 'las-vegas': 'LV', 'california': 'CA', 'utah': 'UT' };

function GameCard({ game, league, onClick }: { game: SLGame; league: LeagueKey; onClick: () => void }) {
  const { homeTeam, awayTeam, state, shortDetail } = game;
  const finished = state === 'post';
  const homeWin = finished && homeTeam.score !== null && awayTeam.score !== null && homeTeam.score > awayTeam.score;
  const awayWin = finished && homeTeam.score !== null && awayTeam.score !== null && awayTeam.score > homeTeam.score;

  return (
    <div onClick={onClick} className="sl-game-card">
      <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <StatusBadge state={state} short={shortDetail} />
        <span style={{ fontSize: 10, color: '#aab8c2' }}>{LEAGUE_ABBR[league]}</span>
      </div>

      {/* Away team */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {awayTeam.logo && <img src={awayTeam.logo} alt="" width={22} height={22} style={{ objectFit: 'contain' }} />}
          <span style={{ fontWeight: awayWin ? 700 : 500, fontSize: 13, color: awayWin ? '#0f1923' : '#4a6070' }}>
            {awayTeam.abbr}
          </span>
        </div>
        {awayTeam.score !== null && (
          <span style={{ fontSize: 18, fontWeight: awayWin ? 800 : 500, color: awayWin ? '#0f1923' : '#6a7f90', minWidth: 28, textAlign: 'right' }}>
            {awayTeam.score}
          </span>
        )}
      </div>

      {/* Home team */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {homeTeam.logo && <img src={homeTeam.logo} alt="" width={22} height={22} style={{ objectFit: 'contain' }} />}
          <span style={{ fontWeight: homeWin ? 700 : 500, fontSize: 13, color: homeWin ? '#0f1923' : '#4a6070' }}>
            {homeTeam.abbr}
          </span>
          <span style={{ fontSize: 9, color: '#aab8c2' }}>HM</span>
        </div>
        {homeTeam.score !== null && (
          <span style={{ fontSize: 18, fontWeight: homeWin ? 800 : 500, color: homeWin ? '#0f1923' : '#6a7f90', minWidth: 28, textAlign: 'right' }}>
            {homeTeam.score}
          </span>
        )}
      </div>
    </div>
  );
}

function BoxScoreModal({ game, league, onClose }: { game: SLGame; league: LeagueKey; onClose: () => void }) {
  const [boxData, setBoxData] = useState<{ teamBoxScores: TeamBoxScore[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/summer-league/game/${game.id}?league=${league}`)
      .then(r => r.json())
      .then(d => {
        if (d?.teamBoxScores) {
          setBoxData(d);
        } else {
          setError(d?.error ? `API エラー: ${d.error}` : 'データ取得失敗');
        }
        setLoading(false);
      })
      .catch(() => { setError('データ取得失敗'); setLoading(false); });
  }, [game.id]);

  const statCols = ['MIN','PTS','REB','AST','STL','BLK','FG','3P','FT','+/-'];

  function getStatIdx(labels: string[], col: string) {
    return labels.findIndex(l => l === col || l.replace(/\s/g,'') === col.replace(/\s/g,''));
  }

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 1000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: '0' }}
      onClick={onClose}
    >
      <div
        className="sl-modal-inner"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {game.awayTeam.logo && <img src={game.awayTeam.logo} alt="" width={32} height={32} style={{ objectFit: 'contain' }} />}
                <span style={{ fontSize: 20, fontWeight: 700 }}>{game.awayTeam.abbr}</span>
                {game.awayTeam.score !== null && <span style={{ fontSize: 28, fontWeight: 800 }}>{game.awayTeam.score}</span>}
              </div>
              <span style={{ color: '#8097aa', fontSize: 16 }}>vs</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {game.homeTeam.score !== null && <span style={{ fontSize: 28, fontWeight: 800 }}>{game.homeTeam.score}</span>}
                <span style={{ fontSize: 20, fontWeight: 700 }}>{game.homeTeam.abbr}</span>
                {game.homeTeam.logo && <img src={game.homeTeam.logo} alt="" width={32} height={32} style={{ objectFit: 'contain' }} />}
              </div>
            </div>
            <div style={{ color: '#6a7f90', fontSize: 13 }}>
              {game.statusDetail} · {game.venue}
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 24, cursor: 'pointer', color: '#6a7f90', padding: '0 4px' }}>×</button>
        </div>

        {loading && <p style={{ textAlign: 'center', color: '#8097aa', padding: 40 }}>読み込み中…</p>}
        {error && <p style={{ textAlign: 'center', color: '#c0392b' }}>{error}</p>}

        {(boxData?.teamBoxScores ?? []).map(team => (
          <div key={team.team.abbr} style={{ marginBottom: 28 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              {team.team.logo && <img src={team.team.logo} alt="" width={24} height={24} style={{ objectFit: 'contain' }} />}
              <span style={{ fontWeight: 700, fontSize: 15 }}>{team.team.name}</span>
            </div>
            <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' } as React.CSSProperties}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, minWidth: 480 }}>
                <thead>
                  <tr style={{ background: '#f5f8fb' }}>
                    <th style={{ textAlign: 'left', padding: '6px 8px', fontWeight: 600, color: '#4a6070', whiteSpace: 'nowrap' }}>選手</th>
                    {statCols.map(col => (
                      <th key={col} style={{ textAlign: 'right', padding: '6px 6px', fontWeight: 600, color: '#4a6070', minWidth: 36 }}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {team.athletes.filter(a => !a.didNotPlay).map((a, i) => {
                    const idxMap = statCols.map(col => getStatIdx(team.labels, col));
                    return (
                      <tr key={a.id || i} style={{ borderBottom: '1px solid #f0f4f8' }}>
                        <td style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            {a.headshot
                              ? <img src={a.headshot} alt="" width={22} height={22} style={{ borderRadius: '50%', objectFit: 'cover', background: '#e8eef5' }} />
                              : <span style={{ display: 'inline-block', width: 22, height: 22, borderRadius: '50%', background: '#e8eef5' }} />
                            }
                            {a.profile
                              ? <a href={a.profile} target="_blank" rel="noopener noreferrer" className="player-link" style={{ fontWeight: a.starter ? 600 : 400 }}>{a.name}</a>
                              : <span style={{ fontWeight: a.starter ? 600 : 400 }}>{a.name}</span>
                            }
                            <span style={{ color: '#aab8c2', fontSize: 10 }}>{a.position}</span>
                          </div>
                        </td>
                        {idxMap.map((idx, ci) => (
                          <td key={ci} style={{ textAlign: 'right', padding: '6px 6px', color: statCols[ci] === 'PTS' ? '#0f1923' : '#4a6070', fontWeight: statCols[ci] === 'PTS' ? 600 : 400 }}>
                            {idx >= 0 ? a.stats[idx] ?? '—' : '—'}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}

        {(boxData?.teamBoxScores?.length ?? 0) === 0 && !loading && (
          <p style={{ textAlign: 'center', color: '#8097aa', padding: 24 }}>
            ボックススコアは試合終了後に表示されます
          </p>
        )}
      </div>
    </div>
  );
}

function clientTodayStr() {
  const today = new Date();
  return `${today.getFullYear()}${String(today.getMonth()+1).padStart(2,'0')}${String(today.getDate()).padStart(2,'0')}`;
}

function resolveDefaults(lg: LeagueKey): { league: LeagueKey; date: string } {
  const t = clientTodayStr();
  // Pick best league for today
  let league = lg;
  if (lg === 'las-vegas') {
    if (t >= '20260704' && t < '20260709') league = 'california';
  }
  const cfg = LEAGUE_CONFIG[league];
  const date = cfg.dates.includes(t) ? t : cfg.dates[0];
  return { league, date };
}

export default function SummerLeaguePanel() {
  // SSR-safe defaults: stable values, corrected on client mount via useEffect
  const [league, setLeague] = useState<LeagueKey>('las-vegas');
  const [selectedDate, setSelectedDate] = useState('20260709');
  const [games, setGames] = useState<SLGame[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedGame, setSelectedGame] = useState<SLGame | null>(null);

  // On mount: set correct league/date based on today's date (client-only)
  useEffect(() => {
    const { league: lg, date } = resolveDefaults('las-vegas');
    setLeague(lg);
    setSelectedDate(date);
  }, []);

  // Fetch games whenever date or league changes
  useEffect(() => {
    setLoading(true);
    setGames([]);
    const ctrl = new AbortController();
    fetch(`/api/summer-league?date=${selectedDate}&league=${league}`, { signal: ctrl.signal })
      .then(r => r.json())
      .then(d => { setGames(d.games ?? []); setLoading(false); })
      .catch(e => { if ((e as Error).name !== 'AbortError') setLoading(false); });
    return () => ctrl.abort();
  }, [selectedDate, league]);

  const cfg = LEAGUE_CONFIG[league];

  return (
    <section style={{ paddingBottom: 40 }}>
      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: '#c9a84c', textTransform: 'uppercase', marginBottom: 4 }}>
          SUMMER LEAGUE
        </p>
        <h2 style={{ fontSize: 26, fontWeight: 800, color: '#0f1923', margin: 0 }}>NBA Summer League 2026</h2>
        <p style={{ color: '#6a7f90', fontSize: 13, marginTop: 4 }}>{cfg.venue}</p>
      </div>

      {/* League tabs */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
        {(Object.keys(LEAGUE_CONFIG) as LeagueKey[]).map(lg => (
          <button
            key={lg}
            onClick={() => {
              const cfg = LEAGUE_CONFIG[lg];
              const t = clientTodayStr();
              setLeague(lg);
              setSelectedDate(cfg.dates.includes(t) ? t : cfg.dates[0]);
            }}
            style={{
              padding: '5px 14px', borderRadius: 20, border: '1px solid #d0dae4', cursor: 'pointer',
              whiteSpace: 'nowrap', fontWeight: 600, fontSize: 12,
              background: league === lg ? '#c9a84c' : '#f0f4f8',
              color: league === lg ? '#fff' : '#4a6070',
              transition: 'all 0.15s',
            }}
          >
            {LEAGUE_CONFIG[lg].label}
          </button>
        ))}
      </div>

      {/* Date tabs (only show when multiple dates) */}
      {cfg.dates.length > 1 && (
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4, marginBottom: 20, scrollbarWidth: 'none' }}>
          {cfg.dates.map(d => (
            <button
              key={d}
              onClick={() => setSelectedDate(d)}
              style={{
                padding: '6px 16px', borderRadius: 20, border: 'none', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0, fontWeight: 600, fontSize: 13,
                background: selectedDate === d ? '#0f1923' : '#f0f4f8',
                color: selectedDate === d ? '#fff' : '#4a6070',
                transition: 'all 0.15s',
              }}
            >
              {dateLabel(d)}
            </button>
          ))}
        </div>
      )}

      {/* Game cards */}
      {loading ? (
        <p style={{ color: '#8097aa', textAlign: 'center', padding: 40 }}>読み込み中…</p>
      ) : games.length === 0 ? (
        <p style={{ color: '#8097aa', textAlign: 'center', padding: 40 }}>この日の試合はありません</p>
      ) : (
        <div className="sl-game-grid">
          {games.map(g => (
            <GameCard key={g.id} game={g} league={league} onClick={() => setSelectedGame(g)} />
          ))}
        </div>
      )}

      <p style={{ fontSize: 12, color: '#aab8c2', marginTop: 16 }}>
        ※ カードをクリックするとボックススコアが表示されます（試合終了後）
      </p>

      {/* Box score modal */}
      {selectedGame && (
        <BoxScoreModal game={selectedGame} league={league} onClose={() => setSelectedGame(null)} />
      )}
    </section>
  );
}
