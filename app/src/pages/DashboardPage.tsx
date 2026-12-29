import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useClients } from '../data/useCalendar';
import { change, fmtMonth, fmtNum, followersTotal, loadReport, num, type MonthData } from '../data/reports';
import { ChangeBadge, CountUp, Spark } from '../components/viz';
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
/** Follower totals typed on Reports, for the platform picked. LinkedIn, YouTube and X have no totals yet. */
const totalFor = (d: MonthData | undefined, p: Plat) => (!d ? 0 : p === 'combined' ? followersTotal(d) : p === 'ig' || p === 'fb' ? num(d, `${p}_followers_total`) : 0);
const whole = (n: number) => Math.round(n).toLocaleString('en-IN');
const er = (m: Record<Metric, number> | null) => (m && m.reach ? `${((m.interactions / m.reach) * 100).toFixed(2)}%` : '—');

function Change({ c, short }: { c: number | null; short?: boolean }) {
  if (c == null) return <span className="small muted">No earlier month</span>;
  return <ChangeBadge c={c} on={short ? undefined : 'last month'} />;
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
    Promise.all(active.map(async (c) => [c.id, (await loadReport(c.id, false)).months] as const))
      .then((rows) => setAll(Object.fromEntries(rows)), (e: Error) => setErr(e.message));
  }, [clients, active, tick]);

  const months = useMemo(() => [...new Set(Object.values(all ?? {}).flatMap((m) => Object.keys(m)))].sort().reverse(), [all]);
  const mk = month && months.includes(month) ? month : months[0] ?? '';
  const pk = mk ? prevMonth(mk) : '';

  const rows = active.map((c) => {
    const cur = metrics(all?.[c.id]?.[mk], plat);
    const prev = metrics(all?.[c.id]?.[pk], plat);
    const total = totalFor(all?.[c.id]?.[mk], plat), prevTotal = totalFor(all?.[c.id]?.[pk], plat);
    return { c, cur, prev, total, prevTotal };
  });
  const withTotal = rows.filter((r) => r.total > 0);
  const followersNow = withTotal.reduce((s, r) => s + r.total, 0);
  const both = withTotal.filter((r) => r.prevTotal > 0);
  const followersGrew = both.reduce((s, r) => s + r.total - r.prevTotal, 0);
  const followersChange = both.length ? change(both.reduce((s, r) => s + r.total, 0), both.reduce((s, r) => s + r.prevTotal, 0)) : null;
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
          <div className="rp-kpis" key={`${mk}-${plat}`}>
            {([
              ['Reach', tot('reach', 'cur'), fmtNum, <Change key="c" c={change(tot('reach', 'cur'), tot('reach', 'prev'))} />, 'reach'],
              ['Views and impressions', tot('impressions', 'cur'), fmtNum, <Change key="c" c={change(tot('impressions', 'cur'), tot('impressions', 'prev'))} />, 'impressions'],
              ['Followers gained', tot('followers', 'cur'), fmtNum, <Change key="c" c={change(tot('followers', 'cur'), tot('followers', 'prev'))} />, 'followers'],
            ] as [string, number, (n: number) => string, React.ReactNode, Metric][]).map(([label, n, fmt, ch, m], i) => (
              <div key={label} className="card rp-kpi rp-rise" style={{ animationDelay: `${i * 50}ms` }}>
                <span className="small muted">{label}</span><span className="rp-val">{n ? <CountUp n={n} fmt={fmt} /> : '—'}</span>{ch}
                <Spark values={trendKeys.map((k) => active.reduce((s2, c) => s2 + (metrics(all?.[c.id]?.[k], plat)?.[m] ?? 0), 0))} />
              </div>
            ))}
            {followersNow > 0 && (
              <div className="card rp-kpi rp-rise" style={{ animationDelay: '120ms' }}>
                <div className="rp-kpi-top"><span className="small muted">Total followers</span>{followersChange != null && <ChangeBadge c={followersChange} />}</div>
                <span className="rp-val"><CountUp n={followersNow} fmt={whole} /></span>
                {both.length > 0 && <span className="small muted">{followersGrew >= 0 ? '+' : '−'}{whole(Math.abs(followersGrew))} since {fmtMonth(pk)}</span>}
                <span className="small muted">{withTotal.length} of {active.length} clients have a total</span>
              </div>
            )}
            <div className="card rp-kpi rp-rise" style={{ animationDelay: '150ms' }}><span className="small muted">Average engagement</span><span className="rp-val">{avgEr}</span><span className="small muted">Across clients with numbers</span></div>
            <div className="card rp-kpi rp-rise" style={{ animationDelay: '200ms' }}><span className="small muted">Clients with numbers</span><span className="rp-val"><CountUp n={logged.length} fmt={(v) => String(Math.round(v))} /></span><span className="small muted">of {active.length} clients for {fmtMonth(mk)}</span></div>
          </div>

          <section className="stack">
            <h2>Clients in {fmtMonth(mk)}</h2>
            <div className="dash-grid">
              {rows.map(({ c, cur, prev, total, prevTotal }, i) => (
                <Link key={`${c.id}-${mk}-${plat}`} to={`/reports/${c.id}`} className="card stack dash-card rp-rise" style={{ borderTop: `4px solid ${c.color}`, animationDelay: `${Math.min(i, 12) * 40}ms` }}>
                  <div className="row between"><h3 style={{ fontSize: 16, fontWeight: 600 }}>{c.name}</h3>{!cur && <span className="pill">No numbers</span>}</div>
                  {cur ? (
                    <div className="dash-mini" title="Change on last month">
                      <div><span className="small muted">Reach</span><b><CountUp n={cur.reach} fmt={fmtNum} /></b><Change short c={change(cur.reach, prev?.reach ?? null)} /></div>
                      {total > 0 ? (
                        <div title="Total followers"><span className="small muted">Followers</span><b><CountUp n={total} fmt={whole} /></b>
                          {prevTotal > 0 ? <span className={`small ${total >= prevTotal ? 'rp-up' : 'rp-down'}`}>{total >= prevTotal ? '+' : '−'}{whole(Math.abs(total - prevTotal))}</span> : cur.followers > 0 ? <span className="small muted">+{fmtNum(cur.followers)} new</span> : null}</div>
                      ) : (
                        <div title="Followers gained"><span className="small muted">Gained</span><b><CountUp n={cur.followers} fmt={fmtNum} /></b><Change short c={change(cur.followers, prev?.followers ?? null)} /></div>
                      )}
                      <div><span className="small muted">Engagement</span><b>{er(cur)}</b></div>
                    </div>
                  ) : <p className="small muted" style={{ margin: 0 }}>Add {fmtMonth(mk)} on Reports.</p>}
                  {cur && <Spark w={220} values={trendKeys.map((k) => metrics(all?.[c.id]?.[k], plat)?.reach ?? 0)} at={Math.max(0, trendKeys.indexOf(mk))} color={c.color || '#14A3A0'} />}
                </Link>
              ))}
            </div>
          </section>

          <section className="card stack">
            <div className="row between">
              <div><h2 style={{ fontSize: 18 }}>All clients, month by month</h2><p className="small muted" style={{ margin: '2px 0 0' }}>Tap a month to see it above.</p></div>
              <div className="seg" role="group" aria-label="Measure">{METRICS.map((m) => <button key={m.value} aria-pressed={metric === m.value} onClick={() => setMetric(m.value)}>{m.label}</button>)}</div>
            </div>
            <div className="dash-trend" role="img" aria-label={`${METRICS.find((m) => m.value === metric)!.label} for all clients by month`}>
              {trend.map((t, i) => (
                <button type="button" key={`${t.k}-${metric}-${plat}`} className={`dash-col${t.k === mk ? ' on' : ''}`} title={`${fmtMonth(t.k)}: ${t.v.toLocaleString('en-IN')}`} onClick={() => setMonth(t.k)} aria-pressed={t.k === mk}>
                  <span className="small" style={{ fontWeight: 600 }}><CountUp n={t.v} fmt={fmtNum} /></span>
                  <div className="dash-colbar" style={{ height: `${Math.max(2, (t.v / tmax) * 140)}px`, background: t.k === mk ? 'var(--navy-fill)' : 'var(--teal)', animationDelay: `${i * 70}ms` }} />
                  <span className="small muted">{fmtMonth(t.k)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="card stack">
            <h2 style={{ fontSize: 18 }}>Snapshot for {fmtMonth(mk)}</h2>
            <div className="table-wrap">
              <table className="rp-table">
                <thead><tr><th>Client</th>{followersNow > 0 && <th>Total followers</th>}<th>Reach</th><th>Views and impressions</th><th>Followers gained</th><th>Interactions</th><th>Engagement</th><th>Reach change</th></tr></thead>
                <tbody>{rows.map(({ c, cur, prev, total }) => (
                  <tr key={c.id}><td><Link to={`/reports/${c.id}`}>{c.name}</Link></td>{followersNow > 0 && <td>{total ? whole(total) : '—'}</td>}<td>{fmtNum(cur?.reach)}</td><td>{fmtNum(cur?.impressions)}</td><td>{fmtNum(cur?.followers)}</td><td>{fmtNum(cur?.interactions)}</td><td>{er(cur)}</td><td>{cur ? <Change c={change(cur.reach, prev?.reach ?? null)} /> : '—'}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
