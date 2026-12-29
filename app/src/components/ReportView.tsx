import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  adTotals, both, campaignsOf, change, engagementRate, fmtMonth, fmtNum, fmtPeriod, followersTotal, num, periodOf, postsTotal, PLATFORM_TABS,
  type MonthData, type Platform, type ReportData,
} from '../data/reports';
import { AudienceCard, audiencePlatforms, EngagementCard, hasEngagement, heroGender, HERO_LABELS, reelPlatforms, ReportHero, TopReelsCard } from './ReportExtras';
import '../pages/calendar.css';
import '../pages/work.css';
import { ChangeBadge, CountUp, Donut, Spark } from './viz';
import './report.css';

interface Kpi { gain?: string; label: string; value: string; n?: number; fmt?: (n: number) => string; ch?: number | null; ig?: string; fb?: string; split?: [number, number]; hint?: string; spark?: number[] }

const pctFmt = (n: number) => `${n.toFixed(2)}%`;
const rupee = (n: number) => `₹${fmtNum(n)}`;

const whole = (n: number) => Math.round(n).toLocaleString('en-IN');
const rs = (n: number) => `₹${n.toLocaleString('en-IN', Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** The month's ads: its campaigns and their totals. Results and cost per result saved before 29 Dec still count. */
const adsOf = (d: MonthData) => {
  const campaigns = campaignsOf(d); const t = adTotals(campaigns);
  return { campaigns, ...(campaigns.length ? t : { spend: num(d, 'ad_spend'), reach: num(d, 'ad_reach'), cpc: num(d, 'ad_cpc'), leads: num(d, 'ad_leads') }), results: num(d, 'ad_results'), cpr: num(d, 'ad_cpr') };
};
const hasAds = (d: MonthData) => { const a = adsOf(d); return !!(a.campaigns.length || a.spend || a.reach || a.results); };
const adHint = (d: MonthData) => {
  const a = adsOf(d);
  return [a.leads ? `${whole(a.leads)} leads` : a.results ? `${whole(a.results)} results` : '', a.cpc ? `${rs(a.cpc)} per click` : a.cpr ? `${rs(a.cpr)} per result` : '', a.reach ? `reach ${fmtNum(a.reach)}` : ''].filter(Boolean).join(' · ');
};

/** Instagram's total followers, with the change since the month before when it has a total too. */
function followersKpi(d: MonthData, prev: MonthData | null, prevKey: string | null, series: MonthData[]): Kpi | null {
  const t = followersTotal(d);
  if (!t) return null;
  const pt = prev ? followersTotal(prev) : 0;
  const diff = t - pt;
  return {
    label: 'Followers', value: whole(t), n: t, fmt: whole, ch: pt ? change(t, pt) : null,
    hint: 'Instagram',
    ...(pt && prevKey ? { gain: `${diff >= 0 ? '+' : '−'}${whole(Math.abs(diff))} since ${fmtMonth(prevKey)}` } : {}),
    spark: series.map(followersTotal),
  };
}

function kpisFor(p: Platform, d: MonthData, prev: MonthData | null, series: MonthData[]): Kpi[] {
  const pv = (f: string) => (prev ? both(prev, f) : null);
  const er = engagementRate(d); const per = prev ? engagementRate(prev) : null;
  const pct = (n: number | null) => (n == null ? '—' : pctFmt(n));
  const line = (get: (m: MonthData) => number) => series.map(get);
  if (p === 'all') {
    const igfb = (f: string, label: string): Kpi => ({
      label, value: fmtNum(both(d, f)), n: both(d, f), fmt: fmtNum, ch: change(both(d, f), pv(f)),
      ig: fmtNum(num(d, `ig_${f}`)), fb: fmtNum(num(d, `fb_${f}`)), split: [num(d, `ig_${f}`), num(d, `fb_${f}`)], spark: line((m) => both(m, f)),
    });
    return [
      igfb('views', 'Views'), igfb('reach', 'Reach'), igfb('interactions', 'Interactions'),
      { label: 'Engagement rate', value: pct(er), ...(er != null ? { n: er, fmt: pctFmt } : {}), ch: er && per ? Math.round(((er - per) / per) * 100) : null, ig: pct(engagementRate(d, 'ig')), fb: pct(engagementRate(d, 'fb')), hint: 'Interactions for each 100 people reached', spark: line((m) => engagementRate(m) ?? 0) },
      igfb('link_clicks', 'Link clicks'), igfb('profile_visits', 'Profile visits'), igfb('follows', 'New follows'),
      { label: 'Ad spend', value: num(d, 'ad_spend') ? rupee(num(d, 'ad_spend')) : '—', ...(num(d, 'ad_spend') ? { n: num(d, 'ad_spend'), fmt: rupee } : {}), ...(adHint(d) ? { hint: adHint(d) } : {}), ch: change(num(d, 'ad_spend'), prev ? num(prev, 'ad_spend') : null), spark: line((m) => num(m, 'ad_spend')) },
      { label: 'Posts published', value: fmtNum(postsTotal(d)), n: postsTotal(d), fmt: fmtNum, hint: 'Across all platforms', spark: line(postsTotal) },
    ];
  }
  const one = (k: string, label: string): Kpi => ({ label, value: fmtNum(num(d, k)), n: num(d, k), fmt: fmtNum, ch: change(num(d, k), prev ? num(prev, k) : null), spark: line((m) => num(m, k)) });
  if (p === 'li') return [one('li_impressions', 'Impressions'), one('li_reactions', 'Reactions'), one('li_comments', 'Comments'), one('li_reposts', 'Reposts'), one('li_clicks', 'Clicks'), one('li_follows', 'New followers'), one('li_page_views', 'Page views'), one('li_unique_visitors', 'Unique visitors')];
  if (p === 'yt') {
    const hours = (n: number) => (n >= 1000 ? fmtNum(n) : `${n.toLocaleString('en-IN', { maximumFractionDigits: 1 })}`);
    const ctr = (n: number) => `${n.toLocaleString('en-IN', { maximumFractionDigits: 1 })}%`;
    const withFmt = (k: string, label: string, f: (n: number) => string, hint?: string): Kpi => ({ ...one(k, label), value: num(d, k) ? f(num(d, k)) : '—', fmt: f, ...(hint ? { hint } : {}) });
    const vids = num(d, 'yt_videos_published'), shorts = num(d, 'yt_shorts_published');
    return [
      one('yt_views', 'Views'), withFmt('yt_watch_hours', 'Watch time (hours)', hours), one('yt_subscribers', 'New subscribers'),
      one('yt_impressions', 'Impressions'), withFmt('yt_ctr', 'Click-through rate', ctr, 'Impressions that became views'),
      one('yt_likes', 'Likes'), one('yt_comments', 'Comments'), one('yt_shares', 'Shares'), one('yt_shorts_views', 'Shorts views'),
      { ...one('posts_yt', 'Uploads'), ...(vids || shorts ? { hint: `Videos ${vids} · Shorts ${shorts}` } : {}) },
    ];
  }
  return [one('tw_impressions', 'Impressions'), one('tw_likes', 'Likes'), one('tw_retweets', 'Reposts'), one('tw_replies', 'Replies'), one('tw_clicks', 'Link clicks'), one('tw_follows', 'Followers gained')];
}

const TREND: Record<Platform, { a: [string, string]; b: [string, string] }> = {
  all: { a: ['reach', 'Reach'], b: ['interactions', 'Interactions'] },
  li: { a: ['li_impressions', 'Impressions'], b: ['li_clicks', 'Clicks'] },
  yt: { a: ['yt_views', 'Views'], b: ['yt_subscribers', 'Subscribers'] },
  tw: { a: ['tw_impressions', 'Impressions'], b: ['tw_likes', 'Likes'] },
};
const val = (p: Platform, d: MonthData, k: string) => (p === 'all' ? both(d, k) : num(d, k));

const monthShort = (k: string) => new Date(`${k}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short' });

