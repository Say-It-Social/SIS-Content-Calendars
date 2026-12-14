import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useClients } from '../data/useCalendar';
import { change, fmtMonth, fmtNum, loadReport, num, type MonthData } from '../data/reports';
import '../components/report.css';
import './work.css';

type Plat = 'combined' | 'ig' | 'fb' | 'li' | 'yt' | 'tw';
type Metric = 'reach' | 'impressions' | 'followers' | 'interactions';
const PLATS: { value: Plat; label: string }[] = [
  { value: 'combined', label: 'All platforms' }, { value: 'ig', label: 'Instagram' }, { value: 'fb', label: 'Facebook' },
  { value: 'li', label: 'LinkedIn' }, { value: 'yt', label: 'YouTube' }, { value: 'tw', label: 'X' },
];
const METRICS: { value: Metric; label: string }[] = [
  { value: 'reach', label: 'Reach' }, { value: 'impressions', label: 'Views and impressions' }, { value: 'followers', label: 'Followers gained' }, { value: 'interactions', label: 'Interactions' },
];
// The same fields the old dashboard adds up for each platform.
const PLAT_FIELDS: Record<Exclude<Plat, 'combined'>, Record<Metric, string>> = {
  ig: { reach: 'ig_reach', impressions: 'ig_views', followers: 'ig_follows', interactions: 'ig_interactions' },
  fb: { reach: 'fb_reach', impressions: 'fb_views', followers: 'fb_follows', interactions: 'fb_interactions' },
  li: { reach: 'li_unique_visitors', impressions: 'li_impressions', followers: 'li_follows', interactions: 'li_reactions' },
  yt: { reach: 'yt_views', impressions: 'yt_views', followers: 'yt_subscribers', interactions: 'yt_likes' },
  tw: { reach: 'tw_impressions', impressions: 'tw_impressions', followers: 'tw_follows', interactions: 'tw_likes' },
};
const sum = (d: MonthData, ks: string[]) => ks.reduce((s, k) => s + num(d, k), 0);
function metrics(d: MonthData | undefined, p: Plat): Record<Metric, number> | null {
  if (!d) return null;
  if (p === 'combined') return {
    reach: sum(d, ['ig_reach', 'fb_reach', 'li_unique_visitors', 'tw_impressions']),
    impressions: sum(d, ['ig_views', 'fb_views', 'li_impressions', 'tw_impressions', 'yt_views']),
    followers: sum(d, ['ig_follows', 'fb_follows', 'li_follows', 'yt_subscribers', 'tw_follows']),
    interactions: sum(d, ['ig_interactions', 'fb_interactions', 'li_reactions', 'yt_likes', 'tw_likes']),
  };
  const f = PLAT_FIELDS[p];
  return { reach: num(d, f.reach), impressions: num(d, f.impressions), followers: num(d, f.followers), interactions: num(d, f.interactions) };
}
const prevMonth = (mk: string) => { const [y, m] = mk.split('-').map(Number) as [number, number]; const d = new Date(Date.UTC(y, m - 2, 1)); return d.toISOString().slice(0, 7); };
const er = (m: Record<Metric, number> | null) => (m && m.reach ? `${((m.interactions / m.reach) * 100).toFixed(2)}%` : '—');

function Change({ c }: { c: number | null }) {
  if (c == null) return <span className="small muted">No earlier month</span>;
  return <span className={`small ${c >= 0 ? 'rp-up' : 'rp-down'}`}>{c >= 0 ? '↑' : '↓'} {Math.abs(c)}% on last month</span>;
}

