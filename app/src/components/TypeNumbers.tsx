import { useEffect, useMemo, useState } from 'react';
import Modal from './Modal';
import { toNum } from '../data/metaImport';
import {
  DECIMAL_FIELDS, fmtMonth, loadReport, saveTyped, TYPED_FORMATS, TYPED_NAME, typedChanges, typedFields,
  type ReportData, type TypedPlatform,
} from '../data/reports';
import type { Client } from '../data/clients';
import '../pages/work.css';
import './report.css';

const lastMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const inr = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const PLATFORM_NAME = TYPED_NAME;
const PLATFORMS: TypedPlatform[] = ['ig', 'fb', 'yt'];
const unit = (k: string) => (k === 'yt_ctr' ? '%' : k === 'yt_watch_hours' ? ' hours' : '');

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

  useEffect(() => {
    if (!cid) { setData(null); return; }
    if (cid === startCid && report) { setData(report); return; }
    setData(null);
    loadReport(cid).then(setData, (e: Error) => setErr(e.message));
  }, [cid, startCid, report]);

  const groups = typedFields(p);
  const had = data?.months[month];
  const parsed = useMemo(() => Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, read(v, DECIMAL_FIELDS.has(k))])), [vals]);
  const bad = Object.entries(parsed).filter(([, v]) => v === 'bad').map(([k]) => k);
  const typed = Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === 'number')) as Record<string, number>;
  const changes = typedChanges(p, typed, had);
  const changed = Object.keys(changes).filter((k) => (+(had?.[k] ?? 0) || 0) !== changes[k]);
  const count = Object.keys(typed).length;
  const client = clients.find((c) => c.id === cid);

  const switchPlatform = (next: TypedPlatform) => { if (next !== p) { setP(next); setVals({}); } };
  const save = async () => {
    if (!cid || !count || bad.length) return;
    setBusy(true); setErr('');
    try { await saveTyped(me, cid, month, p, typed, had); onSaved(cid, month, p, count); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };

  return (
    <Modal title="Type numbers" wide onClose={onClose}
      footer={<div className="row">
        <button className="btn btn-primary" disabled={!cid || !data || !count || !!bad.length || busy} onClick={() => void save()}>
          {busy ? 'Saving…' : count ? `Save ${count} number${count === 1 ? '' : 's'}` : 'Save'}
        </button>
        <button className="btn" onClick={onClose}>Cancel</button>
        {count > 0 && !bad.length && <span className="small muted">{PLATFORM_NAME[p]}, {fmtMonth(month)}, {client?.name}</span>}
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
            {groups.map((g) => (
              <fieldset key={g.title} className="stack tn-group">
                <legend>{g.title}</legend>
                {g.hint && <p className="small muted" style={{ margin: '0 0 2px' }}>{g.hint}</p>}
                <div className="tn-grid">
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
                            : typeof v === 'number' ? <strong className="tn-will">{v ? `Saves as ${inr(v)}${unit(k)}` : now ? 'Clears it' : 'Saves as 0'}</strong>
                              : now ? <>Now {inr(now)}{unit(k)}</> : <>Empty now</>}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}

            {changed.length > 0 && !bad.length && (
              <section className="imp-month">
                <h3>What changes</h3>
                <table className="imp-table">
                  <thead><tr><th>Number</th><th>Now</th><th>After saving</th></tr></thead>
                  <tbody>{changed.map((k) => {
                    const fmt = TYPED_FORMATS.find(([f]) => f === k);
                    const label = fmt ? `${fmt[1]}, Instagram and Facebook together`
                      : k === 'posts_yt' ? 'YouTube posts, videos and Shorts together'
                        : `${PLATFORM_NAME[p]} ${(groups.flatMap((g) => g.fields).find(([f]) => f === k)?.[1] ?? k).toLowerCase().replace('shorts', 'Shorts')}`;
                    const now = +(had?.[k] ?? 0) || 0;
                    return <tr key={k} className="changed"><td>{label}</td><td>{now ? `${inr(now)}${unit(k)}` : '—'}</td><td>{changes[k] ? `${inr(changes[k]!)}${unit(k)}` : 'Cleared'}</td></tr>;
                  })}</tbody>
                </table>
              </section>
            )}
          </>
        )}
      </form>
    </Modal>
  );
}
