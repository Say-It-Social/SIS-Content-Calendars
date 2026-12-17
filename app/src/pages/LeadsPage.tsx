import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useAuth, useMember } from '../auth';
import { useMembers } from '../data/useCalendar';
import {
  addLead, blankLead, deleteLead, importLeads, LEAD_FIELDS, LEAD_STATUSES, leadStatusLabel, MODES, nextLeadStatus, parseLeadsCsv,
  updateLead, watchLeads, type CsvLead, type Lead, type LeadFields, type LeadStatus,
} from '../data/leads';
import { fmtDay, textOn } from '../data/people';
import './calendar.css';
import './work.css';

type View = 'table' | 'pipeline';

export default function LeadsPage() {
  const { member } = useMember();
  const allowed = member.role === 'admin' || member.leads;
  if (!allowed) {
    return (
      <div className="card stack">
        <h1>Leads</h1>
        <p style={{ margin: 0 }}>Leads hold people's contact details, so only admins and people given leads access can see them. An admin can give you access under Team and access.</p>
      </div>
    );
  }
  return <Leads />;
}

function Leads() {
  const { member } = useMember();
  const { signInRequired } = useAuth();
  const canEdit = member.role === 'admin' || member.role === 'member';
  const members = useMembers();
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [view, setView] = useState<View>('table');
  const [f, setF] = useState({ status: '', sector: '', poc: '', q: '' });
  const [showFilters, setShowFilters] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'edit' | 'new'>('view');
  const [csv, setCsv] = useState<{ rows: CsvLead[]; unknownColumns: string[]; name: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => watchLeads(setLeads, (e) => setErr(e.message)), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast]);

  const all = leads ?? [];
  const sectors = useMemo(() => [...new Set(all.map((l) => l.sector).filter(Boolean) as string[])].sort(), [all]);
  const pocs = useMemo(() => [...new Set(all.map((l) => l.poc).filter(Boolean) as string[])].sort(), [all]);
  const owners = useMemo(() => [...new Set([...members.map((m) => m.name).filter(Boolean), ...all.map((l) => l.assignee).filter(Boolean) as string[]])].sort(), [members, all]);
  const shown = all.filter((l) => (!f.status || l.status === f.status) && (!f.sector || l.sector === f.sector) && (!f.poc || l.poc === f.poc) &&
    (!f.q || `${l.brand} ${l.sector ?? ''}`.toLowerCase().includes(f.q.toLowerCase())));
  const sel = all.find((l) => l.id === selected) ?? null;

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setErr('');
    try { await fn(); if (done) setToast(done); return true; } catch (e) { setErr(e instanceof Error ? e.message : String(e)); return false; }
  };
  const open = (id: string) => { setSelected(id); setMode('view'); };
  const close = () => { setSelected(null); setMode('view'); };
  const cycle = (l: Lead) => void run(() => updateLead(l.id, { status: nextLeadStatus(l.status) }));

  const pickFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void file.text().then((text) => {
      const parsed = parseLeadsCsv(text);
      if (!parsed.rows.length) { setErr('No leads found in that file. It needs a header row with a "Brand Name" column.'); return; }
      setCsv({ ...parsed, name: file.name });
    });
  };

  if (leads === null) return <p className="muted">{err || 'Loading leads…'}</p>;

  const statusBtn = (l: Lead) => {
    const s = LEAD_STATUSES.find((x) => x.value === l.status) ?? LEAD_STATUSES[0]!;
    return canEdit
      ? <button className="status-btn" style={{ background: s.color, color: textOn(s.color) }} title="Move to the next stage" onClick={(e) => { e.stopPropagation(); cycle(l); }}>{s.label}</button>
      : <span className="pill" style={{ background: s.color, color: textOn(s.color) }}>{s.label}</span>;
  };

  return (
    <>
      <div className="work-head">
        <div><h1>Leads</h1><p className="muted" style={{ margin: '4px 0 0' }}>{signInRequired ? 'Only admins and people given leads access see this page.' : 'Once sign-in is on, only admins and people given leads access will see this page.'}</p></div>
        {canEdit && (
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <button className="btn" onClick={() => fileRef.current?.click()}>Import CSV</button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={pickFile} />
            <button className="btn btn-primary" onClick={() => { setSelected(null); setMode('new'); }}>Add lead</button>
          </div>
        )}
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {toast && <div className="notice" role="status">{toast}</div>}

      {csv && <ImportPreview csv={csv} onCancel={() => setCsv(null)} onImport={async (progress) => {
        const ok = await run(() => importLeads(csv.rows, all.length, progress), `Imported ${csv.rows.length} leads.`);
        if (ok) setCsv(null);
      }} />}

      <div className="stats" aria-label="Leads by stage">
        <button className="stat" aria-pressed={!f.status} onClick={() => setF({ ...f, status: '' })}><b>{all.length}</b><span>All leads</span></button>
        {LEAD_STATUSES.map((s) => (
          <button key={s.value} className="stat" aria-pressed={f.status === s.value} onClick={() => setF({ ...f, status: f.status === s.value ? '' : s.value })}><b>{all.filter((l) => l.status === s.value).length}</b><span>{s.label}</span></button>
        ))}
      </div>

      <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="tabs" role="tablist" aria-label="View">
          <button role="tab" aria-selected={view === 'table'} onClick={() => setView('table')}>Table</button>
          <button role="tab" aria-selected={view === 'pipeline'} onClick={() => setView('pipeline')}>Pipeline</button>
        </div>
        <button className="btn mobile-only mobile-full" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{showFilters ? 'Hide filters' : 'Filter'}</button>
        <div className={`filters${showFilters ? ' open' : ''}`}>
          <select className="input" aria-label="Sector" value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })}><option value="">All sectors</option>{sectors.map((s) => <option key={s}>{s}</option>)}</select>
          <select className="input" aria-label="Contact person" value={f.poc} onChange={(e) => setF({ ...f, poc: e.target.value })}><option value="">Any contact person</option>{pocs.map((s) => <option key={s}>{s}</option>)}</select>
          <input className="input" type="search" placeholder="Search brand or sector" aria-label="Search leads" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        </div>
      </div>

      <div className="cal-body">
        <div className="cal-main">
          {view === 'table' ? (
            <div className="card" style={{ padding: 8 }}>
              <div className="table-wrap">
                <table className="list list-table stack-on-phone">
                  <thead><tr><th>#</th><th>Brand</th><th>Sector</th><th>Stage</th><th>Last follow-up</th><th>How</th><th>Owner</th></tr></thead>
                  <tbody>
                    {shown.map((l) => (
                      <tr key={l.id} className="pick" aria-selected={selected === l.id} onClick={() => open(l.id)}>
                        <td data-label="#" className="muted">{l.sr ?? ''}</td>
                        <td style={{ fontWeight: 600 }}><button className="btn-link" style={{ fontWeight: 600, textAlign: 'left' }} onClick={(e) => { e.stopPropagation(); open(l.id); }}>{l.brand}</button></td>
                        <td data-label="Sector">{l.sector || '—'}</td>
                        <td data-label="Stage">{statusBtn(l)}</td>
                        <td data-label="Last follow-up">{/^\d{4}-\d{2}-\d{2}/.test(l.last_followup ?? '') ? fmtDay(l.last_followup) : l.last_followup || '—'}</td>
                        <td data-label="How">{l.mode || '—'}</td>
                        <td data-label="Owner" onClick={(e) => e.stopPropagation()}>
                          {canEdit ? (
                            <select className="input" style={{ height: 36, minWidth: 130 }} aria-label={`Owner of ${l.brand}`} value={l.assignee ?? ''} onChange={(e) => void run(() => updateLead(l.id, { assignee: e.target.value }))}>
                              <option value="">No one</option>{owners.map((o) => <option key={o}>{o}</option>)}
                            </select>
                          ) : l.assignee || '—'}
                        </td>
                      </tr>
                    ))}
                    {!shown.length && <tr><td colSpan={7} className="muted">No leads match.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="board six">
              {LEAD_STATUSES.map((s) => {
                const col = shown.filter((l) => l.status === s.value);
                return (
                  <section key={s.value} className="board-col" aria-label={s.label}
                    onDragOver={(e) => { if (!canEdit) return; e.preventDefault(); e.currentTarget.classList.add('drop'); }}
                    onDragLeave={(e) => e.currentTarget.classList.remove('drop')}
                    onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove('drop'); const id = e.dataTransfer.getData('text/plain'); const l = all.find((x) => x.id === id); if (l && l.status !== s.value) void run(() => updateLead(id, { status: s.value })); }}>
                    <h3><span className="row" style={{ gap: 6 }}><i className="dot" style={{ background: s.color, outline: '1px solid var(--dot-ring)' }} />{s.label}</span><span className="muted">{col.length}</span></h3>
                    {col.map((l) => (
                      <button key={l.id} className="board-card task-card" aria-pressed={selected === l.id} draggable={canEdit} onDragStart={(e) => e.dataTransfer.setData('text/plain', l.id)} onClick={() => open(l.id)}>
                        <span className="t">{l.brand}</span>
                        <span className="small muted">{[l.sector, l.poc].filter(Boolean).join(' · ') || 'No details yet'}</span>
                        {l.assignee && <span className="small">Owner: {l.assignee}</span>}
                      </button>
                    ))}
                    {!col.length && <div className="empty-col">None</div>}
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {(sel || mode === 'new') && <div className="sheet-backdrop mobile-only" onClick={close} aria-hidden="true" />}
        <aside className={`cal-side${sel || mode === 'new' ? ' has-post' : ''}`} aria-label="Selected lead">
          {mode === 'new' ? (
            <LeadForm title="Add lead" initial={blankLead()} onCancel={close} onSave={async (fields) => { if (await run(() => addLead(fields, all.length), `Added ${fields.brand.trim()}.`)) close(); }} />
          ) : sel ? (
            mode === 'edit' ? (
              <LeadForm title="Edit lead" initial={{ ...blankLead(), ...Object.fromEntries(Object.entries(sel).filter(([k]) => k in blankLead())) } as LeadFields} onCancel={() => setMode('view')}
                onSave={async (fields) => { if (await run(() => updateLead(sel.id, fields), 'Saved.')) setMode('view'); }} />
            ) : (
              <LeadView lead={sel} canEdit={canEdit} onClose={close} onEdit={() => setMode('edit')} onCycle={() => cycle(sel)}
                onDelete={async () => { if (await run(() => deleteLead(sel.id), `Deleted ${sel.brand}.`)) close(); }} />
            )
          ) : <div className="panel muted desktop-only">Pick a lead to see its contact details and notes.</div>}
        </aside>
      </div>
    </>
  );
}

function LeadView({ lead, canEdit, onClose, onEdit, onCycle, onDelete }: { lead: Lead; canEdit: boolean; onClose: () => void; onEdit: () => void; onCycle: () => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);
  useEffect(() => setConfirm(false), [lead.id]);
  const link = (v?: string) => (v && /^https?:\/\//i.test(v) ? <a href={v} target="_blank" rel="noreferrer noopener" style={{ overflowWrap: 'anywhere' }}>{v}</a> : v);
  return (
    <div className="panel">
      <div className="row between" style={{ alignItems: 'flex-start' }}><h2>{lead.brand}</h2><button className="btn-link small" onClick={onClose}>Close</button></div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span className="pill">{leadStatusLabel(lead.status)}</span>
        {canEdit && <button className="btn-link small" onClick={onCycle}>Move to {leadStatusLabel(nextLeadStatus(lead.status))}</button>}
      </div>
      <dl className="form-grid" style={{ margin: 0 }}>
        {LEAD_FIELDS.filter((x) => x.key !== 'brand' && lead[x.key]).map((x) => (
          <div key={x.key} style={x.long ? { gridColumn: '1 / -1' } : undefined}>
            <dt className="sec-label">{x.label}</dt>
            <dd style={{ margin: 0 }} className={x.long ? 'prose' : ''}>{x.key === 'website' || x.key === 'social' ? link(lead[x.key] as string) : x.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(String(lead[x.key])) ? fmtDay(String(lead[x.key])) : String(lead[x.key])}</dd>
          </div>
        ))}
        {lead.mode && <div><dt className="sec-label">How you reached them</dt><dd style={{ margin: 0 }}>{lead.mode}</dd></div>}
        {lead.assignee && <div><dt className="sec-label">Owner</dt><dd style={{ margin: 0 }}>{lead.assignee}</dd></div>}
      </dl>
      {canEdit && (
        <div className="row between" style={{ flexWrap: 'wrap' }}>
          <button className="btn" onClick={onEdit}>Edit lead</button>
          {confirm ? (
            <span className="row" style={{ gap: 8 }}><span className="small">Delete {lead.brand}?</span><button className="btn btn-danger" onClick={onDelete}>Delete</button><button className="btn-link small" onClick={() => setConfirm(false)}>Keep</button></span>
          ) : <button className="btn-link small" onClick={() => setConfirm(true)}>Delete lead</button>}
        </div>
      )}
    </div>
  );
}

function LeadForm({ title, initial, onSave, onCancel }: { title: string; initial: LeadFields; onSave: (f: LeadFields) => Promise<void>; onCancel: () => void }) {
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [brandErr, setBrandErr] = useState(false);
  const modes = f.mode && !MODES.includes(f.mode) ? [...MODES, f.mode] : MODES;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.brand.trim()) { setBrandErr(true); return; }
    setBusy(true); await onSave(f); setBusy(false);
  };
  return (
    <form className="panel" onSubmit={(e) => void submit(e)}>
      <div className="row between"><h2>{title}</h2><button type="button" className="btn-link small" onClick={onCancel}>Cancel</button></div>
      <div className="form-grid">
        {LEAD_FIELDS.filter((x) => !x.long).map((x) => (
          <label key={x.key} className="field"><span>{x.label}</span>
            <input className="input" type={x.type === 'date' && /^\d{4}-\d{2}-\d{2}$|^$/.test(f.last_followup) ? 'date' : x.type === 'email' ? 'email' : 'text'} value={f[x.key] as string}
              aria-invalid={x.key === 'brand' && brandErr} onChange={(e) => { setF({ ...f, [x.key]: e.target.value }); if (x.key === 'brand') setBrandErr(false); }} />
            {x.key === 'brand' && brandErr && <span className="small" style={{ color: 'var(--warn-text)' }}>Add the brand first.</span>}
          </label>
        ))}
        <label className="field"><span>Stage</span><select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as LeadStatus })}>{LEAD_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
        <label className="field"><span>How you reached them</span><select className="input" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="">Not yet</option>{modes.map((m) => <option key={m}>{m}</option>)}</select></label>
      </div>
      {LEAD_FIELDS.filter((x) => x.long).map((x) => (
        <label key={x.key} className="field"><span>{x.label}</span><textarea className="input" value={f[x.key] as string} onChange={(e) => setF({ ...f, [x.key]: e.target.value })} /></label>
      ))}
      <div className="row"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save lead'}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function ImportPreview({ csv, onImport, onCancel }: { csv: { rows: CsvLead[]; unknownColumns: string[]; name: string }; onImport: (progress: (n: number) => void) => Promise<void>; onCancel: () => void }) {
  const [done, setDone] = useState<number | null>(null);
  return (
    <section className="card stack">
      <div className="row between"><h2 style={{ fontSize: 18 }}>Import {csv.rows.length} leads from {csv.name}</h2></div>
      <p className="small muted" style={{ margin: 0 }}>Columns it reads: Sr. No, Brand Name, Sector, Social Media, Website, Website Reach, IG Reach, Remarks, Status, Last Follow Up Date, Mode, Comments, Mail ID, Contact no, POC.{csv.unknownColumns.length ? ` It skips: ${csv.unknownColumns.join(', ')}.` : ''}</p>
      <div className="table-wrap">
        <table className="list">
          <thead><tr><th>#</th><th>Brand</th><th>Sector</th><th>Stage</th><th>IG reach</th><th>Contact person</th></tr></thead>
          <tbody>
            {csv.rows.slice(0, 5).map((r, i) => <tr key={i}><td>{r.sr ?? '—'}</td><td>{r.brand}</td><td>{r.sector || '—'}</td><td>{leadStatusLabel(r.status)}</td><td>{r.ig_reach || '—'}</td><td>{r.poc || '—'}</td></tr>)}
            {csv.rows.length > 5 && <tr><td colSpan={6} className="muted">and {csv.rows.length - 5} more</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="small" style={{ margin: 0 }}>These are added as new leads, next to the ones already here. Nothing is replaced.</p>
      <div className="row">
        <button className="btn btn-primary" disabled={done !== null} onClick={() => { setDone(0); void onImport(setDone); }}>{done === null ? `Import ${csv.rows.length} leads` : `Importing ${done} of ${csv.rows.length}…`}</button>
        <button className="btn" disabled={done !== null} onClick={onCancel}>Cancel</button>
      </div>
    </section>
  );
}
