import { useMemo, useState } from 'react';
import {
  both, change, engagementRate, fmtMonth, fmtNum, num, postsTotal, PLATFORM_TABS,
  type MonthData, type Platform, type ReportData,
} from '../data/reports';
import '../pages/calendar.css';
import '../pages/work.css';
import './report.css';

interface Kpi { label: string; value: string; ch?: number | null; ig?: string; fb?: string; hint?: string }

function kpisFor(p: Platform, d: MonthData, prev: MonthData | null): Kpi[] {
  const pv = (f: string) => (prev ? both(prev, f) : null);
  const er = engagementRate(d); const per = prev ? engagementRate(prev) : null;
  const pct = (n: number | null) => (n == null ? '—' : `${n.toFixed(2)}%`);
  if (p === 'all') {
    const igfb = (f: string, label: string): Kpi => ({ label, value: fmtNum(both(d, f)), ch: change(both(d, f), pv(f)), ig: fmtNum(num(d, `ig_${f}`)), fb: fmtNum(num(d, `fb_${f}`)) });
    return [
      igfb('views', 'Views'), igfb('reach', 'Reach'), igfb('interactions', 'Interactions'),
      { label: 'Engagement rate', value: pct(er), ch: er && per ? Math.round(((er - per) / per) * 100) : null, ig: pct(engagementRate(d, 'ig')), fb: pct(engagementRate(d, 'fb')), hint: 'Interactions for each 100 people reached' },
      igfb('link_clicks', 'Link clicks'), igfb('profile_visits', 'Profile visits'), igfb('follows', 'New follows'),
      { label: 'Ad spend', value: num(d, 'ad_spend') ? `₹${fmtNum(num(d, 'ad_spend'))}` : '—' },
      { label: 'Posts published', value: fmtNum(postsTotal(d)), hint: 'Across all platforms' },
    ];
  }
  const one = (k: string, label: string): Kpi => ({ label, value: fmtNum(num(d, k)), ch: change(num(d, k), prev ? num(prev, k) : null) });
  if (p === 'li') return [one('li_impressions', 'Impressions'), one('li_reactions', 'Reactions'), one('li_comments', 'Comments'), one('li_reposts', 'Reposts'), one('li_clicks', 'Clicks'), one('li_follows', 'New followers'), one('li_page_views', 'Page views'), one('li_unique_visitors', 'Unique visitors')];
  if (p === 'yt') return [one('yt_views', 'Views'), one('yt_watch_time', 'Watch time (mins)'), one('yt_subscribers', 'Subscribers gained'), one('yt_likes', 'Likes'), one('yt_comments', 'Comments'), one('yt_shorts_views', 'Shorts views')];
  return [one('tw_impressions', 'Impressions'), one('tw_likes', 'Likes'), one('tw_retweets', 'Reposts'), one('tw_replies', 'Replies'), one('tw_clicks', 'Link clicks'), one('tw_follows', 'Followers gained')];
}

const TREND: Record<Platform, { a: [string, string]; b: [string, string] }> = {
  all: { a: ['reach', 'Reach'], b: ['interactions', 'Interactions'] },
  li: { a: ['li_impressions', 'Impressions'], b: ['li_clicks', 'Clicks'] },
  yt: { a: ['yt_views', 'Views'], b: ['yt_subscribers', 'Subscribers'] },
  tw: { a: ['tw_impressions', 'Impressions'], b: ['tw_likes', 'Likes'] },
};
const val = (p: Platform, d: MonthData, k: string) => (p === 'all' ? both(d, k) : num(d, k));

function TrendChart({ p, months, keys }: { p: Platform; months: Record<string, MonthData>; keys: string[] }) {
  const t = TREND[p];
  const rows = keys.map((k) => ({ k, a: val(p, months[k]!, t.a[0]), b: val(p, months[k]!, t.b[0]) }));
  const W = 640, H = 200, L = 8, R = 8, T = 12, B = 26;
  const max = (s: 'a' | 'b') => Math.max(1, ...rows.map((r) => r[s]));
  const x = (i: number) => L + (rows.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (rows.length - 1));
  const y = (v: number, s: 'a' | 'b') => T + (H - T - B) * (1 - v / max(s));
  const line = (s: 'a' | 'b') => rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r[s], s).toFixed(1)}`).join(' ');
  if (rows.length < 2) return <p className="small muted" style={{ margin: 0 }}>The trend shows once there are two months of numbers.</p>;
  return (
    <figure className="rp-chart" style={{ margin: 0 }}>
      <div className="row small" style={{ gap: 14 }}>
        <span className="rp-key"><i style={{ background: 'var(--teal)' }} />{t.a[1]}</span>
        <span className="rp-key"><i style={{ background: 'var(--coral, #F15A40)' }} />{t.b[1]}</span>
        <span className="muted">Each line uses its own scale</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${t.a[1]} and ${t.b[1]} by month`} style={{ width: '100%', height: 'auto' }}>
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#d5dddd" />
        <path d={line('a')} fill="none" stroke="var(--teal)" strokeWidth={3} strokeLinejoin="round" />
        <path d={line('b')} fill="none" stroke="#F15A40" strokeWidth={3} strokeLinejoin="round" />
        {rows.map((r, i) => (
          <g key={r.k}>
            <circle cx={x(i)} cy={y(r.a, 'a')} r={4} fill="var(--teal)"><title>{`${fmtMonth(r.k)}: ${t.a[1]} ${fmtNum(r.a)}`}</title></circle>
            <circle cx={x(i)} cy={y(r.b, 'b')} r={4} fill="#F15A40"><title>{`${fmtMonth(r.k)}: ${t.b[1]} ${fmtNum(r.b)}`}</title></circle>
            <text x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'middle'} fontSize={11} fill="#5b6b7a">{fmtMonth(r.k)}</text>
          </g>
        ))}
      </svg>
    </figure>
  );
}

