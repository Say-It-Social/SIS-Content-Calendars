import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMember } from '../auth';
import { useClients } from '../data/useCalendar';
import { createClientLink } from '../data/calendars';
import {
  deleteMonth, FIELD_GROUPS, fmtMonth, loadReport, readSharedReport, saveMonth, shareReport, unshareReport,
  TYPED_NAME, type ReportData, type SharedReport, type Platform, type TypedPlatform,
} from '../data/reports';
import ReportView from '../components/ReportView';
import Modal from '../components/Modal';
import Icon from '../components/Icon';
import MetaImport from '../components/MetaImport';
import TypeNumbers from '../components/TypeNumbers';

const thisMonth = () => new Date().toISOString().slice(0, 7);
const same = (a: ReportData, b: ReportData) => JSON.stringify([a.months, a.ads, a.reels ?? {}]) === JSON.stringify([b.months, b.ads, b.reels ?? {}]);
const sortKeys = (r: ReportData): ReportData => ({ ads: r.ads, reels: Object.fromEntries(Object.keys(r.reels ?? {}).sort().map((k) => [k, r.reels![k]!])), months: Object.fromEntries(Object.keys(r.months).sort().map((k) => [k, Object.fromEntries(Object.entries(r.months[k]!).sort())])) });

export default function ReportsPage() {
  const { slug = '' } = useParams();
  const nav = useNavigate();
  const { member, me } = useMember();
  const { clients } = useClients();
  const client = clients?.find((c) => c.id === slug) ?? null;
  const [data, setData] = useState<ReportData | null>(null);
  const [shared, setShared] = useState<SharedReport | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tick, setTick] = useState(0);
  const [importing, setImporting] = useState(false);
  const [typing, setTyping] = useState<TypedPlatform | false>(false);
  const [plat, setPlat] = useState<Platform>('all');
  const [note, setNote] = useState<{ cid: string; msg: string } | null>(null);
  const canEdit = member.role === 'admin' || member.role === 'member';
  const isAdmin = member.role === 'admin';

  useEffect(() => {
    if (!slug) return;
    setData(null); setErr('');
    loadReport(slug).then(setData, (e: Error) => setErr(e.message));
  }, [slug, tick]);
  const linkId = client?.linkId ?? null;
  useEffect(() => {
    setShared(undefined);
    if (linkId) readSharedReport(linkId).then(setShared, () => setShared(null)); else setShared(null);
  }, [linkId, tick]);

  const active = useMemo(() => (clients ?? []).filter((c) => !c.archived || c.id === slug), [clients, slug]);
  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label); setErr('');
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(''); }
  };
  const openEdit = (month: string) => {
    const d = data?.months[month] ?? {};
    const v: Record<string, string> = { month };
    FIELD_GROUPS.forEach((g) => g.fields.forEach(([k]) => { const n = +(d[k] ?? 0); v[k] = n ? String(n) : ''; }));
    v.notes = String(d.notes ?? ''); v.fmt_best = String(d.fmt_best ?? '');
    setConfirmDel(false); setErr(''); setEdit(v);
  };

  const reportUrl = linkId ? `${location.origin}/app/c/${linkId}/report` : '';
  const upToDate = !!(data && shared && same(sortKeys(data), sortKeys(shared)));

  return (
    <>
      <div className="work-head">
        <div>
          <h1>Reports</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>Monthly numbers for each client, and a link to share them for review.</p>
        </div>
        <label className="field" style={{ minWidth: 240 }}>
          <span>Client</span>
          <select className="input" value={slug} onChange={(e) => nav(e.target.value ? `/reports/${e.target.value}` : '/reports')}>
            <option value="">Pick a client</option>
            {active.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      </div>
      {err && !edit && <div className="error" role="alert">{err}</div>}
      {note && note.cid === slug && <div className="notice row between" role="status"><span>{note.msg}</span><button className="btn-link small" onClick={() => setNote(null)}>Hide</button></div>}

      {!slug && <div className="card stack"><p style={{ margin: 0 }}>Pick a client to see their report.</p>{canEdit && clients && <div><button className="btn btn-primary" onClick={() => setTyping('ig')}>Type numbers</button></div>}</div>}

      {slug && client && (
        <section className="card stack">
          <div className="row between"><h2 style={{ fontSize: 18 }}>Share for review</h2><span className="small muted">View only. No sign-in needed.</span></div>
          {!linkId ? (
            isAdmin ? <><p className="small" style={{ margin: 0 }}>{client.name} needs a client link first. It's the same private link their calendars go on.</p><div><button className="btn" disabled={!!busy} onClick={() => void run('link', async () => { await createClientLink(me, client); })}>Create client link</button></div></>
              : <p className="small muted" style={{ margin: 0 }}>An admin can create a client link.</p>
          ) : shared === undefined || data === null ? <p className="small muted" style={{ margin: 0 }}>Checking…</p> : shared ? (
            <>
              <div className="row link-row">
                <input className="input" readOnly value={reportUrl} aria-label="Report link" style={{ flex: '1 1 240px', minWidth: 0 }} onFocus={(e) => e.target.select()} />
                <button className="btn" onClick={() => { void navigator.clipboard.writeText(reportUrl).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>{copied ? 'Copied' : 'Copy'}</button>
                <a className="btn" href={reportUrl} target="_blank" rel="noreferrer"><Icon name="external" size={16} /> Open</a>
              </div>
              <p className="small" style={{ margin: 0 }}>
                {upToDate ? `${client.name} sees the same numbers as you.` : 'You have changed numbers since you shared. The client still sees the older copy until you update it.'}
                {shared.sharedAt ? ` Shared ${shared.sharedAt.toDate().toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.` : ''}
              </p>
              {canEdit && <div className="row">
                {!upToDate && <button className="btn btn-primary" disabled={!!busy} onClick={() => void run('share', async () => { await shareReport(me, linkId, client.name, data); setTick((t) => t + 1); })}>{busy === 'share' ? 'Updating…' : 'Update the shared report'}</button>}
                <button className="btn-link small" disabled={!!busy} onClick={() => void run('unshare', async () => { await unshareReport(me, linkId, client.name); setTick((t) => t + 1); })}>Stop sharing</button>
              </div>}
            </>
          ) : (
            <>
              <p className="small" style={{ margin: 0 }}>Put a copy of this report on {client.name}'s private link. They can look but not change anything. When you add new numbers, update the copy here.</p>
              {canEdit && <div><button className="btn btn-primary" disabled={!!busy || !Object.keys(data.months).length} onClick={() => void run('share', async () => { await shareReport(me, linkId, client.name, data); setTick((t) => t + 1); })}>{busy === 'share' ? 'Sharing…' : 'Share report with client'}</button></div>}
            </>
          )}
        </section>
      )}

      {slug && clients && !client && <div className="card stack"><h2>This client isn't here</h2><p style={{ margin: 0 }}><Link to="/reports">Back to Reports</Link></p></div>}

      {slug && client && (data === null ? <p className="muted">Loading…</p> : (
        <>
          {Object.keys(data.months).length === 0 && (
            <div className="card stack"><p style={{ margin: 0 }}>No numbers for {client.name} yet.</p>{canEdit && <div className="row"><button className="btn btn-primary" onClick={() => setTyping('ig')}>Type numbers</button><button className="btn" onClick={() => setImporting(true)}>Import from Meta</button><button className="btn" onClick={() => openEdit(thisMonth())}>Add a month by hand</button></div>}</div>
          )}
          {Object.keys(data.months).length > 0 && (
            <ReportView data={data} clientName={client.name} platform={plat} onPlatform={setPlat} actions={(cur, plat) => canEdit && (
              <div className="row no-print" style={{ gap: 8 }}>
                <button className="btn btn-primary" onClick={() => setTyping(plat === 'yt' ? 'yt' : 'ig')}>Type numbers</button>
                <button className="btn" onClick={() => setImporting(true)}>Import from Meta</button>
                <button className="btn" onClick={() => openEdit(cur)}>Edit {fmtMonth(cur)}</button>
                <button className="btn" onClick={() => openEdit(thisMonth())}>Add a month</button>
              </div>
            )} />
          )}
        </>
      ))}

      {slug && client && data && canEdit && (
        <p className="small muted no-print" style={{ margin: '4px 0 0' }}>LinkedIn and competitor files still import on the <a href={`/reports.html?client=${encodeURIComponent(slug)}`}>old Reports page</a>.</p>
      )}

      {importing && client && data && (
        <MetaImport me={me} cid={slug} clientName={client.name} data={data} onClose={() => setImporting(false)} onSaved={() => { setImporting(false); setTick((t) => t + 1); }} />
      )}

      {typing && clients && (
        <TypeNumbers me={me} clients={active} cid={client ? slug : ''} report={client ? data : null} platform={typing} onClose={() => setTyping(false)}
          onSaved={(cid, month, p, count) => {
            setTyping(false);
            setPlat(p === 'yt' ? 'yt' : 'all');
            const name = clients.find((c) => c.id === cid)?.name ?? '';
            const msg = `Saved ${count} ${TYPED_NAME[p]} number${count === 1 ? '' : 's'} for ${name}, ${fmtMonth(month)}.`;
            setNote({ cid, msg });
            if (cid !== slug) nav(`/reports/${cid}`); else setTick((t) => t + 1);
          }} />
      )}

      {edit && client && (
        <Modal title={`${client.name} numbers`} wide onClose={() => setEdit(null)}>
          {err && <div className="error" role="alert">{err}</div>}
          <form className="stack" onSubmit={(e) => { e.preventDefault(); void run('save', async () => { await saveMonth(me, slug, edit.month!, edit); setEdit(null); setTick((t) => t + 1); }); }}>
            <label className="field" style={{ maxWidth: 220 }}><span>Month</span><input className="input" type="month" required value={edit.month} onChange={(e) => openEdit(e.target.value)} /></label>
            {data?.months[edit.month!] ? <p className="small muted" style={{ margin: 0 }}>{fmtMonth(edit.month!)} already has numbers. Saving replaces them with what's below.</p> : null}
            {FIELD_GROUPS.map((g) => (
              <fieldset key={g.title} style={{ border: 0, padding: 0, margin: 0 }} className="stack">
                <legend style={{ fontWeight: 700, fontFamily: 'var(--font-head)', marginBottom: 6 }}>{g.title}</legend>
                <div className="num-grid">
                  {g.fields.map(([k, label]) => <label key={k} className="field"><span>{label}</span><input className="input" inputMode="decimal" value={edit[k] ?? ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value.replace(/[^0-9.]/g, '') })} /></label>)}
                </div>
              </fieldset>
            ))}
            <label className="field"><span>Best format this month</span><input className="input" value={edit.fmt_best ?? ''} onChange={(e) => setEdit({ ...edit, fmt_best: e.target.value })} placeholder="Reels" /></label>
            <label className="field"><span>Notes for the client</span><textarea className="input" rows={3} style={{ height: 'auto', padding: 10 }} value={edit.notes ?? ''} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></label>
            <div className="row"><button className="btn btn-primary" disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save numbers'}</button><button type="button" className="btn" onClick={() => setEdit(null)}>Cancel</button></div>
          </form>
          {data?.months[edit.month!] && (
            <div className="danger-zone">
              {confirmDel ? (
                <div className="row"><span className="small">This removes every number for {fmtMonth(edit.month!)}.</span>
                  <button className="btn btn-danger" disabled={!!busy} onClick={() => void run('del', async () => { await deleteMonth(me, slug, edit.month!); setEdit(null); setTick((t) => t + 1); })}>Remove {fmtMonth(edit.month!)}</button>
                  <button className="btn-link small" onClick={() => setConfirmDel(false)}>Cancel</button></div>
              ) : <button className="btn-link small" style={{ color: 'var(--danger)' }} onClick={() => setConfirmDel(true)}>Remove this month</button>}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
