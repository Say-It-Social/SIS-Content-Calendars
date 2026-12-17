import { useState } from 'react';
import Modal from './Modal';
import { readSheets } from '../data/sheets';
import { FORMATS, readMeta, type ImportResult, type Source } from '../data/metaImport';
import type { Sheet } from '../data/sheets';
import { FIELD_GROUPS, fmtMonth, saveImported, type ReportData } from '../data/reports';

const LABEL: Record<string, string> = Object.fromEntries(FIELD_GROUPS.flatMap((g) => g.fields.map(([k, l]) => [k, `${g.title} ${l.toLowerCase()}`])));
const ORDER = FIELD_GROUPS.flatMap((g) => g.fields.map(([k]) => k));
const KIND: Record<string, string> = { metric: 'Read', table: 'Read', posts: 'Read', ads: 'Read', reach: 'Type in', skipped: 'Left out' };

/** Upload Meta's raw exports (Excel or CSV), check what was found, then save it into the report. */
export default function MetaImport({ me, cid, clientName, data, onClose, onSaved }: {
  me: string; cid: string; clientName: string; data: ReportData; onClose: () => void; onSaved: () => void;
}) {
  const [src, setSrc] = useState<Source>('ig');
  const [files, setFiles] = useState<File[]>([]);
  const [res, setRes] = useState<ImportResult | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  /** Month reach typed in by the team, by "month|field". */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [sheets, setSheets] = useState<{ name: string; sheets: Sheet[] }[]>([]);
  /** Accounts in per-post exports that the team left out. */
  const [leave, setLeave] = useState<Set<string>>(new Set());

  const read = async (list: File[], source = src) => {
    setErr(''); setRes(null); setFiles(list); setTyped({}); setLeave(new Set()); setSheets([]);
    if (!list.length) return;
    try {
      const read = await Promise.all(list.map(async (f) => ({ name: f.name, sheets: await readSheets(f) })));
      setSheets(read); setRes(readMeta(read, source));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const toggle = (key: string) => {
    const next = new Set(leave); if (next.has(key)) next.delete(key); else next.add(key);
    setLeave(next); setRes(readMeta(sheets, src, next));
  };
  const months = res ? Object.keys(res.months).sort() : [];
  const reach = res?.reach ?? [];
  const typedNum = (k: string) => { const n = parseFloat((typed[k] ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; };
  /** True when the number saved now is the daily viewers added up, which is too high, so saving clears it unless a number is typed. */
  const addedUp = (r: { month: string; field: string; dailySum: number }) => { const now = +(data.months[r.month]?.[r.field] ?? 0) || 0; return now > 0 && Math.abs(now - r.dailySum) < 1; };
  /** Numbers added up from single posts stay out when the report already has the account's own total for them. */
  const kept = (m: string, k: string) => !!res?.fromPosts.includes(`${m}|${k}`) && (+(data.months[m]?.[k] ?? 0) || 0) > 0;
  const toSave = () => {
    const out: Record<string, Record<string, number>> = Object.fromEntries(Object.entries(res?.months ?? {})
      .map(([m, f]) => [m, Object.fromEntries(Object.entries(f).filter(([k]) => !kept(m, k)))] as const)
      .filter(([, f]) => Object.keys(f).length));
    // Each format's total is Instagram's plus Facebook's: a platform not in these files keeps what it had.
    for (const [m, f] of Object.entries(out)) for (const fmt of FORMATS) {
      if (f[`${fmt}_ig`] == null && f[`${fmt}_fb`] == null) continue;
      const had = data.months[m];
      f[fmt] = (['ig', 'fb'] as const).reduce((t, p) => t + (f[`${fmt}_${p}`] ?? (+(had?.[`${fmt}_${p}`] ?? 0) || 0)), 0);
    }
    for (const r of reach) {
      const k = `${r.month}|${r.field}`; const n = typedNum(k);
      if (n) (out[r.month] ??= {})[r.field] = n;
      else if (addedUp(r)) (out[r.month] ??= {})[r.field] = 0;
    }
    return out;
  };
  const save = async () => {
    if (!res) return;
    setBusy(true); setErr('');
    try { await saveImported(me, cid, toSave(), res.ads); onSaved(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  const saving = res ? toSave() : {};
  const saveMonths = Object.keys(saving).length;
  const nothing = res && !saveMonths && !res.ads;

  return (
    <Modal title={`Import Meta numbers for ${clientName}`} wide onClose={onClose}
      footer={<div className="row">
        <button className="btn btn-primary" disabled={!res || !!nothing || busy} onClick={() => void save()}>
          {busy ? 'Saving…' : res && !nothing ? `Save ${[saveMonths ? `${saveMonths} month${saveMonths === 1 ? '' : 's'}` : '', res.ads ? 'ads' : ''].filter(Boolean).join(' and ')}` : 'Save'}
        </button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>}>
      <div className="stack">
        <p className="small" style={{ margin: 0 }}>Download the raw data from Meta Business Suite or Ads Manager and add the files here, Excel or CSV. You can add several at once. You'll see what was found before anything is saved.</p>
        <fieldset className="row imp-src" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="small" style={{ fontWeight: 700, marginBottom: 6 }}>If a file doesn't say, it's from</legend>
          {(['ig', 'fb'] as Source[]).map((s) => (
            <label key={s} className="row small" style={{ gap: 6 }}>
              <input type="radio" name="imp-src" checked={src === s} onChange={() => { setSrc(s); setRes(sheets.length ? readMeta(sheets, s, leave) : null); }} />
              {s === 'ig' ? 'Instagram' : 'Facebook'}
            </label>
          ))}
        </fieldset>
        <label className={`imp-drop${over ? ' over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void read(Array.from(e.dataTransfer.files)); }}>
          <input type="file" multiple accept=".csv,.xlsx,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => void read(Array.from(e.target.files ?? []))} />
          <strong>{files.length ? `${files.length} file${files.length === 1 ? '' : 's'} added` : 'Choose files'}</strong>
          <span className="small muted">{files.length ? 'Choose again to swap them' : 'or drop them here'}</span>
        </label>
        {err && <div className="error" role="alert">{err}</div>}

        {res && (
          <>
            <ul className="imp-files">
              {res.files.map((f, i) => (
                <li key={i} className={f.kind === 'skipped' ? 'skip' : ''}><span className="imp-tag">{KIND[f.kind]}</span><span><strong>{f.file}</strong> · {f.summary}
                  {f.accounts && (
                    <span className="imp-accounts">
                      <span className="small">This file has {f.accounts.length} accounts. Untick any that aren't {clientName}'s.</span>
                      {f.accounts.map((a) => (
                        <label key={a.key} className="row small" style={{ gap: 6 }}>
                          <input type="checkbox" checked={!leave.has(a.key)} onChange={() => toggle(a.key)} />
                          {a.name}{a.name !== a.key ? ` (${a.key})` : ''}, {a.posts} post{a.posts === 1 ? '' : 's'}
                        </label>
                      ))}
                    </span>
                  )}</span></li>
              ))}
            </ul>
            {res.notes.map((n) => <p key={n} className="small muted" style={{ margin: 0 }}>{n}</p>)}
            {nothing && <p className="small" style={{ margin: 0 }}>Nothing in these files matched the report. If this is a Meta export, send it to Claude so the importer can learn it.</p>}

            {months.map((m) => {
              const had = data.months[m];
              const all = Object.keys(res.months[m]!);
              const shown = saving[m] ?? {};
              const keys = Object.keys(shown).filter((k) => ORDER.includes(k)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
              const left = all.filter((k) => kept(m, k));
              if (!keys.length && !left.length) return null;
              return (
                <section key={m} className="imp-month">
                  <h3>{fmtMonth(m)} <span className="small muted">{had ? 'These numbers replace the ones there now. Other numbers stay.' : 'New month'}</span></h3>
                  {keys.length > 0 && <table className="imp-table">
                    <thead><tr><th>Number</th>{had && <th>Now</th>}<th>From the files</th></tr></thead>
                    <tbody>{keys.map((k) => {
                      const now = +(had?.[k] ?? 0) || 0; const next = shown[k]!;
                      return <tr key={k} className={had && now !== next ? 'changed' : ''}><td>{LABEL[k] ?? k}</td>{had && <td>{now ? now.toLocaleString('en-IN') : '—'}</td>}<td>{next.toLocaleString('en-IN')}</td></tr>;
                    })}</tbody>
                  </table>}
                  {left.length > 0 && <p className="small muted" style={{ margin: 0 }}>{left.map((k) => LABEL[k] ?? k).join(', ')} added up from single posts {left.length === 1 ? 'was' : 'were'} left out, because the report already has the account's total.</p>}
                </section>
              );
            })}

            {reach.length > 0 && (
              <section className="imp-month">
                <h3>Reach for the month</h3>
                <p className="small" style={{ margin: 0 }}>Meta's Viewers file has one number per day, and the same people are counted again on each day they come back, so the days can't be added up. Open Insights in Meta Business Suite, pick the whole month, and type the number on the Viewers card here. You can leave it empty and add it later.</p>
                <table className="imp-table">
                  <thead><tr><th>Number</th><th>Now</th><th>Month's reach</th></tr></thead>
                  <tbody>{reach.map((r) => {
                    const k = `${r.month}|${r.field}`; const now = +(data.months[r.month]?.[r.field] ?? 0) || 0; const wrong = addedUp(r);
                    return (
                      <tr key={k} className={wrong || typedNum(k) ? 'changed' : ''}>
                        <td>{LABEL[r.field] ?? r.field}, {fmtMonth(r.month)}{wrong && <div className="small muted">The number there now is the days added up, so it's too high. It's cleared when you save, unless you type the right one.</div>}</td>
                        <td>{now ? now.toLocaleString('en-IN') : '—'}</td>
                        <td><input className="imp-reach" inputMode="numeric" aria-label={`${LABEL[r.field] ?? r.field} for ${fmtMonth(r.month)}`} placeholder={`At least ${r.bestDay.toLocaleString('en-IN')}`}
                          value={typed[k] ?? ''} onChange={(e) => setTyped((t) => ({ ...t, [k]: e.target.value }))} /></td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </section>
            )}

            {res.ads && (
              <section className="imp-month">
                <h3>Meta ads {res.ads.period && <span className="small muted">{res.ads.period}</span>}</h3>
                <p className="small" style={{ margin: 0 }}>
                  {res.ads.campaigns.length} campaign{res.ads.campaigns.length === 1 ? '' : 's'}, ₹{res.ads.total.spend.toLocaleString('en-IN')} spent, {res.ads.total.leads.toLocaleString('en-IN')} leads, {res.ads.total.reach.toLocaleString('en-IN')} reach.
                  {data.ads ? ' This replaces the ads section there now.' : ''}
                </p>
              </section>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
