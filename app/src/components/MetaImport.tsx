import { useState } from 'react';
import Modal from './Modal';
import { readSheets } from '../data/sheets';
import { readMeta, type ImportResult, type Source } from '../data/metaImport';
import { FIELD_GROUPS, fmtMonth, saveImported, type ReportData } from '../data/reports';

const LABEL: Record<string, string> = Object.fromEntries(FIELD_GROUPS.flatMap((g) => g.fields.map(([k, l]) => [k, `${g.title} ${l.toLowerCase()}`])));
const ORDER = FIELD_GROUPS.flatMap((g) => g.fields.map(([k]) => k));
const KIND: Record<string, string> = { metric: 'Read', table: 'Read', posts: 'Read', ads: 'Read', skipped: 'Left out' };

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

  const read = async (list: File[], source = src) => {
    setErr(''); setRes(null); setFiles(list);
    if (!list.length) return;
    try {
      const sheets = await Promise.all(list.map(async (f) => ({ name: f.name, sheets: await readSheets(f) })));
      setRes(readMeta(sheets, source));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const months = res ? Object.keys(res.months).sort() : [];
  const save = async () => {
    if (!res) return;
    setBusy(true); setErr('');
    try { await saveImported(me, cid, res.months, res.ads); onSaved(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  const nothing = res && !months.length && !res.ads;

  return (
    <Modal title={`Import Meta numbers for ${clientName}`} wide onClose={onClose}
      footer={<div className="row">
        <button className="btn btn-primary" disabled={!res || !!nothing || busy} onClick={() => void save()}>
          {busy ? 'Saving…' : res && !nothing ? `Save ${[months.length ? `${months.length} month${months.length === 1 ? '' : 's'}` : '', res.ads ? 'ads' : ''].filter(Boolean).join(' and ')}` : 'Save'}
        </button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>}>
      <div className="stack">
        <p className="small" style={{ margin: 0 }}>Download the raw data from Meta Business Suite or Ads Manager and add the files here, Excel or CSV. You can add several at once. You'll see what was found before anything is saved.</p>
        <fieldset className="row imp-src" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="small" style={{ fontWeight: 700, marginBottom: 6 }}>If a file doesn't say, it's from</legend>
          {(['ig', 'fb'] as Source[]).map((s) => (
            <label key={s} className="row small" style={{ gap: 6 }}>
              <input type="radio" name="imp-src" checked={src === s} onChange={() => { setSrc(s); void read(files, s); }} />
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
                <li key={i} className={f.kind === 'skipped' ? 'skip' : ''}><span className="imp-tag">{KIND[f.kind]}</span><span><strong>{f.file}</strong> · {f.summary}</span></li>
              ))}
            </ul>
            {res.notes.map((n) => <p key={n} className="small muted" style={{ margin: 0 }}>{n}</p>)}
            {nothing && <p className="small" style={{ margin: 0 }}>Nothing in these files matched the report. If this is a Meta export, send it to Claude so the importer can learn it.</p>}

            {months.map((m) => {
              const had = data.months[m];
              const keys = Object.keys(res.months[m]!).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
              return (
                <section key={m} className="imp-month">
                  <h3>{fmtMonth(m)} <span className="small muted">{had ? 'These numbers replace the ones there now. Other numbers stay.' : 'New month'}</span></h3>
                  <table className="imp-table">
                    <thead><tr><th>Number</th>{had && <th>Now</th>}<th>From the files</th></tr></thead>
                    <tbody>{keys.map((k) => {
                      const now = +(had?.[k] ?? 0) || 0; const next = res.months[m]![k]!;
                      return <tr key={k} className={had && now !== next ? 'changed' : ''}><td>{LABEL[k] ?? k}</td>{had && <td>{now ? now.toLocaleString('en-IN') : '—'}</td>}<td>{next.toLocaleString('en-IN')}</td></tr>;
                    })}</tbody>
                  </table>
                </section>
              );
            })}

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