function Bars({ rows, total }: { rows: { label: string; v: number; color: string }[]; total?: number }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return (
    <div className="stack" style={{ gap: 8 }}>
      {rows.map((r) => (
        <div key={r.label} className="rp-bar">
          <span className="small">{r.label}</span>
          <div className="rp-track"><div style={{ width: `${(r.v / max) * 100}%`, background: r.color, ...(r.v ? {} : { minWidth: 0 }) }} /></div>
          <span className="small" style={{ fontWeight: 600 }}>{fmtNum(r.v)}{total ? <span className="muted" style={{ fontWeight: 400 }}> ({Math.round((r.v / total) * 100)}%)</span> : null}</span>
        </div>
      ))}
    </div>
  );
}

/** The report itself. The team sees it on Reports, and the client sees the same view on their link. */
export default function ReportView({ data, actions }: { data: ReportData; actions?: (month: string) => React.ReactNode }) {
  const keys = useMemo(() => Object.keys(data.months).sort(), [data.months]);
  const [active, setActive] = useState<string | null>(null);
  const [plat, setPlat] = useState<Platform>('all');
  const cur = active && data.months[active] ? active : keys[keys.length - 1];
  if (!cur) return <div className="card"><p style={{ margin: 0 }}>No numbers yet.</p></div>;
  const d = data.months[cur]!;
  const idx = keys.indexOf(cur);
  const prev = idx > 0 ? data.months[keys[idx - 1]!]! : null;
  const kpis = kpisFor(plat, d, prev);
  const fmts = [['fmt_reels', 'Reels'], ['fmt_carousels', 'Carousels'], ['fmt_statics', 'Statics'], ['fmt_stories', 'Stories'], ['fmt_videos', 'Videos']].map(([k, label]) => ({ label: label!, v: num(d, k!), color: 'var(--teal)' }));
  const fmtTotal = fmts.reduce((s, f) => s + f.v, 0);
  const posts = [['posts_ig', 'Instagram'], ['posts_fb', 'Facebook'], ['posts_li', 'LinkedIn'], ['posts_yt', 'YouTube'], ['posts_tw', 'X']].map(([k, label]) => ({ label: label!, v: num(d, k!), color: '#0D1B3D' }));

  return (
    <div className="stack rp">
      <div className="row between">
        <p className="muted" style={{ margin: 0 }}>{fmtMonth(keys[0]!)} to {fmtMonth(keys[keys.length - 1]!)} · {keys.length} month{keys.length === 1 ? '' : 's'}</p>
        {actions?.(cur)}
      </div>
      <div className="tabs no-print" role="tablist" aria-label="Month">
        {[...keys].reverse().map((k) => <button key={k} role="tab" aria-selected={k === cur} onClick={() => setActive(k)}>{fmtMonth(k)}</button>)}
      </div>
      <div className="seg no-print" role="group" aria-label="Platform">
        {PLATFORM_TABS.map((t) => <button key={t.value} aria-pressed={plat === t.value} onClick={() => setPlat(t.value)}>{t.label}</button>)}
      </div>

      <div className="rp-kpis">
        {kpis.map((k) => (
          <div key={k.label} className="card rp-kpi">
            <span className="small muted">{k.label}</span>
            <span className="rp-val">{k.value}</span>
            {k.ch != null && <span className={`small ${k.ch >= 0 ? 'rp-up' : 'rp-down'}`}>{k.ch >= 0 ? '↑' : '↓'} {Math.abs(k.ch)}% on {prev ? fmtMonth(keys[idx - 1]!) : ''}</span>}
            {k.ig && k.fb && <span className="small muted">Instagram {k.ig} · Facebook {k.fb}</span>}
            {k.hint && <span className="small muted">{k.hint}</span>}
          </div>
        ))}
      </div>

      {d.notes && <div className="card stack" style={{ gap: 6 }}><h2 style={{ fontSize: 18 }}>Notes for {fmtMonth(cur)}</h2><p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{String(d.notes)}</p></div>}

      <div className="grid-2">
        <section className="card stack"><h2 style={{ fontSize: 18 }}>Month by month</h2><TrendChart p={plat} months={data.months} keys={keys} /></section>
        {plat === 'all' ? (
          <section className="card stack">
            <h2 style={{ fontSize: 18 }}>Instagram and Facebook in {fmtMonth(cur)}</h2>
            {(['views', 'reach', 'interactions', 'follows'] as const).map((f) => (
              <div key={f} className="stack" style={{ gap: 4 }}>
                <span className="small" style={{ fontWeight: 600, textTransform: 'capitalize' }}>{f}</span>
                <Bars rows={[{ label: 'Instagram', v: num(d, `ig_${f}`), color: '#E1306C' }, { label: 'Facebook', v: num(d, `fb_${f}`), color: '#1877F2' }]} />
              </div>
            ))}
          </section>
        ) : (
          <section className="card stack"><h2 style={{ fontSize: 18 }}>Posts in {fmtMonth(cur)}</h2>{postsTotal(d) ? <Bars rows={posts} /> : <p className="small muted" style={{ margin: 0 }}>No post counts for this month.</p>}</section>
        )}
      </div>

      {plat === 'all' && (postsTotal(d) > 0 || fmtTotal > 0) && (
        <div className="grid-2">
          {postsTotal(d) > 0 && <section className="card stack"><h2 style={{ fontSize: 18 }}>Posts published</h2><Bars rows={posts} /><p className="small" style={{ margin: 0 }}><strong>{postsTotal(d)}</strong> posts in all</p></section>}
          {fmtTotal > 0 && <section className="card stack"><h2 style={{ fontSize: 18 }}>Formats</h2><Bars rows={fmts} total={fmtTotal} />{d.fmt_best && <p className="small" style={{ margin: 0 }}>Best format this month: <strong>{String(d.fmt_best)}</strong></p>}</section>}
        </div>
      )}

      {data.ads && plat === 'all' && (
        <section className="card stack">
          <div className="row between"><h2 style={{ fontSize: 18 }}>Ads</h2><span className="small muted">{data.ads.period || 'Custom period'}</span></div>
          <div className="rp-kpis">
            {[
              ['Leads', Math.round(data.ads.total.leads).toLocaleString('en-IN')],
              ['Spend', `₹${fmtNum(data.ads.total.spend)}`],
              ['Reach', fmtNum(data.ads.total.reach)],
              ['Cost per lead', data.ads.total.leads ? `₹${Math.round(data.ads.total.spend / data.ads.total.leads).toLocaleString('en-IN')}` : '—'],
            ].map(([l, v]) => <div key={l} className="card rp-kpi"><span className="small muted">{l}</span><span className="rp-val">{v}</span></div>)}
          </div>
          <div className="table-wrap">
            <table className="rp-table">
              <thead><tr><th>Campaign</th><th>Leads</th><th>Spend</th><th>Reach</th><th>Cost per lead</th></tr></thead>
              <tbody>{data.ads.campaigns.map((c, i) => (
                <tr key={i}><td>{c.name}</td><td>{Math.round(c.leads).toLocaleString('en-IN')}</td><td>₹{fmtNum(c.spend)}</td><td>{fmtNum(c.reach)}</td><td>{c.leads ? `₹${Math.round(c.spend / c.leads).toLocaleString('en-IN')}` : '—'}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card stack">
        <h2 style={{ fontSize: 18 }}>Every month</h2>
        <div className="table-wrap">
          <table className="rp-table">
            <thead><tr><th>Month</th><th>Views</th><th>Reach</th><th>Interactions</th><th>Follows</th><th>LinkedIn impressions</th><th>YouTube views</th><th>X impressions</th><th>Posts</th><th>Ad spend</th></tr></thead>
            <tbody>{[...keys].reverse().map((k) => {
              const m = data.months[k]!;
              return <tr key={k} className={k === cur ? 'on' : ''}><td><button className="btn-link" onClick={() => setActive(k)}>{fmtMonth(k)}</button></td><td>{fmtNum(both(m, 'views'))}</td><td>{fmtNum(both(m, 'reach'))}</td><td>{fmtNum(both(m, 'interactions'))}</td><td>{fmtNum(both(m, 'follows'))}</td><td>{fmtNum(num(m, 'li_impressions'))}</td><td>{fmtNum(num(m, 'yt_views'))}</td><td>{fmtNum(num(m, 'tw_impressions'))}</td><td>{fmtNum(postsTotal(m))}</td><td>{num(m, 'ad_spend') ? `₹${fmtNum(num(m, 'ad_spend'))}` : '—'}</td></tr>;
            })}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
