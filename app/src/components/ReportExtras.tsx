import { useState } from 'react';
import {
  AGE_BANDS, ageKey, ENGAGEMENT, fmtMonth, fmtNum, num, reelKey, TOP_LISTS, topList,
  type MonthData, type ReelSet,
} from '../data/reports';
import { ChangeBadge, CountUp, Spark } from './viz';

type Meta = 'ig' | 'fb';
const NAME: Record<Meta, string> = { ig: 'Instagram', fb: 'Facebook' };
const pct = (n: number) => `${n.toLocaleString('en-IN', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`;

/** Likes and reactions sit together: Facebook has reactions where Instagram has likes. */
const ENG_ROWS: { label: string; ig?: string; fb?: string; color: string }[] = [
  { label: 'Likes', ig: 'ig_likes', fb: 'fb_reactions', color: '#F15A40' },
  { label: 'Comments', ig: 'ig_comments', fb: 'fb_comments', color: '#14A3A0' },
  { label: 'Shares', ig: 'ig_shares', fb: 'fb_shares', color: '#1877F2' },
  { label: 'Saves', ig: 'ig_saves', color: '#FFC107' },
  { label: 'Reposts', ig: 'ig_reposts', color: '#7B61FF' },
];
const engOf = (d: MonthData, p: Meta) => ENGAGEMENT[p].reduce((s, [k]) => s + num(d, k), 0);
export const hasEngagement = (d: MonthData) => engOf(d, 'ig') + engOf(d, 'fb') > 0;

/** Likes, comments, shares, saves and reposts, Instagram and Facebook together, with how Instagram's split up. */
export function EngagementCard({ d, month, compact }: { d: MonthData; month: string; compact?: boolean }) {
  const rows = ENG_ROWS.map((r) => ({ ...r, i: r.ig ? num(d, r.ig) : 0, f: r.fb ? num(d, r.fb) : 0 })).filter((r) => r.i + r.f > 0);
  const igTot = rows.reduce((s, r) => s + r.i, 0), fbTot = rows.reduce((s, r) => s + r.f, 0);
  const shareOf: Meta = igTot ? 'ig' : 'fb';
  const tot = shareOf === 'ig' ? igTot : fbTot;
  const part = (r: typeof rows[number]) => (shareOf === 'ig' ? r.i : r.f);
  const both = igTot > 0 && fbTot > 0;
  return (
    <section className="card stack">
      <div className="row between"><h2 style={{ fontSize: 18 }}>{compact ? 'How people engaged' : `What people did in ${fmtMonth(month)}`}</h2><span className="small muted">{both ? 'Instagram and Facebook together' : NAME[shareOf]}</span></div>
      {compact ? both && <p className="small muted" style={{ margin: 0 }}>{rows.map((r) => `${r.label} ${fmtNum(r.i)}${r.f ? ` + ${fmtNum(r.f)}` : ''}`).join(' · ')} (Instagram + Facebook)</p> : <div className="eng-tiles">
        {rows.map((r) => (
          <div key={r.label} className="eng-tile rp-rise">
            <span className="small muted">{r.label === 'Likes' && r.f && !r.i ? 'Reactions' : r.label === 'Likes' && r.f ? 'Likes and reactions' : r.label}</span>
            <b><CountUp n={r.i + r.f} fmt={fmtNum} /></b>
            {both && <span className="small muted">{r.f ? `Instagram ${fmtNum(r.i)} · Facebook ${fmtNum(r.f)}` : 'Instagram only'}</span>}
          </div>
        ))}
      </div>}
      {rows.filter((r) => part(r) > 0).length > 1 && (
        <div className="stack" style={{ gap: 8 }}>
          <span className="small" style={{ fontWeight: 600 }}>How {NAME[shareOf]}'s add up</span>
          <div className="eng-stack" role="img" aria-label={rows.map((r) => `${r.label} ${Math.round((part(r) / tot) * 100)}%`).join(', ')}>
            {rows.map((r, i) => part(r) > 0 && <i key={r.label} className="rp-grow" style={{ width: `${(part(r) / tot) * 100}%`, background: r.color, animationDelay: `${i * 80}ms` }} />)}
          </div>
          <div className="eng-key small">{rows.filter((r) => part(r) > 0).map((r) => <span key={r.label} className="rp-key"><i style={{ background: r.color }} />{r.label === 'Likes' && shareOf === 'fb' ? 'Reactions' : r.label} {Math.round((part(r) / tot) * 100)}%</span>)}</div>
        </div>
      )}
    </section>
  );
}