export default function DashboardPage() {
  const { clients } = useClients();
  const active = useMemo(() => (clients ?? []).filter((c) => !c.archived), [clients]);
  const [all, setAll] = useState<Record<string, Record<string, MonthData>> | null>(null);
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0);
  const [month, setMonth] = useState('');
  const [plat, setPlat] = useState<Plat>('combined');
  const [metric, setMetric] = useState<Metric>('reach');

  useEffect(() => {
    if (!clients) return;
    setAll(null); setErr('');
    Promise.all(active.map(async (c) => [c.id, (await loadReport(c.id)).months] as const))
      .then((rows) => setAll(Object.fromEntries(rows)), (e: Error) => setErr(e.message));
  }, [clients, active, tick]);

  const months = useMemo(() => [...new Set(Object.values(all ?? {}).flatMap((m) => Object.keys(m)))].sort().reverse(), [all]);
  const mk = month && months.includes(month) ? month : months[0] ?? '';
  const pk = mk ? prevMonth(mk) : '';

  const rows = active.map((c) => {
    const cur = metrics(all?.[c.id]?.[mk], plat);
    const prev = metrics(all?.[c.id]?.[pk], plat);
    return { c, cur, prev };
  });
  const logged = rows.filter((r) => r.cur);
  const tot = (m: Metric, which: 'cur' | 'prev') => rows.reduce((s, r) => s + (r[which]?.[m] ?? 0), 0);
  const avgEr = (() => { const rs = logged.filter((r) => r.cur!.reach > 0).map((r) => (r.cur!.interactions / r.cur!.reach) * 100); return rs.length ? `${(rs.reduce((a, b) => a + b, 0) / rs.length).toFixed(2)}%` : '—'; })();

  const trendKeys = [...months].reverse().slice(-6);
  const trend = trendKeys.map((k) => ({ k, v: active.reduce((s, c) => s + (metrics(all?.[c.id]?.[k], plat)?.[metric] ?? 0), 0) }));
  const tmax = Math.max(1, ...trend.map((t) => t.v));

  return (
    <>
      <div className="work-head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>How every client did, from the numbers on Reports.</p>
        </div>
        <div className="row" style={{ gap: 10 }}>
          <label className="field"><span>Month</span><select className="input" value={mk} onChange={(e) => setMonth(e.target.value)}>{months.map((k) => <option key={k} value={k}>{fmtMonth(k)}</option>)}</select></label>
          <label className="field"><span>Platform</span><select className="input" value={plat} onChange={(e) => setPlat(e.target.value as Plat)}>{PLATS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label>
          <button className="btn" style={{ alignSelf: 'flex-end' }} onClick={() => setTick((t) => t + 1)}>Refresh</button>
        </div>
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {all === null ? <p className="muted">Loading every client's numbers…</p> : !mk ? (
        <div className="card"><p style={{ margin: 0 }}>No report numbers yet. Add them on <Link to="/reports">Reports</Link>.</p></div>
      ) : (
        <>
          <div className="rp-kpis">
            <div className="card rp-kpi"><span className="small muted">Reach</span><span className="rp-val">{fmtNum(tot('reach', 'cur'))}</span><Change c={change(tot('reach', 'cur'), tot('reach', 'prev'))} /></div>
            <div className="card rp-kpi"><span className="small muted">Views and impressions</span><span className="rp-val">{fmtNum(tot('impressions', 'cur'))}</span><Change c={change(tot('impressions', 'cur'), tot('impressions', 'prev'))} /></div>
            <div className="card rp-kpi"><span className="small muted">Followers gained</span><span className="rp-val">{fmtNum(tot('followers', 'cur'))}</span><Change c={change(tot('followers', 'cur'), tot('followers', 'prev'))} /></div>
            <div className="card rp-kpi"><span className="small muted">Average engagement</span><span className="rp-val">{avgEr}</span><span className="small muted">Across clients with numbers</span></div>
            <div className="card rp-kpi"><span className="small muted">Clients with numbers</span><span className="rp-val">{logged.length}</span><span className="small muted">of {active.length} clients for {fmtMonth(mk)}</span></div>
          </div>

          <section className="stack">
            <h2>Clients in {fmtMonth(mk)}</h2>
            <div className="dash-grid">
              {rows.map(({ c, cur, prev }) => (
                <Link key={c.id} to={`/reports/${c.id}`} className="card stack dash-card" style={{ borderTop: `4px solid ${c.color}` }}>
                  <div className="row between"><h3 style={{ fontSize: 16, fontWeight: 600 }}>{c.name}</h3>{!cur && <span className="pill">No numbers</span>}</div>
                  {cur ? (
                    <div className="dash-mini">
                      <div><span className="small muted">Reach</span><b>{fmtNum(cur.reach)}</b><Change c={change(cur.reach, prev?.reach ?? null)} /></div>
                      <div><span className="small muted">Followers</span><b>{fmtNum(cur.followers)}</b><Change c={change(cur.followers, prev?.followers ?? null)} /></div>
                      <div><span className="small muted">Engagement</span><b>{er(cur)}</b></div>
                    </div>
                  ) : <p className="small muted" style={{ margin: 0 }}>Add {fmtMonth(mk)} on Reports.</p>}
                </Link>
              ))}
            </div>
          </section>

          <section className="card stack">
            <div className="row between">
              <h2 style={{ fontSize: 18 }}>All clients, month by month</h2>
              <div className="seg" role="group" aria-label="Measure">{METRICS.map((m) => <button key={m.value} aria-pressed={metric === m.value} onClick={() => setMetric(m.value)}>{m.label}</button>)}</div>
            </div>
            <div className="dash-trend" role="img" aria-label={`${METRICS.find((m) => m.value === metric)!.label} for all clients by month`}>
              {trend.map((t) => (
                <div key={t.k} className="dash-col" title={`${fmtMonth(t.k)}: ${fmtNum(t.v)}`}>
                  <span className="small" style={{ fontWeight: 600 }}>{fmtNum(t.v)}</span>
                  <div className="dash-colbar" style={{ height: `${Math.max(2, (t.v / tmax) * 140)}px`, background: t.k === mk ? 'var(--navy)' : 'var(--teal)' }} />
                  <span className="small muted">{fmtMonth(t.k)}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="card stack">
            <h2 style={{ fontSize: 18 }}>Snapshot for {fmtMonth(mk)}</h2>
            <div className="table-wrap">
              <table className="rp-table">
                <thead><tr><th>Client</th><th>Reach</th><th>Views and impressions</th><th>Followers gained</th><th>Interactions</th><th>Engagement</th><th>Reach change</th></tr></thead>
                <tbody>{rows.map(({ c, cur, prev }) => (
                  <tr key={c.id}><td><Link to={`/reports/${c.id}`}>{c.name}</Link></td><td>{fmtNum(cur?.reach)}</td><td>{fmtNum(cur?.impressions)}</td><td>{fmtNum(cur?.followers)}</td><td>{fmtNum(cur?.interactions)}</td><td>{er(cur)}</td><td>{cur ? <Change c={change(cur.reach, prev?.reach ?? null)} /> : '—'}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