/** Width and height of a box, kept up to date as the page resizes. */
function useBoxSize(fallback: { w: number; h: number }, on: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setSize((s) => (Math.round(r.width) === s.w && Math.round(r.height) === s.h ? s : { w: Math.round(r.width), h: Math.round(r.height) }));
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [on]);
  return [ref, size] as const;
}

function TrendChart({ p, months, keys, cur, onPick }: { p: Platform; months: Record<string, MonthData>; keys: string[]; cur: string; onPick: (k: string) => void }) {
  const t = TREND[p];
  const [hover, setHover] = useState<number | null>(null);
  const rows = keys.map((k) => ({ k, a: val(p, months[k]!, t.a[0]), b: val(p, months[k]!, t.b[0]) }));
  const [box, size] = useBoxSize({ w: 640, h: 300 }, rows.length >= 2);
  // The chart is drawn at the card's real size, so lines, dots and labels stay the same size on any screen.
  const W = size.w, H = size.h, L = 16, R = 16, T = 18, B = 46;
  const max = (s: 'a' | 'b') => Math.max(1, ...rows.map((r) => r[s]));
  const x = (i: number) => L + (rows.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (rows.length - 1));
  const y = (v: number, s: 'a' | 'b') => T + (H - T - B) * (1 - v / max(s));
  const line = (s: 'a' | 'b') => rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r[s], s).toFixed(1)}`).join(' ');
  const area = (s: 'a' | 'b') => `${line(s)} L${x(rows.length - 1)},${H - B} L${x(0)},${H - B} Z`;
  if (rows.length < 2) return <p className="small muted" style={{ margin: 0 }}>The trend shows once there are two months of numbers.</p>;
  const hi = hover ?? keys.indexOf(cur);
  const h = rows[hi];
  const step = (W - L - R) / (rows.length - 1);
  // Month names need about 38px each; on narrow cards show every second or third month, always the last and the picked one.
  const every = Math.max(1, Math.ceil(38 / step));
  const shown = rows.map((_, i) => (rows.length - 1 - i) % every === 0);
  if (hi >= 0 && !shown[hi]) { shown[hi] = true; for (let j = hi - every + 1; j < hi + every; j++) if (j !== hi && j >= 0 && j < rows.length) shown[j] = false; }
  const firstShown = shown.indexOf(true);
  const yearOn = (i: number) => i === firstShown || rows[i]!.k.endsWith('-01');
  return (
    <figure className="rp-chart" style={{ margin: 0 }} onMouseLeave={() => setHover(null)}>
      <div className="row small" style={{ gap: 14 }}>
        <span className="rp-key"><i style={{ background: 'var(--teal)' }} />{t.a[1]}</span>
        <span className="rp-key"><i style={{ background: '#F15A40' }} />{t.b[1]}</span>
        <span className="muted">Each line uses its own scale. Tap a month to see it.</span>
      </div>
      {h && <div className="rp-readout" aria-live="polite"><b>{fmtMonth(h.k)}</b><span><i style={{ background: 'var(--teal)' }} />{t.a[1]} {fmtNum(h.a)}</span><span><i style={{ background: '#F15A40' }} />{t.b[1]} {fmtNum(h.b)}</span></div>}
      <div className="rp-plot" ref={box}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${t.a[1]} and ${t.b[1]} by month`} style={{ touchAction: 'pan-y' }}>
          <defs>
            <linearGradient id="rp-ga" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#14A3A0" stopOpacity=".25" /><stop offset="1" stopColor="#14A3A0" stopOpacity="0" /></linearGradient>
            <linearGradient id="rp-gb" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#F15A40" stopOpacity=".18" /><stop offset="1" stopColor="#F15A40" stopOpacity="0" /></linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((g) => <line key={g} x1={L} x2={W - R} y1={T + (H - T - B) * g} y2={T + (H - T - B) * g} stroke="var(--chart-grid)" />)}
          <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="var(--chart-axis)" />
          <path d={area('a')} fill="url(#rp-ga)" className="rp-fade" />
          <path d={area('b')} fill="url(#rp-gb)" className="rp-fade" />
          {h && <line x1={x(hi)} x2={x(hi)} y1={T - 6} y2={H - B} stroke="var(--chart-guide)" strokeDasharray="3 4" />}
          <path d={line('a')} fill="none" stroke="var(--teal)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="rp-draw" />
          <path d={line('b')} fill="none" stroke="#F15A40" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="rp-draw" style={{ animationDelay: '.15s' }} />
          {rows.map((r, i) => {
            const anchor = i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'middle';
            const lx = i === 0 ? x(i) - 8 : i === rows.length - 1 ? x(i) + 8 : x(i);
            return (
              <g key={r.k}>
                <circle cx={x(i)} cy={y(r.a, 'a')} r={i === hi ? 6 : 4} fill="var(--white)" stroke="var(--teal)" strokeWidth={2.5} className="rp-pop" style={{ animationDelay: `${0.5 + i * 0.06}s` }} />
                <circle cx={x(i)} cy={y(r.b, 'b')} r={i === hi ? 6 : 4} fill="var(--white)" stroke="#F15A40" strokeWidth={2.5} className="rp-pop" style={{ animationDelay: `${0.6 + i * 0.06}s` }} />
                {shown[i] && <text x={lx} y={H - B + 20} textAnchor={anchor} fontSize={13} fill={i === hi ? 'var(--navy)' : 'var(--ink-2)'} fontWeight={i === hi ? 700 : 400}>{monthShort(r.k)}</text>}
                {shown[i] && yearOn(i) && <text x={lx} y={H - B + 37} textAnchor={anchor} fontSize={11} fill="var(--ink-3)">{r.k.slice(0, 4)}</text>}
                <rect x={x(i) - step / 2} y={0} width={step} height={H} fill="transparent" style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHover(i)} onClick={() => { setHover(i); onPick(r.k); }}><title>{`${fmtMonth(r.k)}: ${t.a[1]} ${fmtNum(r.a)}, ${t.b[1]} ${fmtNum(r.b)}`}</title></rect>
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

function Bars({ rows, total }: { rows: { label: string; v: number; color: string }[]; total?: number }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return (
    <div className="stack" style={{ gap: 8 }}>
      {rows.map((r, i) => (
        <div key={r.label} className="rp-bar" title={`${r.label}: ${r.v.toLocaleString('en-IN')}`}>
          <span className="small">{r.label}</span>
          <div className="rp-track"><div className="rp-grow" style={{ width: `${(r.v / max) * 100}%`, background: r.color, animationDelay: `${i * 90}ms`, ...(r.v ? {} : { minWidth: 0 }) }} /></div>
          <span className="small" style={{ fontWeight: 600 }}><CountUp n={r.v} fmt={fmtNum} />{total ? <span className="muted" style={{ fontWeight: 400 }}> ({Math.round((r.v / total) * 100)}%)</span> : null}</span>
        </div>
      ))}
    </div>
  );
}

/** The report itself. The team sees it on Reports, and the client sees the same view on their link. */
/** The platform tab can be kept by the page (platform and onPlatform), so it stays put when the report reloads after a save. */
export default function ReportView({ data, actions, platform, onPlatform, clientName }: { data: ReportData; actions?: (month: string, platform: Platform) => React.ReactNode; platform?: Platform; onPlatform?: (p: Platform) => void; clientName?: string }) {
  const keys = useMemo(() => Object.keys(data.months).sort(), [data.months]);
  const [active, setActive] = useState<string | null>(null);
  const [ownPlat, setOwnPlat] = useState<Platform>('all');
  const plat = platform ?? ownPlat;
  const setPlat = (p: Platform) => { setOwnPlat(p); onPlatform?.(p); };
  const cur = active && data.months[active] ? active : keys[keys.length - 1];
  if (!cur) return <div className="card"><p style={{ margin: 0 }}>No numbers yet.</p></div>;
  const d = data.months[cur]!;
  const idx = keys.indexOf(cur);
  const prev = idx > 0 ? data.months[keys[idx - 1]!]! : null;
  const series = keys.slice(0, idx + 1).map((k) => data.months[k]!);
  // With a follower total the month opens with the large Followers band, so the small Followers card isn't repeated.
  const hero = plat === 'all' && followersTotal(d) > 0;
  const fk = plat === 'all' && !hero ? followersKpi(d, prev, idx > 0 ? keys[idx - 1]! : null, series) : null;
  const kpis = [...(fk ? [fk] : []), ...kpisFor(plat, d, prev, series).filter((k) => !hero || !HERO_LABELS.has(k.label))];
  const per = periodOf(d);
  const showFollowers = keys.some((k) => followersTotal(data.months[k]) > 0);
  const periodText = per ? fmtPeriod(per) : fmtMonth(cur);
  const audience = plat === 'all' && audiencePlatforms(d).length > 0;
  const topReels = plat === 'all' && reelPlatforms(data.reels, cur).length > 0;
  const fmts = [['fmt_reels', 'Reels'], ['fmt_carousels', 'Carousels'], ['fmt_statics', 'Statics'], ['fmt_stories', 'Stories'], ['fmt_videos', 'Videos']].map(([k, label]) => ({ label: label!, v: num(d, k!), color: 'var(--teal)' }));
  const fmtTotal = fmts.reduce((s, f) => s + f.v, 0);
  const posts = [['posts_ig', 'Instagram'], ['posts_fb', 'Facebook'], ['posts_li', 'LinkedIn'], ['posts_yt', 'YouTube'], ['posts_tw', 'X']].map(([k, label]) => ({ label: label!, v: num(d, k!), color: 'var(--navy-fill)' }));

  return (
    <div className="stack rp">
      <div className="row between">
        <p className="muted" style={{ margin: 0 }}>{fmtMonth(keys[0]!)} to {fmtMonth(keys[keys.length - 1]!)} · {keys.length} month{keys.length === 1 ? '' : 's'}</p>
        {actions?.(cur, plat)}
      </div>
      <div className="tabs no-print" role="tablist" aria-label="Month">
        {[...keys].reverse().map((k) => <button key={k} role="tab" aria-selected={k === cur} onClick={() => setActive(k)}>{fmtMonth(k)}</button>)}
      </div>
      {per && <p className="notice small rp-period" style={{ margin: 0 }}><span>{fmtMonth(cur)}'s numbers cover <b>{fmtPeriod(per)}</b> ({per.days} days), not the whole calendar month.</span></p>}
      <div className="seg no-print" role="group" aria-label="Platform">
        {PLATFORM_TABS.map((t) => <button key={t.value} aria-pressed={plat === t.value} onClick={() => setPlat(t.value)}>{t.label}</button>)}
      </div>

      {hero && <ReportHero key={`h-${cur}`} d={d} prev={prev} prevMonth={idx > 0 ? keys[idx - 1]! : null} period={periodText} clientName={clientName} days={per?.days} series={series} />}
      <div className="rp-kpis" key={`${cur}-${plat}`}>
        {kpis.map((k, i) => (
          <div key={k.label} className="card rp-kpi rp-rise" style={{ animationDelay: `${i * 45}ms` }}>
            <div className="rp-kpi-top"><span className="small muted">{k.label}</span><ChangeBadge c={k.ch} /></div>
            <span className="rp-val">{k.n != null && k.fmt && k.n > 0 ? <CountUp n={k.n} fmt={k.fmt} /> : k.value}</span>
            {k.split && (k.split[0] + k.split[1]) > 0 && (
              <div className="rp-split" aria-hidden="true"><i className="rp-grow" style={{ width: `${(k.split[0] / (k.split[0] + k.split[1])) * 100}%`, background: '#E1306C' }} /><i className="rp-grow" style={{ width: `${(k.split[1] / (k.split[0] + k.split[1])) * 100}%`, background: '#1877F2', animationDelay: '120ms' }} /></div>
            )}
            {k.ig && k.fb && <span className="small muted">Instagram {k.ig} · Facebook {k.fb}</span>}
            {k.hint && <span className="small muted">{k.hint}</span>}
            {k.gain ? <span className="small muted">{k.gain}</span> : k.ch != null && prev && <span className="small muted">Change compared with {fmtMonth(keys[idx - 1]!)}</span>}
            {k.spark && k.spark.some((v) => v > 0) && <Spark values={k.spark} color={k.ch != null && k.ch < 0 ? '#F15A40' : '#14A3A0'} />}
          </div>
        ))}
      </div>

      {plat === 'all' && hasEngagement(d) && <EngagementCard key={`e-${cur}`} d={d} month={cur} compact={hero} />}
      {audience && <AudienceCard key={`a-${cur}`} d={d} clientName={clientName} period={periodText} noGender={hero ? heroGender(d) : null} />}
      {topReels && <TopReelsCard key={`r-${cur}`} reels={data.reels!} month={cur} reelsCount={num(d, 'fmt_reels_ig') || undefined} />}

      {d.notes && <div className="card stack" style={{ gap: 6 }}><h2 style={{ fontSize: 18 }}>Notes for {fmtMonth(cur)}</h2><p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{String(d.notes)}</p></div>}

      <div className="grid-2 rp-grid">
        <section className="card stack rp-trend-card"><h2 style={{ fontSize: 18 }}>Month by month</h2><TrendChart p={plat} months={data.months} keys={keys} cur={cur} onPick={setActive} /></section>
        {plat === 'all' ? (
          <section className="card stack rp-ab-card">
            <h2 style={{ fontSize: 18 }}>Instagram and Facebook in {fmtMonth(cur)}</h2>
            <div className="rp-ab-body">
            {both(d, 'views') > 0 && (
              <div className="row rp-share" key={cur}>
                <Donut label="Where views came from" parts={[{ label: 'Instagram', v: num(d, 'ig_views'), color: '#E1306C' }, { label: 'Facebook', v: num(d, 'fb_views'), color: '#1877F2' }]} />
                <div className="stack" style={{ gap: 4 }}>
                  <span className="small" style={{ fontWeight: 600 }}>Where views came from</span>
                  <span className="small"><i className="rp-dot" style={{ background: '#E1306C' }} />Instagram {Math.round((num(d, 'ig_views') / both(d, 'views')) * 100)}%</span>
                  <span className="small"><i className="rp-dot" style={{ background: '#1877F2' }} />Facebook {Math.round((num(d, 'fb_views') / both(d, 'views')) * 100)}%</span>
                </div>
              </div>
            )}
            <div className="rp-ab-bars">
            {(['views', 'reach', 'interactions', 'follows'] as const).map((f) => (
              <div key={`${cur}-${f}`} className="stack" style={{ gap: 4 }}>
                <span className="small" style={{ fontWeight: 600, textTransform: 'capitalize' }}>{f}</span>
                <Bars rows={[{ label: 'Instagram', v: num(d, `ig_${f}`), color: '#E1306C' }, { label: 'Facebook', v: num(d, `fb_${f}`), color: '#1877F2' }]} />
              </div>
            ))}
            </div>
            </div>
          </section>
        ) : (
          <section className="card stack rp-ab-card"><h2 style={{ fontSize: 18 }}>Posts in {fmtMonth(cur)}</h2>{postsTotal(d) ? <Bars rows={posts} /> : <p className="small muted" style={{ margin: 0 }}>No post counts for this month.</p>}</section>
        )}
      </div>

      {plat === 'all' && (postsTotal(d) > 0 || fmtTotal > 0) && (
        <div className="grid-2 rp-grid">
          {postsTotal(d) > 0 && <section className="card stack"><h2 style={{ fontSize: 18 }}>Posts published</h2><Bars rows={posts} /><p className="small" style={{ margin: 0 }}><strong>{postsTotal(d)}</strong> posts in all</p></section>}
          {fmtTotal > 0 && <section className="card stack"><h2 style={{ fontSize: 18 }}>Formats</h2><Bars rows={fmts} total={fmtTotal} />{d.fmt_best && <p className="small" style={{ margin: 0 }}>Best format this month: <strong>{String(d.fmt_best)}</strong></p>}</section>}
        </div>
      )}

      {plat === 'all' && hasAds(d) && (() => {
        const a = adsOf(d);
        const cells: [string, string][] = [
          ['Ad spend', a.spend ? rs(a.spend) : '—'], ['Total reach', a.reach ? whole(a.reach) : '—'],
          a.cpc || !a.cpr ? ['Cost per click', a.cpc ? rs(a.cpc) : '—'] : ['Cost per result', rs(a.cpr)],
          a.leads || !a.results ? ['Leads', a.leads ? whole(a.leads) : '—'] : ['Results', whole(a.results)],
        ];
        return (
          <section className="card stack">
            <div className="row between"><h2 style={{ fontSize: 18 }}>Ads in {fmtMonth(cur)}</h2>{a.campaigns.length === 1 && a.campaigns[0]!.name ? <span className="small muted">Campaign: <strong>{a.campaigns[0]!.name}</strong></span> : a.campaigns.length > 1 ? <span className="small muted">{a.campaigns.length} campaigns together</span> : null}</div>
            <div className="rp-kpis ads-kpis">{cells.map(([l, v]) => <div key={l} className="card rp-kpi"><span className="small muted">{l}</span><span className="rp-val">{v}</span></div>)}</div>
            {a.spend > 0 && a.leads > 0 && <p className="small muted" style={{ margin: 0 }}>Each lead cost about {rs(Math.round(a.spend / a.leads))}.</p>}
            {a.campaigns.length > 1 && (
              <div className="table-wrap">
                <table className="rp-table">
                  <thead><tr><th>Campaign</th><th>Ad spend</th><th>Total reach</th><th>Cost per click</th><th>Leads</th><th>Cost per lead</th></tr></thead>
                  <tbody>{a.campaigns.map((c, i) => (
                    <tr key={i}><td>{c.name}</td><td>{c.spend ? rs(c.spend) : '—'}</td><td>{c.reach ? whole(c.reach) : '—'}</td><td>{c.cpc ? rs(c.cpc) : '—'}</td><td>{c.leads ? whole(c.leads) : '—'}</td><td>{c.spend && c.leads ? rs(Math.round(c.spend / c.leads)) : '—'}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
        );
      })()}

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
            <thead><tr><th>Month</th>{showFollowers && <th>Followers</th>}<th>Views</th><th>Reach</th><th>Interactions</th><th>Follows</th><th>LinkedIn impressions</th><th>YouTube views</th><th>X impressions</th><th>Posts</th><th>Ad spend</th></tr></thead>
            <tbody>{[...keys].reverse().map((k) => {
              const m = data.months[k]!;
              return <tr key={k} className={k === cur ? 'on' : ''}><td><button className="btn-link" onClick={() => setActive(k)}>{fmtMonth(k)}</button></td>{showFollowers && <td>{followersTotal(m) ? whole(followersTotal(m)) : '—'}</td>}<td>{fmtNum(both(m, 'views'))}</td><td>{fmtNum(both(m, 'reach'))}</td><td>{fmtNum(both(m, 'interactions'))}</td><td>{fmtNum(both(m, 'follows'))}</td><td>{fmtNum(num(m, 'li_impressions'))}</td><td>{fmtNum(num(m, 'yt_views'))}</td><td>{fmtNum(num(m, 'tw_impressions'))}</td><td>{fmtNum(postsTotal(m))}</td><td>{num(m, 'ad_spend') ? `₹${fmtNum(num(m, 'ad_spend'))}` : '—'}</td></tr>;
            })}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