const gender = (d: MonthData, p: Meta) => ({ w: num(d, `${p}_aud_women`), m: num(d, `${p}_aud_men`) });
const ages = (d: MonthData, p: Meta) => AGE_BANDS.map(([k, l]) => ({ l, v: num(d, ageKey(p, k)) }));
const hasAudienceFor = (d: MonthData, p: Meta) => { const g = gender(d, p); return g.w + g.m > 0 || ages(d, p).some((a) => a.v > 0) || TOP_LISTS.some(([k]) => topList(d, `${p}_${k}`).length > 0); };
/** Audience shows for Instagram only (the user's choice, 29 Dec): Facebook audience saved earlier stays saved but isn't shown. */
export const audiencePlatforms = (d: MonthData) => (['ig'] as Meta[]).filter((p) => hasAudienceFor(d, p));

function Bar({ label, v, max, color }: { label: string; v: number; max: number; color: string }) {
  return (
    <div className="rp-bar" title={`${label}: ${pct(v)}`}>
      <span className="small">{label}</span>
      <div className="rp-track"><div className="rp-grow" style={{ width: `${max ? (v / max) * 100 : 0}%`, background: color, ...(v ? {} : { minWidth: 0 }) }} /></div>
      <span className="small" style={{ fontWeight: 600 }}>{pct(v)}</span>
    </div>
  );
}

function GenderRing({ w, m, mid, midLabel }: { w: number; m: number; mid: string; midLabel: string }) {
  const r = 15.915, t = w + m || 1, wp = (w / t) * 100, mp = (m / t) * 100;
  return (
    <div className="rp-donut" style={{ width: 132 }}>
      <svg viewBox="0 0 42 42" width={132} height={132} role="img" aria-label={`Women ${pct(w)}, men ${pct(m)}`}>
        <circle cx="21" cy="21" r={r} fill="none" stroke="var(--cloud)" strokeWidth="5.5" />
        <circle cx="21" cy="21" r={r} fill="none" stroke="#F15A40" strokeWidth="5.5" strokeDasharray={`${wp} ${100 - wp}`} strokeDashoffset={25} className="rp-ring" />
        <circle cx="21" cy="21" r={r} fill="none" stroke="#14A3A0" strokeWidth="5.5" strokeDasharray={`${mp} ${100 - mp}`} strokeDashoffset={25 - wp} className="rp-ring" style={{ animationDelay: '220ms' }} />
      </svg>
      <div className="rp-donut-mid"><b>{mid}</b><span>{midLabel}</span></div>
    </div>
  );
}

