import { useEffect, useMemo, useState } from 'react';
import Modal from './Modal';
import { toNum } from '../data/metaImport';
import {
  adTotals, campaignsOf, fmtMonth, fmtPeriod, isDecimal, isPercent, loadReport, MAX_CAMPAIGNS, MAX_REELS, periodOf, reelKey, reelPicture, saveTyped, TOP_LISTS, topList,
  TYPED_FORMATS, TYPED_NAME, typedChanges, typedFields, type AdCampaign, type MonthData, type ReportData, type TopReel, type TypedPlatform,
} from '../data/reports';
import type { Client } from '../data/clients';
import '../pages/work.css';
import './report.css';

const lastMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const inr = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const PLATFORM_NAME = TYPED_NAME;
const PLATFORMS: TypedPlatform[] = ['ig', 'fb', 'yt'];
const unit = (k: string) => (k === 'yt_ctr' || isPercent(k) ? '%' : k === 'yt_watch_hours' ? ' hours' : '');
/** Rupees go in front: ₹4,500. */
const money = (k: string, n: number) => (k === 'ad_spend' || k === 'ad_cpr' || k === 'ad_cpc' ? `₹${inr(n)}` : `${inr(n)}${unit(k)}`);
type ListRows = [string, string][];
type ReelRow = { pic: string; views: string; link: string };
type CampRow = { name: string; spend: string; reach: string; cpc: string; leads: string };
const CAMP_BOXES: [keyof CampRow, string, string?][] = [['spend', 'Ad spend', '₹'], ['reach', 'Total reach'], ['cpc', 'Cost per click', '₹'], ['leads', 'Leads']];
const emptyList = (): ListRows => Array.from({ length: 5 }, () => ['', '']);
const listOf = (d: MonthData | undefined, key: string): ListRows => { const r = topList(d, key).map(([n, v]) => [n, String(v)] as [string, string]); return [...r, ...emptyList()].slice(0, 5); };
const listJson = (rows: ListRows) => { const ok = rows.map(([n, v]) => [n.trim(), read(v, true)] as const).filter(([n, v]) => n && typeof v === 'number'); return ok.length ? JSON.stringify(ok) : ''; };
const listBad = (rows: ListRows) => rows.some(([n, v]) => (n.trim() && read(v, true) === 'bad') || (!n.trim() && v.trim()) || (n.trim() && !v.trim()));
const isLink = (v: string) => !v.trim() || /^https:\/\/[^\s]+\.[^\s]+$/i.test(v.trim());

/**
 * What a box holds: empty, a number, or something that isn't a number. Takes 21,26,763 and short forms like 1.3 lakh or 87.3K.
 * Watch time in hours and click-through rate keep two decimals (12.5 hours, 4.3%); every other number is whole.
 */
function read(raw: string, decimals = false): number | null | 'bad' {
  const t = raw.trim().replace(/\s*%$/, '');
  if (!t) return null;
  if (!/[0-9०-९]/.test(t) || /-/.test(t)) return 'bad';
  const n = toNum(t.replace(/(\d)\s*([kKmM])$/, '$1 $2').replace(/(\d)\s*[lL]$/, '$1 lakh').replace(/(\d)\s*cr$/i, '$1 crore'));
  if (!Number.isFinite(n) || n < 0) return 'bad';
  return decimals ? Math.round(n * 100) / 100 : Math.round(n);
}

/**
 * Type a month's numbers for one client and one platform, straight from Business Suite's cards.
 * Only the boxes that are filled in are saved; the rest of the month stays as it is.
 */