/** Who follows the client: women and men, age, and the top cities and countries. Parts with no numbers are left out. */
export function AudienceCard({ d, clientName, period, noGender }: { d: MonthData; clientName?: string; period: string; noGender?: Meta | null }) {
  const plats = audiencePlatforms(d);
  const [pick, setPick] = useState<Meta | null>(null);
  const p = pick && plats.includes(pick) ? pick : plats[0]!;
  const g = gender(d, p); const a = ages(d, p);
  const amax = Math.max(...a.map((x) => x.v));
  const top = a.reduce((b, x) => (x.v > b.v ? x : b), a[0]!);
  const followers = num(d, `${p}_followers_total`);
  return (
    <section className="card stack">
      <div className="row between">
        <h2 style={{ fontSize: 18 }}>Who follows {clientName || 'the account'}</h2>
        {plats.length > 1 && <div className="seg no-print" role="group" aria-label="Platform" style={{ border: '1px solid var(--line)' }}>{plats.map((x) => <button key={x} aria-pressed={x === p} onClick={() => setPick(x)}>{NAME[x]}</button>)}</div>}
      </div>
      <p className="small muted" style={{ margin: '-6px 0 0' }}>{NAME[p]} followers, {period}</p>
      <div className="aud" key={p}>
        {g.w + g.m > 0 && noGender !== p && (
          <div>
            <h3>Women and men</h3>
            <GenderRing w={g.w} m={g.m} mid={followers ? fmtNum(followers) : pct(g.w)} midLabel={followers ? 'followers' : 'women'} />
            <div className="aud-gender">
              <div><b>{pct(g.w)}</b><span className="small"><i className="rp-dot" style={{ background: '#F15A40' }} />Women</span></div>
              <div><b>{pct(g.m)}</b><span className="small"><i className="rp-dot" style={{ background: '#14A3A0' }} />Men</span></div>
            </div>
          </div>
        )}
        {amax > 0 && (
          <div>
            <h3>Age</h3>
            <div className="stack" style={{ gap: 10 }}>{a.map((x) => <Bar key={x.l} label={x.l} v={x.v} max={amax} color="var(--navy-fill)" />)}</div>
            <p className="small muted" style={{ margin: '10px 0 0' }}>The biggest group is <b>{top.l}</b> ({pct(top.v)}).</p>
          </div>
        )}
        {TOP_LISTS.map(([k, title]) => {
          const rows = topList(d, `${p}_${k}`); const max = Math.max(0, ...rows.map((r) => r[1]));
          return rows.length > 0 && (
            <div key={k} className="aud-list"><h3>{title}</h3>
              <div className="stack" style={{ gap: 10 }}>{rows.map(([n, v], i) => <Bar key={n + i} label={`${i + 1}. ${n}`} v={v} max={max} color="var(--teal)" />)}</div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export const reelPlatforms = (reels: Record<string, ReelSet> | undefined, month: string) => (['ig', 'fb'] as Meta[]).filter((p) => (reels?.[reelKey(month, p)]?.items.length ?? 0) > 0);

/** The month's best Reels, as the team picked them, with their views. */
export function TopReelsCard({ reels, month, reelsCount }: { reels: Record<string, ReelSet>; month: string; reelsCount?: number }) {
  const plats = reelPlatforms(reels, month);
  const [pick, setPick] = useState<Meta | null>(null);
  const p = pick && plats.includes(pick) ? pick : plats[0]!;
  const items = reels[reelKey(month, p)]!.items;
  return (
    <section className="card stack">
      <div className="row between">
        <h2 style={{ fontSize: 18 }}>Top Reels in {fmtMonth(month)}</h2>
        {plats.length > 1 ? <div className="seg no-print" role="group" aria-label="Platform" style={{ border: '1px solid var(--line)' }}>{plats.map((x) => <button key={x} aria-pressed={x === p} onClick={() => setPick(x)}>{NAME[x]}</button>)}</div>
          : reelsCount ? <span className="small muted">{reelsCount} Reels this month</span> : null}
      </div>
      <div className="reels" key={p}>
        {items.map((r, i) => (
          <div key={i} className="reel rp-rise" style={{ animationDelay: `${i * 60}ms` }}>
            <div className="reel-pic"><img src={r.pic} alt={`${NAME[p]} Reel ${i + 1}`} loading="lazy" /><span className="reel-rank">{i + 1}</span></div>
            {r.views > 0 && <b>{fmtNum(r.views)} views</b>}
            {r.link && /^https:\/\//i.test(r.link) && <a className="btn-link small no-print" href={r.link} target="_blank" rel="noreferrer noopener">Open on {NAME[p]}</a>}
          </div>
        ))}
      </div>
    </section>
  );
}

const HERO_CELLS: { label: string; keys: string[]; color: string }[] = [
  { label: 'Views', keys: ['ig_views', 'fb_views'], color: '#14A3A0' },
  { label: 'Reach', keys: ['ig_reach', 'fb_reach'], color: '#14A3A0' },
  { label: 'Follows', keys: ['ig_follows', 'fb_follows'], color: '#14A3A0' },
  { label: 'Likes', keys: ['ig_likes', 'fb_reactions'], color: '#F15A40' },
  { label: 'Comments', keys: ['ig_comments', 'fb_comments'], color: '#F15A40' },
  { label: 'Shares', keys: ['ig_shares', 'fb_shares'], color: '#F15A40' },
  { label: 'Saves', keys: ['ig_saves'], color: '#F15A40' },
  { label: 'Reposts', keys: ['ig_reposts'], color: '#F15A40' },
];
/** The numbers the top band shows, so the small cards under it can leave them out. */
export const HERO_LABELS = new Set(['Views', 'Reach', 'New follows']);

/**
 * The top of the report, after Instagram's Edits follower insights: the follower total large in a teal and
 * coral ring with the women and men split, and beside it the month's numbers as tiles, each with its change
 * on the month before and a small trend line. Shown when the month has a follower total.
 */
export function ReportHero({ d, prev, prevMonth, period, clientName, days, series }: { d: MonthData; prev: MonthData | null; prevMonth: string | null; period: string; clientName?: string; days?: number; series: MonthData[] }) {
  const ig = num(d, 'ig_followers_total'), fb = num(d, 'fb_followers_total');
  const total = ig + fb;
  const pt = prev ? num(prev, 'ig_followers_total') + num(prev, 'fb_followers_total') : 0;
  const diff = total - pt;
  const gp = heroGender(d);
  const g = gp ? gender(d, gp) : null;
  const ringMid = gp ? num(d, `${gp}_followers_total`) : total;
  const parts = g ? [{ v: g.w, c: '#F15A40' }, { v: g.m, c: '#14A3A0' }] : [{ v: ig, c: '#E1306C' }, { v: fb, c: '#1877F2' }];
  const pTot = parts.reduce((s, x) => s + x.v, 0) || 1;
  const r = 15.915; let off = 25;
  const whole = (n: number) => Math.round(n).toLocaleString('en-IN');
  const sum = (m: MonthData | null | undefined, ks: string[]) => (m ? ks.reduce((t, k) => t + num(m, k), 0) : 0);
  const cells = HERO_CELLS.map((c) => {
    const v = sum(d, c.keys), pv = sum(prev, c.keys);
    return { ...c, label: c.label === 'Likes' && num(d, 'fb_reactions') ? 'Likes and reactions' : c.label, v, ch: pv && v ? Math.round(((v - pv) / pv) * 100) : null, line: series.map((m) => sum(m, c.keys)) };
  }).filter((c) => c.v > 0);
  const engTotal = cells.filter((c) => c.color === '#F15A40').reduce((t, c) => t + c.v, 0);
  // One line that says what moved most, so the band starts with a comparison and not just numbers.
  const movers = cells.filter((c) => c.ch != null).sort((x, y) => Math.abs(y.ch!) - Math.abs(x.ch!)).slice(0, 2);
  return (
    <section className="card hero rp-rise">
      <div className="hero-head">
        <div><div className="hero-title">{clientName || 'Follower insights'}</div><div className="hero-sub">Follower insights · {period}{days ? ` · ${days} days` : ''}</div></div>
        {movers.length > 0 && prevMonth && (
          <div className="hero-movers">{movers.map((m) => <span key={m.label} className={`hero-mover ${m.ch! >= 0 ? 'up' : 'down'}`}>{m.label} {m.ch! >= 0 ? '▲' : '▼'} {Math.abs(m.ch!)}%</span>)}<span className="hero-sub">on {fmtMonth(prevMonth)}</span></div>
        )}
      </div>
      <div className="hero-body">
        <div className="hero-left">
          <div className="hero-ring">
            <svg viewBox="0 0 42 42" role="img" aria-label={g ? `${whole(ringMid)} ${gp === 'fb' ? 'Facebook' : 'Instagram'} followers: women ${pct(g.w)}, men ${pct(g.m)}` : `${whole(total)} followers`}>
              <circle cx="21" cy="21" r={r} fill="none" stroke="var(--hero-track)" strokeWidth="3.4" />
              {parts.map((x, i) => {
                const share = (x.v / pTot) * 100; const gap = parts.length > 1 && x.v > 0 ? 1.4 : 0;
                const len = Math.max(0, share - gap);
                const el = <circle key={i} cx="21" cy="21" r={r} fill="none" stroke={x.c} strokeWidth="3.4" strokeDasharray={`${len} ${100 - len}`} strokeDashoffset={off - gap / 2} className="rp-ring" style={{ animationDelay: `${i * 200}ms` }} />;
                off -= share; return el;
              })}
            </svg>
            <div className="hero-ring-mid">
              <b><CountUp n={ringMid} fmt={whole} /></b>
              <span>{gp && fb && ig ? `${gp === 'ig' ? 'Instagram' : 'Facebook'} followers` : 'Followers'}</span>
              {pt > 0 && prevMonth && <em className={diff >= 0 ? 'up' : 'down'}>{diff >= 0 ? '▲ +' : '▼ −'}{whole(Math.abs(diff))} since {fmtMonth(prevMonth).split(' ')[0]}</em>}
            </div>
          </div>
          {g && (
            <div className="hero-gender">
              <div className="hero-gender-bar" aria-hidden="true"><i className="rp-grow" style={{ width: `${(g.w / (g.w + g.m)) * 100}%`, background: '#F15A40' }} /><i className="rp-grow" style={{ width: `${(g.m / (g.w + g.m)) * 100}%`, background: '#14A3A0', animationDelay: '120ms' }} /></div>
              <div className="hero-gender-row">
                <div><b style={{ color: '#F15A40' }}>{pct(g.w)}</b><span>Women</span></div>
                <div style={{ textAlign: 'right' }}><b style={{ color: '#14A3A0' }}>{pct(g.m)}</b><span>Men</span></div>
              </div>
            </div>
          )}
          {ig > 0 && fb > 0 && <span className="small muted">Instagram {whole(ig)} · Facebook {whole(fb)} · {whole(total)} in all</span>}
        </div>
        {cells.length > 0 && (
          <div className="hero-grid">
            {cells.map((c, i) => (
              <div key={c.label} className="hero-tile rp-rise" style={{ animationDelay: `${i * 50}ms`, ['--tile' as string]: c.color }}>
                <div className="hero-tile-top"><span className="hero-label">{c.label}</span>{c.ch != null && <ChangeBadge c={c.ch} />}</div>
                <b><CountUp n={c.v} fmt={fmtNum} /></b>
                {c.line.filter((v) => v > 0).length > 1 ? <Spark values={c.line} color={c.color} w={140} h={30} />
                  : c.color === '#F15A40' && engTotal > 0 ? (
                    <div className="hero-share" title={`${c.label}: ${Math.round((c.v / engTotal) * 100)}% of likes, comments, shares, saves and reposts`}>
                      <div className="rp-track"><div className="rp-grow" style={{ width: `${(c.v / engTotal) * 100}%`, background: c.color }} /></div>
                      <span>{Math.round((c.v / engTotal) * 100)}% of all actions</span>
                    </div>
                  ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** The platform whose women and men split the top band's ring shows, if any. */
export const heroGender = (d: MonthData): Meta | null => (['ig'] as Meta[]).find((p) => gender(d, p).w + gender(d, p).m > 0 && num(d, `${p}_followers_total`) > 0) ?? null;