export default function TypeNumbers({ me, clients, cid: startCid, report, platform = 'ig', onClose, onSaved }: {
  me: string; clients: Client[]; cid: string; report: ReportData | null; platform?: TypedPlatform;
  onClose: () => void; onSaved: (cid: string, month: string, p: TypedPlatform, count: number) => void;
}) {
  const [cid, setCid] = useState(startCid);
  const [month, setMonth] = useState(lastMonth());
  const [p, setP] = useState<TypedPlatform>(platform);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [data, setData] = useState<ReportData | null>(cid === startCid ? report : null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [range, setRange] = useState<{ mode: 'month' | 'other'; from: string; to: string }>({ mode: 'month', from: '', to: '' });
  const [lists, setLists] = useState<Record<string, ListRows>>({});
  const [reels, setReels] = useState<ReelRow[] | null>(null);
  const [picErr, setPicErr] = useState('');
  const [words, setWords] = useState<Record<string, string>>({});
  const [camps, setCamps] = useState<CampRow[] | null>(null);

  useEffect(() => {
    if (!cid) { setData(null); return; }
    if (cid === startCid && report) { setData(report); return; }
    setData(null);
    loadReport(cid).then(setData, (e: Error) => setErr(e.message));
  }, [cid, startCid, report]);

  const groups = typedFields(p);
  const had = data?.months[month];
  const meta = p !== 'yt';
  const savedReels = meta && data ? data.reels?.[reelKey(month, p)]?.items ?? [] : [];
  // The dates, the top lists and the Reels start from what the month already has, so they can be changed in place.
  useEffect(() => {
    const per = periodOf(had);
    setRange(per ? { mode: 'other', from: per.from, to: per.to } : { mode: 'month', from: '', to: '' });
    setLists(p === 'ig' ? Object.fromEntries(TOP_LISTS.map(([k]) => [`${p}_${k}`, listOf(had, `${p}_${k}`)])) : {});
    setReels(null); setPicErr(''); setCamps(null);
    setWords(Object.fromEntries(typedFields(p).flatMap((g) => (g.text ? [[g.text[0], typeof had?.[g.text[0]] === 'string' ? String(had[g.text[0]]) : '']] : []))));
  }, [cid, month, p, data]); // eslint-disable-line react-hooks/exhaustive-deps
  const parsed = useMemo(() => Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, read(v, isDecimal(k))])), [vals]);
  const bad = Object.entries(parsed).filter(([, v]) => v === 'bad').map(([k]) => k);
  const typed = Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === 'number')) as Record<string, number>;
  const changes = typedChanges(p, typed, had);
  const changed = Object.keys(changes).filter((k) => (+(had?.[k] ?? 0) || 0) !== changes[k]);

  // Text that changes: the dates and the top lists.
  const per = periodOf(had);
  const rangeBad = range.mode === 'other' && (!range.from || !range.to || range.to < range.from);
  const text: Record<string, string> = {};
  if (range.mode === 'other' && !rangeBad && (range.from !== per?.from || range.to !== per?.to)) { text.period_from = range.from; text.period_to = range.to; }
  if (range.mode === 'month' && per) { text.period_from = ''; text.period_to = ''; }
  for (const [k, w] of Object.entries(words)) { const was = typeof had?.[k] === 'string' ? String(had[k]) : ''; if (w.trim() !== was) text[k] = w.trim(); }
  const badLists = Object.entries(lists).filter(([, rows]) => listBad(rows)).map(([k]) => k);
  for (const [k, rows] of Object.entries(lists)) { const j = listJson(rows); if (!listBad(rows) && j !== (typeof had?.[k] === 'string' ? had[k] : '') && (j || had?.[k])) text[k] = j; }
  const reelRows = reels ?? savedReels.map((r) => ({ pic: r.pic, views: String(r.views || ''), link: r.link ?? '' }));
  const reelBad = reels ? reels.map((r, i) => (!r.pic ? `Add a picture for Reel ${i + 1}, or take it off.` : read(r.views) === 'bad' ? `Reel ${i + 1}'s views aren't a number.` : !isLink(r.link) ? `Reel ${i + 1}'s link must start with https://.` : '')).filter(Boolean) : [];
  const reelItems: TopReel[] | null = reels && !reelBad.length ? reels.map((r) => ({ pic: r.pic, views: (read(r.views) as number | null) ?? 0, ...(r.link.trim() ? { link: r.link.trim() } : {}) })) : null;
  const reelsChanged = !!reelItems && JSON.stringify(reelItems) !== JSON.stringify(savedReels);

  // Ads: one row per campaign, saved with the month's totals.
  const savedCamps = campaignsOf(had);
  const campRows: CampRow[] = camps ?? savedCamps.map((c) => ({ name: c.name, spend: c.spend ? inr(c.spend) : '', reach: c.reach ? inr(c.reach) : '', cpc: c.cpc ? inr(c.cpc) : '', leads: c.leads ? inr(c.leads) : '' }));
  const campBad = camps ? camps.flatMap((c, i) => [
    !c.name.trim() ? `Add a name for campaign ${i + 1}, or take it off.` : '',
    ...CAMP_BOXES.map(([k, l]) => (read(c[k], k === 'spend' || k === 'cpc') === 'bad' ? `Campaign ${i + 1}'s ${l.toLowerCase()} isn't a number.` : '')),
  ]).filter(Boolean) : [];
  const campItems: AdCampaign[] | null = camps && !campBad.length ? camps.map((c) => ({ name: c.name.trim(), ...Object.fromEntries(CAMP_BOXES.map(([k]) => [k, (read(c[k], k === 'spend' || k === 'cpc') as number | null) ?? 0])) }) as AdCampaign) : null;
  const campsChanged = !!campItems && JSON.stringify(campItems) !== JSON.stringify(savedCamps);
  const campTotals = adTotals(campItems ?? savedCamps);
  const adOut: Record<string, string | number> = campsChanged ? { ad_campaigns: JSON.stringify(campItems), ad_spend: campTotals.spend, ad_reach: campTotals.reach, ad_leads: campTotals.leads, ad_cpc: campTotals.cpc, ...(had?.ad_campaign ? { ad_campaign: '' } : {}) } : {};

  const blockers = bad.length + badLists.length + reelBad.length + campBad.length + (rangeBad ? 1 : 0);
  const count = Object.keys(typed).length + Object.keys(text).filter((k) => k !== 'period_to').length + (reelsChanged ? 1 : 0) + (campsChanged ? 1 : 0);
  const onlyNumbers = !Object.keys(text).length && !reelsChanged && !campsChanged;
  const client = clients.find((c) => c.id === cid);

  const switchPlatform = (next: TypedPlatform) => { if (next !== p) { setP(next); setVals({}); } };
  const save = async () => {
    if (!cid || !count || blockers) return;
    setBusy(true); setErr('');
    try { await saveTyped(me, cid, month, p, typed, had, { text: { ...text, ...adOut }, reels: reelsChanged ? reelItems : null }); onSaved(cid, month, p, count); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  const setReel = (i: number, patch: Partial<ReelRow>) => setReels(reelRows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const pickPic = async (i: number, f: File | undefined) => {
    if (!f) return;
    setPicErr('');
    try { const pic = await reelPicture(f); setReel(i, { pic }); } catch (e) { setPicErr(e instanceof Error ? e.message : String(e)); }
  };
  const setList = (k: string, i: number, j: 0 | 1, v: string) => setLists({ ...lists, [k]: lists[k]!.map((r, n) => (n === i ? (j ? [r[0], v] : [v, r[1]]) as [string, string] : r)) });
  const numberGroup = (g: ReturnType<typeof typedFields>[number]) => (
    <fieldset key={g.title} className="stack tn-group">
      <legend>{g.title}</legend>
      {g.hint && <p className="small muted" style={{ margin: '0 0 2px' }}>{g.hint}</p>}
      {g.text && (
        <label className="field tn-field">
          <span>{g.text[1]}</span>
          <input className="input" autoComplete="off" maxLength={120} value={words[g.text[0]] ?? ''} onChange={(e) => setWords({ ...words, [g.text![0]]: e.target.value })} />
        </label>
      )}
      <div className={`tn-grid${g.ages ? ' tn-ages' : ''}`}>
        {g.fields.map(([k, label, note]) => {
          const now = +(had?.[k] ?? 0) || 0; const v = parsed[k];
          return (
            <label key={k} className="field tn-field">
              <span>{label}{note && <span className="tn-note"> · {note}</span>}</span>
              <input className={`input${v === 'bad' ? ' tn-bad' : ''}`} inputMode="decimal" autoComplete="off" value={vals[k] ?? ''}
                aria-invalid={v === 'bad'}
                onChange={(e) => setVals({ ...vals, [k]: e.target.value })} />
              <span className="tn-now">
                {v === 'bad' ? <span className="tn-err">Not a number</span>
                  : typeof v === 'number' ? <strong className="tn-will">{v ? `${g.ages ? '' : 'Saves as '}${money(k, v)}` : now ? 'Clears it' : 'Saves as 0'}</strong>
                    : now ? <>Now {money(k, now)}</> : <>{g.ages ? '' : 'Empty now'}</>}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );

  return (
    <Modal title="Type numbers" wide onClose={onClose}
      footer={<div className="row">
        <button className="btn btn-primary" disabled={!cid || !data || !count || !!blockers || busy} onClick={() => void save()}>
          {busy ? 'Saving…' : count ? `Save ${count} ${onlyNumbers ? 'number' : 'change'}${count === 1 ? '' : 's'}` : 'Save'}
        </button>
        <button className="btn" onClick={onClose}>Cancel</button>
        {count > 0 && !blockers && <span className="small muted">{PLATFORM_NAME[p]}, {fmtMonth(month)}{range.mode === 'other' && !rangeBad ? ` (${fmtPeriod({ from: range.from, to: range.to, days: 0 })})` : ''}, {client?.name}</span>}
      </div>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="tn-pick">
          <label className="field"><span>Client</span>
            <select className="input" value={cid} onChange={(e) => { setCid(e.target.value); setErr(''); }}>
              <option value="">Pick a client</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="field"><span>Month</span>
            <input className="input" type="month" required value={month} max={new Date().toISOString().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          </label>
          <div className="field"><span>Platform</span>
            <div className="seg" role="group" aria-label="Platform">
              {PLATFORMS.map((x) => <button key={x} type="button" aria-pressed={p === x} onClick={() => switchPlatform(x)}>{PLATFORM_NAME[x]}</button>)}
            </div>
          </div>
        </div>

        {err && <div className="error" role="alert">{err}</div>}
        {!cid ? <p className="small muted" style={{ margin: 0 }}>Pick a client to start.</p> : !data ? <p className="small muted" style={{ margin: 0 }}>Loading {client?.name ?? 'the'} report…</p> : (
          <>
            <p className="small" style={{ margin: 0 }}>
              {had ? `${fmtMonth(month)} already has numbers. ` : `${fmtMonth(month)} is a new month for ${client?.name}. `}
              Only the boxes you fill in are saved. Leave a box empty to keep what's there, or type 0 to clear it.
            </p>
            <fieldset className="stack tn-group">
              <legend>Dates these numbers cover</legend>
              <div className="tn-radio small" role="radiogroup">
                <label><input type="radio" name="tn-range" checked={range.mode === 'month'} onChange={() => setRange({ ...range, mode: 'month' })} /> The whole month</label>
                <label><input type="radio" name="tn-range" checked={range.mode === 'other'} onChange={() => setRange({ mode: 'other', from: range.from || `${month}-01`, to: range.to || new Date(+month.slice(0, 4), +month.slice(5, 7), 0).toLocaleDateString('en-CA') })} /> Other dates, like Instagram's last 30 days</label>
              </div>
              {range.mode === 'other' && (
                <div className="row" style={{ alignItems: 'flex-end' }}>
                  <label className="field"><span>From</span><input className="input" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
                  <label className="field"><span>To</span><input className="input" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
                  <span className="small muted" style={{ paddingBottom: 12 }}>{rangeBad ? <span className="tn-err">Pick a From date before the To date.</span> : `${periodOf({ period_from: range.from, period_to: range.to })!.days} days. The report shows these dates under ${fmtMonth(month)}.`}</span>
                </div>
              )}
              {range.mode === 'month' && per && <p className="small muted" style={{ margin: 0 }}>Saving takes off the dates {fmtPeriod(per)}.</p>}
            </fieldset>

            {groups.filter((g) => g.title !== 'Posts').map(numberGroup)}

            {meta && (
              <fieldset className="stack tn-group">
                <legend>Ads</legend>
                <p className="small muted" style={{ margin: '0 0 2px' }}>One row for each campaign, from Ads Manager for the same dates, Instagram and Facebook together. Typing them on either platform saves the same campaigns.</p>
                {campRows.map((c, i) => (
                  <div key={i} className="tn-camp stack">
                    <div className="row between" style={{ alignItems: 'flex-end', gap: 10 }}>
                      <label className="field tn-field" style={{ flex: 1 }}><span>Campaign {i + 1} name</span>
                        <input className="input" autoComplete="off" maxLength={120} value={c.name} onChange={(e) => setCamps(campRows.map((r, j) => (j === i ? { ...r, name: e.target.value } : r)))} /></label>
                      <button type="button" className="btn btn-ghost small" onClick={() => setCamps(campRows.filter((_, j) => j !== i))}>Take off</button>
                    </div>
                    <div className="tn-grid tn-camp-grid">
                      {CAMP_BOXES.map(([k, label, note]) => {
                        const v = read(c[k], k === 'spend' || k === 'cpc');
                        return (
                          <label key={k} className="field tn-field">
                            <span>{label}{note && <span className="tn-note"> · {note}</span>}</span>
                            <input className={`input${v === 'bad' ? ' tn-bad' : ''}`} inputMode="decimal" autoComplete="off" value={c[k]} aria-invalid={v === 'bad'}
                              onChange={(e) => setCamps(campRows.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)))} />
                            {v === 'bad' && <span className="tn-now"><span className="tn-err">Not a number</span></span>}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {campRows.length < MAX_CAMPAIGNS && <button type="button" className="btn btn-ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setCamps([...campRows, { name: '', spend: '', reach: '', cpc: '', leads: '' }])}>Add a campaign</button>}
                {campBad.length > 0 && <p className="small tn-err" style={{ margin: 0 }}>{campBad[0]}</p>}
                {campRows.length > 1 && !campBad.length && <p className="small muted" style={{ margin: 0 }}>All campaigns together: {money('ad_spend', campTotals.spend)} spent, reach {inr(campTotals.reach)}, {inr(campTotals.leads)} leads{campTotals.cpc ? `, ${money('ad_cpc', campTotals.cpc)} per click` : ''}.</p>}
              </fieldset>
            )}

            {p === 'ig' && (
              <fieldset className="stack tn-group">
                <legend>Top cities and countries</legend>
                <p className="small muted" style={{ margin: '0 0 2px' }}>Up to 5 of each, with the percentage of followers. Clear a row to take it off.</p>
                <div className="tn-two">
                  {TOP_LISTS.map(([key, title, ph]) => {
                    const k = `${p}_${key}`; const rows = lists[k] ?? emptyList();
                    return (
                      <div key={k} className="stack" style={{ gap: 8 }}>
                        <span className="small" style={{ fontWeight: 600 }}>{title}</span>
                        <div className="tn-rows">
                          {rows.map(([n, v], i) => (
                            <div key={i} className="tn-row">
                              <span className="small muted">{i + 1}.</span>
                              <input className="input" aria-label={`${title} ${i + 1}`} placeholder={ph} value={n} onChange={(e) => setList(k, i, 0, e.target.value)} />
                              <input className={`input${read(v, true) === 'bad' ? ' tn-bad' : ''}`} aria-label={`${title} ${i + 1} percentage`} inputMode="decimal" placeholder="%" value={v} onChange={(e) => setList(k, i, 1, e.target.value)} />
                            </div>
                          ))}
                        </div>
                        {badLists.includes(k) && <span className="tn-err small">Give each row a name and a percentage.</span>}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {meta && (
              <fieldset className="stack tn-group">
                <legend>Top Reels</legend>
                <p className="small muted" style={{ margin: '0 0 2px' }}>Up to {MAX_REELS}, best first. Add a picture of each Reel (a screenshot is fine), its views and its link.</p>
                {picErr && <div className="error" role="alert">{picErr}</div>}
                <div className="stack" style={{ gap: 10 }}>
                  {reelRows.map((r, i) => (
                    <div key={i} className="tn-reel">
                      <label className="tn-pic" title="Pick a picture">
                        {r.pic ? <img src={r.pic} alt={`Reel ${i + 1}`} /> : <span>Add picture</span>}
                        <input type="file" accept="image/*" aria-label={`Picture for Reel ${i + 1}`} onChange={(e) => void pickPic(i, e.target.files?.[0])} />
                      </label>
                      <label className="field"><span>Views</span><input className={`input${read(r.views) === 'bad' ? ' tn-bad' : ''}`} inputMode="decimal" value={r.views} onChange={(e) => setReel(i, { views: e.target.value })} /></label>
                      <label className="field"><span>Link (optional)</span><input className={`input${!isLink(r.link) ? ' tn-bad' : ''}`} inputMode="url" placeholder="https://www.instagram.com/reel/…" value={r.link} onChange={(e) => setReel(i, { link: e.target.value })} /></label>
                      <button type="button" className="btn-link small" onClick={() => setReels(reelRows.filter((_, j) => j !== i))}>Take off</button>
                    </div>
                  ))}
                  {reelBad.map((m) => <span key={m} className="tn-err small">{m}</span>)}
                  {reelRows.length < MAX_REELS && <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => setReels([...reelRows, { pic: '', views: '', link: '' }])}>{reelRows.length ? 'Add another Reel' : 'Add a Reel'}</button>}
                </div>
              </fieldset>
            )}

            {groups.filter((g) => g.title === 'Posts').map(numberGroup)}

            {(changed.length > 0 || !onlyNumbers) && !blockers && (
              <section className="imp-month">
                <h3>What changes</h3>
                <table className="imp-table">
                  <thead><tr><th>Number</th><th>Now</th><th>After saving</th></tr></thead>
                  <tbody>{changed.map((k) => {
                    const fmt = TYPED_FORMATS.find(([f]) => f === k);
                    const label = fmt ? `${fmt[1]}, Instagram and Facebook together`
                      : k === 'posts_yt' ? 'YouTube posts, videos and Shorts together'
                        : k.startsWith('ad_') ? `Ads ${(groups.flatMap((g) => g.fields).find(([f]) => f === k)?.[1] ?? k).toLowerCase()}`
                        : `${PLATFORM_NAME[p]} ${(groups.flatMap((g) => g.fields).find(([f]) => f === k)?.[1] ?? k).toLowerCase().replace('shorts', 'Shorts')}`;
                    const now = +(had?.[k] ?? 0) || 0;
                    return <tr key={k} className="changed"><td>{label}</td><td>{now ? money(k, now) : '—'}</td><td>{changes[k] ? money(k, changes[k]!) : 'Cleared'}</td></tr>;
                  })}
                  {campsChanged && <tr className="changed"><td>Ads campaigns</td><td>{savedCamps.length ? `${savedCamps.length} · ${money('ad_spend', adTotals(savedCamps).spend)}` : '—'}</td><td>{campItems!.length ? `${campItems!.length} · ${money('ad_spend', campTotals.spend)} spent, ${inr(campTotals.leads)} leads` : 'Cleared'}</td></tr>}
                  {'period_from' in text && <tr className="changed"><td>Dates</td><td>{per ? fmtPeriod(per) : 'Whole month'}</td><td>{text.period_from ? fmtPeriod({ from: text.period_from, to: text.period_to!, days: 0 }) : 'Whole month'}</td></tr>}
                  {TOP_LISTS.map(([key, title]) => `${p}_${key}` in text && <tr key={key} className="changed"><td>{PLATFORM_NAME[p]} {title.toLowerCase()}</td><td>{topList(had, `${p}_${key}`).length || '—'}</td><td>{text[`${p}_${key}`] ? `${(JSON.parse(text[`${p}_${key}`]!) as unknown[]).length} listed` : 'Cleared'}</td></tr>)}
                  {reelsChanged && <tr className="changed"><td>{PLATFORM_NAME[p]} top Reels</td><td>{savedReels.length || '—'}</td><td>{reelItems!.length || 'Cleared'}</td></tr>}
                  </tbody>
                </table>
              </section>
            )}
          </>
        )}
      </form>
    </Modal>
  );
}
