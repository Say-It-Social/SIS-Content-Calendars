import { useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import { useAuth, useMember } from '../auth';
import { useMembers } from '../data/useCalendar';
import {
  addLead, addUpdate, applyImport, blankLead, closeNoReply, CONTACT_WAYS, contactsOf, DEFAULT_TEMPLATES, deleteLead, isWebLink, cleanLink, withDeck, dueInfo, fillFollowup, FOLLOW_MSGS, followMsgLabel, isFollowupDue, lastContact, nextMsgOf, OUTCOMES, outcomeText, outcomeTone, removeContact, sameBusiness, saveTemplates, setOutcome, snoozeFollowup, stepOf, updateFromRow, LEAD_FIELDS, fillName, LEAD_PRIORITIES, LEAD_SECTORS, leadPriorityLabel, leadEmails, leadPhones, localToday, mailLink, placeholders, recordReach, undoReach, waLink, watchTemplates, LEAD_STATUSES, leadStatusLabel, MODES, nextLeadStatus, readLeadsFile,
  updateLead, watchLeads, type CsvLead, type FollowMsg, type FollowTemplates, type Lead, type LeadFields, type LeadStatus, type Outcome, type ParsedLeads, type ReachEntry, type ReachUndo,
} from '../data/leads';
import { fmtDay, textOn } from '../data/people';
import './calendar.css';
import './work.css';

type View = 'table' | 'pipeline';
const day = (v?: string) => (/^\d{4}-\d{2}-\d{2}/.test(v ?? '') ? fmtDay(v!.slice(0, 10)) : v || '—');

// The details panel on the right: its width (drag its left edge) and the view are kept on this browser.
const VIEW_KEY = 'sis-hub-leads-view';
const WIDTH_KEY = 'sis-hub-leads-panel';
const MIN_W = 320, MAX_W = 720, DEFAULT_W = 420;
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const clampW = (w: number) => Math.round(Math.max(MIN_W, Math.min(MAX_W, w, typeof window === 'undefined' ? MAX_W : window.innerWidth * 0.55)));
const FILE_TYPES = '.csv,.xlsx,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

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
  const [view, setViewState] = useState<View>(() => (store.get(VIEW_KEY) === 'pipeline' ? 'pipeline' : 'table'));
  const setView = (v: View) => { setViewState(v); store.set(VIEW_KEY, v); };
  const [width, setWidth] = useState(() => clampW(Number(store.get(WIDTH_KEY)) || DEFAULT_W));
  const [folded, setFolded] = useState(false);
  const [params, setParams] = useSearchParams();
  const [f, setF] = useState({ status: '', sector: '', area: '', priority: '', q: '', due: params.get('due') === '1' });
  const [templates, setTemplates] = useState<FollowTemplates>(DEFAULT_TEMPLATES);
  const [editTemplates, setEditTemplates] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'edit' | 'new'>('view');
  const [csv, setCsv] = useState<(ParsedLeads & { name: string }) | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => watchLeads(setLeads, (e) => setErr(e.message)), []);
  useEffect(() => watchTemplates(setTemplates), []);
  // ?lead=… (from the Today page) opens that lead once the list has loaded.
  const wanted = params.get('lead');
  useEffect(() => {
    if (!wanted || !leads) return;
    if (leads.some((l) => l.id === wanted)) { setSelected(wanted); setMode('view'); setFolded(false); }
    const next = new URLSearchParams(params); next.delete('lead'); next.delete('due'); setParams(next, { replace: true });
  }, [wanted, leads]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast]);

  const all = leads ?? [];
  const sectors = useMemo(() => { const have = new Set(all.map((l) => l.sector).filter(Boolean) as string[]); return [...LEAD_SECTORS.filter((s) => have.has(s)), ...[...have].filter((s) => !(LEAD_SECTORS as readonly string[]).includes(s)).sort()]; }, [all]);
  const areas = useMemo(() => [...new Set(all.map((l) => l.area).filter(Boolean) as string[])].sort(), [all]);
  const priorities = useMemo(() => LEAD_PRIORITIES.filter((p) => all.some((l) => l.priority === p.value)), [all]);
  const owners = useMemo(() => [...new Set([...members.map((m) => m.name).filter(Boolean), ...all.map((l) => l.assignee).filter(Boolean) as string[]])].sort(), [members, all]);
  const today = localToday();
  const dueList = all.filter((l) => isFollowupDue(l, today));
  const lateCount = dueList.filter((l) => dueInfo(l, today).late).length;
  const shown = all.filter((l) => (!f.due || isFollowupDue(l, today)) && (!f.status || l.status === f.status) && (!f.sector || l.sector === f.sector) && (!f.area || l.area === f.area) && (!f.priority || l.priority === f.priority) &&
    (!f.q || [l.brand, l.sector, l.area, l.poc].filter(Boolean).join(' ').toLowerCase().includes(f.q.toLowerCase())));
  // Showing only the leads due: the latest date first, so the longest wait is at the top.
  if (f.due) shown.sort((a, b) => (a.next_followup ?? '').localeCompare(b.next_followup ?? '') || (a.sr || 999) - (b.sr || 999));
  const sel = all.find((l) => l.id === selected) ?? null;

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setErr('');
    try { await fn(); if (done) setToast(done); return true; } catch (e) { setErr(e instanceof Error ? e.message : String(e)); return false; }
  };
  const open = (id: string) => { setSelected(id); setMode('view'); setFolded(false); };
  const close = () => { setSelected(null); setMode('view'); setFolded(false); };
  const startNew = () => { setSelected(null); setMode('new'); setFolded(false); };
  const drawerOpen = !!sel || mode === 'new';
  const cycle = (l: Lead) => void run(() => updateLead(l.id, { status: nextLeadStatus(l.status) }));

  const pickFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr('');
    readLeadsFile(file).then((parsed) => {
      if (!parsed.rows.length) { setErr(`No leads found in ${file.name}. It needs a header row with a "Brand Name" column.`); return; }
      setCsv({ ...parsed, name: file.name });
    }).catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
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
            <button className="btn" onClick={() => setEditTemplates(true)} title="The messages the WhatsApp and Email buttons use for follow-ups">Follow-up messages</button>
            <button className="btn" onClick={() => fileRef.current?.click()} title="A CSV or Excel (.xlsx) file with a Brand Name column">Import CSV or Excel</button>
            <input ref={fileRef} type="file" accept={FILE_TYPES} hidden onChange={pickFile} />
            <button className="btn btn-primary" onClick={startNew}>Add lead</button>
          </div>
        )}
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {toast && <div className="notice" role="status">{toast}</div>}
      {editTemplates && <TemplatesModal value={templates} onClose={() => setEditTemplates(false)} onSave={async (t) => { if (await run(() => saveTemplates(t, member.name || member.email || 'Someone'), 'Follow-up messages saved.')) setEditTemplates(false); }} />}

      <div className={`followup-bar${dueList.length ? (lateCount ? ' late' : ' due') : ''}`} role="status">
        <span className="followup-bar-text">
          <b>{dueList.length ? `${dueList.length} ${dueList.length === 1 ? 'lead is' : 'leads are'} due a follow-up` : 'No follow-ups due today'}</b>
          <span className="small">{dueList.length ? (lateCount ? `${lateCount} of them ${lateCount === 1 ? 'was' : 'were'} due before today.` : 'All of them are due today.') : 'Pressing WhatsApp or Email sets the next follow-up date by itself.'}</span>
        </span>
        {(dueList.length > 0 || f.due) && <button className="btn" aria-pressed={f.due} onClick={() => setF({ ...f, due: !f.due })}>{f.due ? 'Show all leads' : 'Show only these'}</button>}
      </div>

      {csv && <ImportPreview csv={csv} existing={all} onCancel={() => setCsv(null)} onImport={async (add, update, progress) => {
        const done = [add.length && `added ${add.length} new ${add.length === 1 ? 'lead' : 'leads'}`, update.length && `updated ${update.length}`].filter(Boolean).join(' and ');
        const ok = await run(() => applyImport(add, update, all.length, progress), done ? `Import done: ${done}.` : 'Nothing to import.');
        if (ok) setCsv(null);
      }} />}

      <div className="stats lead-stats" aria-label="Leads by stage">
        <button className="stat" aria-pressed={!f.status} onClick={() => setF({ ...f, status: '' })}><b>{all.length}</b><span>All leads</span></button>
        {LEAD_STATUSES.map((s) => (
          <button key={s.value} className="stat" aria-pressed={f.status === s.value} onClick={() => setF({ ...f, status: f.status === s.value ? '' : s.value })}>
            <b>{all.filter((l) => l.status === s.value).length}</b>
            <span className="row" style={{ gap: 6 }}><i className="dot" style={{ background: s.color, outline: '1px solid var(--dot-ring)' }} />{s.label}</span>
          </button>
        ))}
      </div>

      <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="tabs" role="tablist" aria-label="View">
          <button role="tab" aria-selected={view === 'table'} onClick={() => setView('table')}>Table</button>
          <button role="tab" aria-selected={view === 'pipeline'} onClick={() => setView('pipeline')}>Pipeline</button>
        </div>
        <button className="btn mobile-only mobile-full" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{showFilters ? 'Hide filters' : 'Filter'}</button>
        <div className={`filters lead-filters${showFilters ? ' open' : ''}`}>
          <select className="input" aria-label="Sector" value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })}><option value="">All sectors</option>{sectors.map((s) => <option key={s}>{s}</option>)}</select>
          {areas.length > 0 && <select className="input" aria-label="Area" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}><option value="">All areas</option>{areas.map((s) => <option key={s}>{s}</option>)}</select>}
          {priorities.length > 0 && <select className="input" aria-label="Priority" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option value="">Any priority</option>{priorities.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select>}
          <input className="input" type="search" placeholder="Search name, area or contact" aria-label="Search leads" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        </div>
      </div>

      <div className={`lead-body${drawerOpen ? ' has-lead' : ''}${drawerOpen && folded ? ' folded' : ''}`} style={{ '--lead-panel': `${width}px` } as CSSProperties}>
        <div className="lead-main">
          {!all.length ? (
            <section className="card lead-empty">
              <h2>No leads yet</h2>
              <p className="muted" style={{ margin: 0 }}>Import a CSV or Excel file, or add leads one at a time. The file needs a column with the business or brand name. Both your lead sheet and the prospect tracker layouts work, and columns the page has no box for are kept as research notes on each lead.</p>
              {canEdit && (
                <div className="row" style={{ flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                  <button className="btn btn-primary" onClick={() => fileRef.current?.click()}><Icon name="upload" size={18} /> Import CSV or Excel</button>
                  <button className="btn" onClick={startNew}><Icon name="plus" size={18} /> Add a lead</button>
                </div>
              )}
            </section>
          ) : view === 'table' ? (
            <div className="card" style={{ padding: 8 }}>
              <div className="table-wrap">
                <table className="list list-table stack-on-phone">
                  <thead><tr><th>#</th><th>Business</th><th>Sector</th><th>Priority</th><th>Stage</th><th>Last contact</th><th>Next follow-up</th><th>Owner</th></tr></thead>
                  <tbody>
                    {shown.map((l) => (
                      <tr key={l.id} className="pick" aria-selected={selected === l.id} onClick={() => open(l.id)}>
                        <td data-label="#" className="muted">{l.sr ?? ''}</td>
                        <td style={{ fontWeight: 600 }}><button className="btn-link" style={{ fontWeight: 600, textAlign: 'left' }} onClick={(e) => { e.stopPropagation(); open(l.id); }}>{l.brand}</button>{l.area && <div className="small muted" style={{ fontWeight: 400 }}>{l.area}</div>}</td>
                        <td data-label="Sector">{l.sector || '—'}</td>
                        <td data-label="Priority">{l.priority ? <Prio p={l.priority} /> : '—'}</td>
                        <td data-label="Stage">{statusBtn(l)}</td>
                        <td data-label="Last contact"><LastContact l={l} /></td>
                        <td data-label="Next follow-up"><NextChip l={l} today={today} /></td>
                        <td data-label="Owner" onClick={(e) => e.stopPropagation()}>
                          {canEdit ? (
                            <select className="input" style={{ height: 36, minWidth: 130 }} aria-label={`Owner of ${l.brand}`} value={l.assignee ?? ''} onChange={(e) => void run(() => updateLead(l.id, { assignee: e.target.value }))}>
                              <option value="">No one</option>{owners.map((o) => <option key={o}>{o}</option>)}
                            </select>
                          ) : l.assignee || '—'}
                        </td>
                      </tr>
                    ))}
                    {!shown.length && <tr><td colSpan={8} className="muted">{f.due ? 'No leads are due a follow-up.' : 'No leads match.'}</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="board six lead-board">
              {LEAD_STATUSES.map((s) => {
                const col = shown.filter((l) => l.status === s.value);
                return (
                  <section key={s.value} className="board-col" aria-label={s.label} style={{ '--stage': s.color } as CSSProperties}
                    onDragOver={(e) => { if (!canEdit) return; e.preventDefault(); e.currentTarget.classList.add('drop'); }}
                    onDragLeave={(e) => e.currentTarget.classList.remove('drop')}
                    onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove('drop'); const id = e.dataTransfer.getData('text/plain'); const l = all.find((x) => x.id === id); if (l && l.status !== s.value) void run(() => updateLead(id, { status: s.value })); }}>
                    <h3><span className="row" style={{ gap: 6 }}><i className="dot" style={{ background: s.color, outline: '1px solid var(--dot-ring)' }} />{s.label}</span><span className="muted">{col.length}</span></h3>
                    {col.map((l) => (
                      <button key={l.id} className="board-card task-card" aria-pressed={selected === l.id} draggable={canEdit} onDragStart={(e) => e.dataTransfer.setData('text/plain', l.id)} onClick={() => open(l.id)}>
                        <span className="t">{l.brand}</span>
                        <span className="small muted">{[l.sector, l.area].filter(Boolean).join(' · ') || 'No details yet'}</span>
                        {l.poc && <span className="small">{l.poc}</span>}
                        {lastContact(l) && <span className="small"><LastContact l={l} inline /></span>}
                        {(l.priority || l.assignee || l.next_followup) && (
                          <span className="row small" style={{ gap: 6, flexWrap: 'wrap' }}>
                            {l.priority && <Prio p={l.priority} />}
                            {l.next_followup && <NextChip l={l} today={today} prefix />}
                            {l.assignee && <span className="muted">{l.assignee}</span>}
                          </span>
                        )}
                      </button>
                    ))}
                    {!col.length && <div className="empty-col">{canEdit ? 'No leads here. Drag one in.' : 'No leads here.'}</div>}
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {drawerOpen && <div className="sheet-backdrop mobile-only" onClick={close} aria-hidden="true" />}
        {drawerOpen && (
          <Drawer title={mode === 'new' ? 'Add lead' : mode === 'edit' ? 'Edit lead' : sel!.brand} width={width} folded={folded}
            onWidth={(w) => { setWidth(w); store.set(WIDTH_KEY, String(w)); }} onFold={setFolded} onClose={mode === 'edit' ? () => setMode('view') : close}
            closeLabel={mode === 'view' ? 'Close' : 'Cancel'}>
            {mode === 'new' ? (
              <LeadForm initial={blankLead()} onCancel={close} onSave={async (fields) => { if (await run(() => addLead(fields, all.length), `Added ${fields.brand.trim()}.`)) close(); }} />
            ) : mode === 'edit' ? (
              <LeadForm initial={{ ...blankLead(), ...Object.fromEntries(Object.entries(sel!).filter(([k]) => k in blankLead())) } as LeadFields} onCancel={() => setMode('view')}
                onSave={async (fields) => { if (await run(() => updateLead(sel!.id, fields), 'Saved.')) setMode('view'); }} />
            ) : (
              <LeadView lead={sel!} canEdit={canEdit} templates={templates} onEdit={() => setMode('edit')} onCycle={() => cycle(sel!)} run={run}
                onDelete={async () => { if (await run(() => deleteLead(sel!.id), `Deleted ${sel!.brand}.`)) close(); }} />
            )}
          </Drawer>
        )}
      </div>
    </>
  );
}

/** A lead's priority as a coloured chip, in the same colours as on Tasks. A value from before the one scale shows as it is. */
function Prio({ p }: { p: string }) {
  const label = leadPriorityLabel(p);
  return <span className={`prio${label ? ` prio-${p}` : ''}`}>{label || p}</span>;
}

/** When the lead was last contacted, how, and what came of it, e.g. "26 Dec · WhatsApp · No reply yet". */
function LastContact({ l, inline }: { l: Lead; inline?: boolean }) {
  const c = lastContact(l);
  if (!c) return <>{l.last_followup ? day(l.last_followup) : '—'}</>;
  const tag = <span className={`outcome-tag ${outcomeTone(c)}`} title={outcomeText(c)}>{outcomeText(c)}</span>;
  if (inline) return <span className="muted">Contacted {day(c.date)} · {tag}</span>;
  return (
    <span className="last-contact">
      <span>{day(c.date)}<span className="muted"> · {c.how}</span></span>
      {tag}
    </span>
  );
}

/** The Next follow-up date, red when it has passed and orange when it's today. */
function NextChip({ l, today, prefix }: { l: Lead; today: string; prefix?: boolean }) {
  if (!l.next_followup) return <>{prefix ? null : '—'}</>;
  const d = dueInfo(l, today);
  if (!d.due) return <span className="muted">{prefix ? 'Next ' : ''}{day(l.next_followup)}</span>;
  const chip = <span className={`due-chip ${d.late ? 'late' : 'today'}`} title={d.what}>{d.late ? `${d.days} day${d.days === 1 ? '' : 's'} late` : prefix ? 'Follow up today' : 'Today'}</span>;
  if (prefix) return d.late ? <span className="row" style={{ gap: 4 }}><span className="muted">Due {day(l.next_followup)}</span>{chip}</span> : chip;
  return <span className="last-contact"><span>{d.late ? day(l.next_followup) : d.what}</span>{chip}{d.late && <span className="small muted">{d.what}</span>}</span>;
}

/**
 * The details panel. On a computer it sits to the right of the leads: drag its left edge to make it wider or
 * narrower, or fold it to a thin strip to see the whole pipeline. On a phone it opens as a sheet from the bottom.
 */
function Drawer({ title, width, folded, onWidth, onFold, onClose, closeLabel, children }: {
  title: string; width: number; folded: boolean; onWidth: (w: number) => void; onFold: (f: boolean) => void; onClose: () => void; closeLabel: string; children: ReactNode;
}) {
  const drag = useRef<{ x: number; w: number } | null>(null);
  const [live, setLive] = useState<number | null>(null);
  const down = (e: PointerEvent<HTMLDivElement>) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, w: width }; document.body.classList.add('resizing-panel'); };
  const move = (e: PointerEvent<HTMLDivElement>) => { if (drag.current) setLive(clampW(drag.current.w + drag.current.x - e.clientX)); };
  const up = () => { if (!drag.current) return; drag.current = null; document.body.classList.remove('resizing-panel'); if (live !== null) onWidth(live); setLive(null); };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 80 : 24;
    if (e.key === 'ArrowLeft') { e.preventDefault(); onWidth(clampW(width + step)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); onWidth(clampW(width - step)); }
    else if (e.key === 'Home') { e.preventDefault(); onWidth(clampW(DEFAULT_W)); }
  };
  useEffect(() => () => document.body.classList.remove('resizing-panel'), []);
  const initials = title.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

  if (folded) {
    return (
      <aside className="lead-panel is-folded" aria-label="Selected lead, folded">
        <button className="side-fold" onClick={() => onFold(false)} aria-label={`Show ${title}`} title="Show the details"><Icon name="chevronLeft" size={20} /></button>
        <button className="avatar lead-rail-av" onClick={() => onFold(false)} aria-hidden="true" tabIndex={-1}>{initials}</button>
        <span className="lead-rail-name">{title}</span>
      </aside>
    );
  }
  return (
    <aside className="lead-panel" aria-label="Selected lead" style={live !== null ? { '--lead-panel': `${live}px` } as CSSProperties : undefined}>
      <div className="lead-grip desktop-only" role="separator" aria-orientation="vertical" aria-label="Panel width. Drag, or use the arrow keys."
        aria-valuemin={MIN_W} aria-valuemax={MAX_W} aria-valuenow={live ?? width} tabIndex={0} title="Drag to resize. Double-click to reset."
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} onDoubleClick={() => onWidth(clampW(DEFAULT_W))} />
      <div className="lead-panel-head">
        <h2>{title}</h2>
        <div className="row" style={{ gap: 6, flex: 'none' }}>
          <button className="side-fold" onClick={() => onFold(true)} aria-label="Fold the details away" title="Fold the details away"><Icon name="chevronRight" size={20} /></button>
          <button className="lead-x" onClick={onClose} aria-label={closeLabel} title={closeLabel}><Icon name="close" size={20} /></button>
        </div>
      </div>
      <div className="lead-panel-body">{children}</div>
    </aside>
  );
}

function LeadView({ lead, canEdit, templates, onEdit, onCycle, onDelete, run }: {
  lead: Lead; canEdit: boolean; templates: FollowTemplates; onEdit: () => void; onCycle: () => void; onDelete: () => void; run: (fn: () => Promise<unknown>, done?: string) => Promise<boolean>;
}) {
  const [confirm, setConfirm] = useState(false);
  useEffect(() => setConfirm(false), [lead.id]);
  const link = (v?: string) => (v && /^https?:\/\//i.test(v) ? <a href={v} target="_blank" rel="noreferrer noopener" style={{ overflowWrap: 'anywhere' }}>{v}</a> : v);
  return (
    <div className="panel">
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span className="pill" style={{ background: LEAD_STATUSES.find((x) => x.value === lead.status)?.color, color: textOn(LEAD_STATUSES.find((x) => x.value === lead.status)?.color ?? '#E6E6E6') }}>{leadStatusLabel(lead.status)}</span>
        {canEdit && <button className="btn-link small" onClick={onCycle}>Move to {leadStatusLabel(nextLeadStatus(lead.status))}</button>}
      </div>
      <FollowupDue lead={lead} canEdit={canEdit} run={run} />
      <ReachOut lead={lead} canEdit={canEdit} onEdit={onEdit} templates={templates} />
      <ContactHistory lead={lead} canEdit={canEdit} run={run} />
      <dl className="form-grid lead-facts" style={{ margin: 0 }}>
        {LEAD_FIELDS.filter((x) => !['brand', 'wa_message', 'email_subject', 'email_message', 'last_followup'].includes(x.key) && lead[x.key]).map((x) => (
          <div key={x.key} style={x.long || ['mail', 'website', 'social', 'source', 'brand'].includes(x.key) ? { gridColumn: '1 / -1' } : undefined}>
            <dt className="sec-label">{x.label}</dt>
            <dd style={{ margin: 0 }} className={x.long ? 'prose' : ''}>{x.key === 'website' || x.key === 'social' || x.key === 'source' ? link(lead[x.key] as string) : x.type === 'date' ? day(String(lead[x.key])) : x.key === 'priority' ? <Prio p={String(lead.priority)} /> : String(lead[x.key])}</dd>
          </div>
        ))}
        {lead.mode && <div><dt className="sec-label">How you reached them</dt><dd style={{ margin: 0 }}>{lead.mode}</dd></div>}
        {lead.assignee && <div><dt className="sec-label">Owner</dt><dd style={{ margin: 0 }}>{lead.assignee}</dd></div>}
      </dl>
      {!!lead.notes?.length && (
        <section className="lead-notes" aria-label="Research notes">
          <h3 className="sec-label">Research notes</h3>
          {lead.notes.map((n, i) => (
            <details key={i} open={i < 3}>
              <summary>{n.label}</summary>
              <p className="prose">{n.text}</p>
            </details>
          ))}
        </section>
      )}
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

/** A box at the top of the lead when its follow-up is due: what's due, and on day 10 a way to close it. */
function FollowupDue({ lead, canEdit, run }: { lead: Lead; canEdit: boolean; run: (fn: () => Promise<unknown>, done?: string) => Promise<boolean> }) {
  const d = dueInfo(lead);
  if (!d.due) {
    if (!lead.next_followup || lead.status === 'won' || lead.status === 'lost') return null;
    return <p className="small muted" style={{ margin: 0 }}>Next follow-up: {day(lead.next_followup)} ({followMsgLabel(nextMsgOf(lead)) || 'Follow-up'}).</p>;
  }
  const last = stepOf(lead) >= 3;
  return (
    <section className={`followup-due${d.late ? ' late' : ''}`} aria-label="Follow-up due">
      <b>{last ? 'No reply in 10 days' : d.late ? `${d.what} was due on ${day(lead.next_followup)}` : `${d.what} is due today`}</b>
      <span className="small">{last ? 'All three messages have gone out. You can close it as Lost, or give it another week.' : `Press WhatsApp or Email below. The ${d.what.toLowerCase()} message is typed in for you.`}</span>
      {last && canEdit && (
        <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => void run(() => closeNoReply(lead), `${lead.brand} moved to Lost.`)}>Close as Lost</button>
          <button className="btn-link small" onClick={() => void run(() => snoozeFollowup(lead, 7), 'Next follow-up set for a week from today.')}>Try again in a week</button>
        </span>
      )}
    </section>
  );
}

/**
 * Every contact with the lead, newest first: the date, how, who, which message, and what came of it. The outcome
 * can be picked straight from the list, and a call, a meeting or a message sent from the phone can be added.
 */
function ContactHistory({ lead, canEdit, run }: { lead: Lead; canEdit: boolean; run: (fn: () => Promise<unknown>, done?: string) => Promise<boolean> }) {
  const items = contactsOf(lead);
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  useEffect(() => { setAdding(false); setAll(false); }, [lead.id]);
  const shown = all ? items : items.slice(0, 4);
  return (
    <section className="lead-notes contact-history" aria-label="Contact history">
      <div className="row between"><h3 className="sec-label">Contact history</h3>{canEdit && !adding && <button className="btn-link small" onClick={() => setAdding(true)}>Add an update</button>}</div>
      {adding && <AddUpdate lead={lead} onCancel={() => setAdding(false)} onSave={async (u, by) => { if (await run(() => addUpdate(lead, u, by), 'Update added.')) setAdding(false); }} />}
      {!items.length && !adding && <p className="small muted" style={{ margin: 0 }}>No contact yet. Pressing WhatsApp or Email adds one here with today's date. For a call, a meeting or a message from your phone, use Add an update.</p>}
      <ol className="contact-list">
        {shown.map((e) => <ContactRow key={e.at} lead={lead} e={e} canEdit={canEdit} run={run} />)}
      </ol>
      {items.length > 4 && <button className="btn-link small" style={{ alignSelf: 'flex-start' }} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${items.length - 4} more`}</button>}
    </section>
  );
}

function ContactRow({ lead, e, canEdit, run }: { lead: Lead; e: ReachEntry; canEdit: boolean; run: (fn: () => Promise<unknown>, done?: string) => Promise<boolean> }) {
  const [note, setNote] = useState<string | null>(null);
  const [own, setOwn] = useState<{ reply: string; keepGoing: boolean } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const pick = (v: Outcome) => {
    if (v === 'custom') { setOwn({ reply: e.outcome === 'custom' ? e.reply ?? '' : '', keepGoing: !!e.keepGoing }); return; }
    setOwn(null);
    void run(() => setOutcome(lead, e.at, v), v === 'not_interested' ? `${lead.brand} moved to Lost.` : undefined);
  };
  const saveOwn = () => { if (!own?.reply.trim()) return; void run(() => setOutcome(lead, e.at, 'custom', { reply: own.reply, keepGoing: own.keepGoing })).then((ok) => ok && setOwn(null)); };
  return (
    <li className={`contact-row ${outcomeTone(e)}`}>
      <div className="contact-top">
        <b>{day(e.date)}</b>
        <span className="muted small">{[e.how, followMsgLabel(e.message), e.by].filter(Boolean).join(' · ')}</span>
      </div>
      {canEdit ? (
        <label className="contact-outcome small"><span className="sr-only">What came of it</span>
          <select className="input" value={own ? 'custom' : e.outcome ?? 'no_reply'} onChange={(x) => pick(x.target.value as Outcome)}>
            {OUTCOMES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
          </select>
        </label>
      ) : <span className={`outcome-tag ${outcomeTone(e)}`}>{outcomeText(e)}</span>}
      {own ? (
        <form className="contact-note-form" onSubmit={(x) => { x.preventDefault(); saveOwn(); }}>
          <label className="field"><span>Their reply or update, in your words</span>
            <textarea className="input" rows={2} autoFocus maxLength={200} placeholder="For example: Asked us to send rates on email" value={own.reply} onChange={(x) => setOwn({ ...own, reply: x.target.value })} /></label>
          <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={own.keepGoing} onChange={(x) => setOwn({ ...own, keepGoing: x.target.checked })} />Keep the follow-ups going</label>
          <p className="small muted" style={{ margin: 0 }}>{own.keepGoing ? 'Follow-ups carry on as planned.' : 'Follow-ups stop. You can still set Next follow-up by hand.'} It shows on the lead's row on the board.</p>
          <span className="row" style={{ gap: 8 }}><button className="btn btn-primary" type="submit" disabled={!own.reply.trim()}>Save reply</button><button className="btn-link small" type="button" onClick={() => setOwn(null)}>Cancel</button></span>
        </form>
      ) : e.outcome === 'custom' && (
        <p className="contact-reply small"><b>{outcomeText(e)}</b>{canEdit && <button className="btn-link small" onClick={() => setOwn({ reply: e.reply ?? '', keepGoing: !!e.keepGoing })}>Edit reply</button>}
          {e.keepGoing && <span className="muted">Follow-ups carry on.</span>}</p>
      )}
      {note === null ? (
        <p className="contact-note small">{e.note ? <span>{e.note}</span> : null}
          {canEdit && <button className="btn-link small" onClick={() => setNote(e.note ?? '')}>{e.note ? 'Edit note' : 'Add a note'}</button>}
          {canEdit && (confirm
            ? <span className="row" style={{ gap: 6 }}><span>Remove this contact?</span><button className="btn-link small danger" onClick={() => void run(() => removeContact(lead, e.at), 'Contact removed.')}>Remove</button><button className="btn-link small" onClick={() => setConfirm(false)}>Keep</button></span>
            : <button className="btn-link small muted" onClick={() => setConfirm(true)}>Remove</button>)}
        </p>
      ) : (
        <form className="contact-note-form" onSubmit={(x) => { x.preventDefault(); void run(() => setOutcome(lead, e.at, e.outcome ?? 'no_reply', { note })).then((ok) => ok && setNote(null)); }}>
          <textarea className="input" rows={2} autoFocus placeholder="What they said, or what's next" value={note} onChange={(x) => setNote(x.target.value)} />
          <span className="row" style={{ gap: 8 }}><button className="btn btn-primary" type="submit">Save note</button><button className="btn-link small" type="button" onClick={() => setNote(null)}>Cancel</button></span>
        </form>
      )}
    </li>
  );
}

/** An update added by hand: when, how, which message if it was one, what came of it, and a note. */
function AddUpdate({ lead, onSave, onCancel }: { lead: Lead; onSave: (u: { how: string; date: string; outcome: Outcome; note: string; message?: FollowMsg; next?: string; reply?: string; keepGoing?: boolean }, by: string) => Promise<void>; onCancel: () => void }) {
  const { member } = useMember();
  const [u, setU] = useState({ how: 'WhatsApp', date: localToday(), outcome: 'no_reply' as Outcome, note: '', message: nextMsgOf(lead) as FollowMsg | '', next: '', reply: '', keepGoing: false });
  const isMsg = ['WhatsApp', 'Email', 'Instagram DM', 'LinkedIn'].includes(u.how);
  const custom = u.outcome === 'custom';
  const effect = custom ? (u.keepGoing ? 'Follow-ups carry on as planned.' : 'Follow-ups stop. You can still set Next follow-up below.') : OUTCOMES.find((x) => x.value === u.outcome)!.effect;
  return (
    <form className="add-update" onSubmit={(e) => { e.preventDefault(); void onSave({ ...u, message: isMsg && u.message ? u.message : undefined, next: u.next || undefined }, member.name || member.email || 'Someone'); }}>
      <div className="form-grid">
        <label className="field"><span>When</span><input className="input" type="date" required max={localToday()} value={u.date} onChange={(e) => setU({ ...u, date: e.target.value })} /></label>
        <label className="field"><span>How</span><select className="input" value={u.how} onChange={(e) => setU({ ...u, how: e.target.value })}>{CONTACT_WAYS.map((w) => <option key={w}>{w}</option>)}</select></label>
        {isMsg && <label className="field"><span>Message</span><select className="input" value={u.message} onChange={(e) => setU({ ...u, message: e.target.value as FollowMsg | '' })}>{FOLLOW_MSGS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}<option value="">Something else</option></select></label>}
        <label className="field"><span>What came of it</span><select className="input" value={u.outcome} onChange={(e) => setU({ ...u, outcome: e.target.value as Outcome })}>{OUTCOMES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
      </div>
      {custom && (
        <>
          <label className="field"><span>Their reply or update, in your words</span><textarea className="input" rows={2} required maxLength={200} placeholder="For example: Asked us to send rates on email" value={u.reply} onChange={(e) => setU({ ...u, reply: e.target.value })} /></label>
          <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={u.keepGoing} onChange={(e) => setU({ ...u, keepGoing: e.target.checked })} />Keep the follow-ups going</label>
        </>
      )}
      <label className="field"><span>Note</span><textarea className="input" rows={2} placeholder="What they said, or what's next" value={u.note} onChange={(e) => setU({ ...u, note: e.target.value })} /></label>
      <label className="field"><span>Next follow-up (leave empty to set it by itself)</span><input className="input" type="date" min={u.date} value={u.next} onChange={(e) => setU({ ...u, next: e.target.value })} /></label>
      <p className="small muted" style={{ margin: 0 }}>{u.next ? `Next follow-up will be ${day(u.next)}.` : effect}</p>
      <span className="row" style={{ gap: 8 }}><button className="btn btn-primary" type="submit" disabled={custom && !u.reply.trim()}>Add update</button><button className="btn-link small" type="button" onClick={onCancel}>Cancel</button></span>
    </form>
  );
}

/** The two follow-up messages and the email subject, shared by the whole team. */
function TemplatesModal({ value, onSave, onClose }: { value: FollowTemplates; onSave: (t: FollowTemplates) => Promise<void>; onClose: () => void }) {
  const [t, setT] = useState(value);
  const [busy, setBusy] = useState(false);
  const linkBad = !!t.deckLink.trim() && !isWebLink(t.deckLink);
  const tick = (m: FollowMsg, on: boolean) => setT({ ...t, deckIn: on ? [...new Set([...t.deckIn, m])] : t.deckIn.filter((x) => x !== m) });
  const save = async () => { setBusy(true); await onSave(t); setBusy(false); };
  return (
    <Modal title="Follow-up messages" onClose={onClose} wide footer={
      <div className="row between" style={{ width: '100%', flexWrap: 'wrap', gap: 8 }}>
        <button className="btn-link small" onClick={() => setT({ ...DEFAULT_TEMPLATES, deckLink: t.deckLink, deckLine: t.deckLine, deckIn: t.deckIn })}>Use the suggested wording</button>
        <span className="row" style={{ gap: 8 }}><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !t.f1.trim() || !t.f2.trim() || linkBad} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button></span>
      </div>}>
      <div className="stack">
        <p className="small muted" style={{ margin: 0 }}>The first message comes from each lead's own sheet. These two follow it, for every lead. [Business name], [Contact person] and [Your Name] fill themselves in, and you can still change the words in WhatsApp before you press Send.</p>
        <label className="field"><span>Follow-up 1 (3 days after the first message)</span><textarea className="input" rows={6} value={t.f1} onChange={(e) => setT({ ...t, f1: e.target.value })} /></label>
        <label className="field"><span>Follow-up 2 (4 days after follow-up 1)</span><textarea className="input" rows={6} value={t.f2} onChange={(e) => setT({ ...t, f2: e.target.value })} /></label>
        <label className="field"><span>Email subject for follow-ups</span><input className="input" value={t.subject} onChange={(e) => setT({ ...t, subject: e.target.value })} /></label>
        <section className="deck-box stack" aria-label="Pitch deck">
          <h3 className="sec-label" style={{ margin: 0 }}>Pitch deck</h3>
          <p className="small muted" style={{ margin: 0 }}>WhatsApp can't attach a file from a link, so the messages carry a link to the deck instead. Use a share link that anyone with the link can open, or leads will be asked to sign in.</p>
          <label className="field"><span>Pitch deck link</span><input className="input" type="url" inputMode="url" placeholder="https://" value={t.deckLink} onChange={(e) => setT({ ...t, deckLink: e.target.value })} /></label>
          {linkBad && <p className="reach-warn small" role="alert" style={{ margin: 0 }}>The link needs to start with https:// and have no spaces.</p>}
          <label className="field"><span>Line before the link</span><input className="input" value={t.deckLine} onChange={(e) => setT({ ...t, deckLine: e.target.value })} /></label>
          <div className="row" style={{ gap: 16, flexWrap: 'wrap' }}>
            <span className="small">Add it to:</span>
            {FOLLOW_MSGS.map((m) => <label key={m.value} className="row small" style={{ gap: 6 }}><input type="checkbox" checked={t.deckIn.includes(m.value)} onChange={(e) => tick(m.value, e.target.checked)} />{m.label}</label>)}
          </div>
          <p className="small muted" style={{ margin: 0 }}>It goes just above "Warm regards". To put it somewhere else, type [Pitch deck link] in a message.</p>
        </section>
      </div>
    </Modal>
  );
}

/**
 * WhatsApp and Email buttons. They open WhatsApp (to the lead's number) or the mail app (to the lead's email) with
 * the message from the sheet already typed in. The hub sends nothing: you press Send there.
 */
function ReachOut({ lead, canEdit, onEdit, templates }: { lead: Lead; canEdit: boolean; onEdit: () => void; templates: FollowTemplates }) {
  const { member } = useMember();
  const me = member.name?.trim() ?? '';
  // Which message the buttons type in: the first message from the sheet, then follow-up 1, then follow-up 2.
  const [msg, setMsg] = useState<FollowMsg>(() => nextMsgOf(lead));
  useEffect(() => setMsg(nextMsgOf(lead)), [lead.id, stepOf(lead)]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = msg === 'first';
  // The pitch deck link is added to every message it is ticked for, so nobody has to attach the PDF.
  const wa = withDeck(first ? fillName(lead.wa_message, me) : fillFollowup(msg === 'f1' ? templates.f1 : templates.f2, lead, me), templates, msg);
  // No email message in the sheet: the email uses the WhatsApp message, with a plain subject.
  const emailBody = first ? (lead.email_message ? withDeck(fillName(lead.email_message, me), templates, msg) : wa) : wa;
  const deckOn = !!templates.deckLink && wa.includes(cleanLink(templates.deckLink));
  const emailSubject = first ? (fillName(lead.email_subject, me) || (emailBody ? `Say It Social: an idea for ${lead.brand}` : '')) : fillFollowup(templates.subject, lead, me);
  const left = placeholders(`${wa}\n${emailBody}\n${emailSubject}`);
  const hadName = me && (!first || /\[\s*your name\s*\]/i.test(`${lead.wa_message ?? ''} ${lead.email_message ?? ''} ${lead.email_subject ?? ''}`));
  const phones = leadPhones(lead.contact);
  const emails = leadEmails(lead.mail);
  const [phone, setPhone] = useState(0);
  const [email, setEmail] = useState(0);
  useEffect(() => { setPhone(0); setEmail(0); }, [lead.id]);
  const p = phones[Math.min(phone, phones.length - 1)];
  const m = emails[Math.min(email, emails.length - 1)];
  const hasMsg = !first || !!(lead.wa_message || lead.email_message || lead.email_subject);
  // Pressing a button records the contact and sets the next follow-up date. The hub can't tell whether the
  // message was sent, so the line under the buttons says what changed and offers Undo.
  const [done, setDone] = useState<(ReachUndo & { how: string }) | null>(null);
  const [reachErr, setReachErr] = useState('');
  useEffect(() => { setDone(null); setReachErr(''); }, [lead.id]);
  const by = me || member.email || 'Someone';
  const pressed = (how: 'WhatsApp' | 'Email') => {
    if (!canEdit) return;
    setReachErr('');
    recordReach(lead, how, by, msg)
      // A second press before Undo keeps the values from before the first press, so Undo puts back what was there.
      .then((u) => setDone((d) => (d && d.id === u.id ? { ...d, how, entries: [...d.entries, ...u.entries] } : { ...u, how })))
      .catch(() => setReachErr("The chat opened, but the hub couldn't record it. You can add it under Contact history."));
  };
  const undo = () => {
    if (!done) return;
    undoReach(done).then(() => setDone(null)).catch(() => setReachErr("Couldn't undo. You can remove the contact under Contact history."));
  };
  return (
    <section className="reach" aria-label="Reach out">
      {canEdit && (
        <div className="seg reach-pick" role="group" aria-label="Message to send">
          {FOLLOW_MSGS.map((x) => <button key={x.value} type="button" aria-pressed={msg === x.value} onClick={() => setMsg(x.value)}>{x.label}</button>)}
        </div>
      )}
      <div className="reach-btns">
        {p ? (
          <a className="btn reach-wa" href={waLink(p.digits, wa)} target="_blank" rel="noreferrer noopener" onClick={() => pressed('WhatsApp')} onAuxClick={(e) => { if (e.button === 1) pressed('WhatsApp'); }} title={`Opens WhatsApp to ${p.label}${wa ? ' with the message typed in' : ''}`}>
            <Icon name="whatsapp" size={18} /> WhatsApp
          </a>
        ) : <button className="btn reach-wa" disabled title="No phone number on this lead"><Icon name="whatsapp" size={18} /> WhatsApp</button>}
        {m ? (
          <a className="btn reach-mail" href={mailLink(m, emailSubject, emailBody)} onClick={() => pressed('Email')} title={`Opens your mail app to ${m}${emailBody ? ' with the message typed in' : ''}`}>
            <Icon name="mail" size={18} /> Email
          </a>
        ) : <button className="btn reach-mail" disabled title="No email on this lead"><Icon name="mail" size={18} /> Email</button>}
      </div>
      {done && (
        <p className="reach-done small" role="status">
          <span>{done.entries.length ? `Added to Contact history: today, ${day(localToday())}, by ${done.how}. ${lead.next_followup && !isFollowupDue(lead) ? `Next follow-up is ${day(lead.next_followup)}.` : ''} If you didn't send it, press Undo.` : `Already in Contact history for today.`}</span>
          {done.entries.length > 0 && <button className="btn-link small" onClick={undo}>Undo</button>}
        </p>
      )}
      {reachErr && <p className="reach-warn small" role="alert">{reachErr}</p>}
      {canEdit && !done && (p || m) && <p className="small muted" style={{ margin: 0 }}>Pressing a button adds today to Contact history and sets the next follow-up date.</p>}
      {phones.length > 1 && (
        <label className="row small" style={{ gap: 8 }}>WhatsApp to
          <select className="input" style={{ height: 34, flex: 1, minWidth: 0 }} value={phone} onChange={(e) => setPhone(Number(e.target.value))}>{phones.map((x, i) => <option key={x.digits} value={i}>{x.label}</option>)}</select>
        </label>
      )}
      {emails.length > 1 && (
        <label className="row small" style={{ gap: 8 }}>Email to
          <select className="input" style={{ height: 34, flex: 1, minWidth: 0 }} value={email} onChange={(e) => setEmail(Number(e.target.value))}>{emails.map((x, i) => <option key={x} value={i}>{x}</option>)}</select>
        </label>
      )}
      {(!p || !m) && <p className="small muted" style={{ margin: 0 }}>{!p && !m ? 'Add a phone number or email to reach out from here.' : !p ? 'No phone number on this lead, so WhatsApp is off.' : 'No email on this lead, so Email is off.'}</p>}
      {left.length > 0 && (
        <p className="reach-warn small" role="note">The message still has {left.join(', ')} in it. {left.some((x) => /your name/i.test(x)) && !me ? 'Pick your name under Working as and it fills in by itself, or edit the message' : 'Edit the message'} before you press Send.</p>
      )}
      {hadName && <p className="small muted" style={{ margin: 0 }}>[Your Name] is filled in as {me}, from Working as.</p>}
      {deckOn && <p className="small muted" style={{ margin: 0 }}>The pitch deck link is in the message, so there's no PDF to attach.</p>}
      {wa && <details className="reach-msg"><summary>{first ? 'WhatsApp message' : `${followMsgLabel(msg)} message`}</summary><p className="prose">{wa}</p></details>}
      {emailBody && m && (
        <details className="reach-msg"><summary>Email message</summary>
          <p className="small" style={{ margin: '6px 0 0' }}><b>Subject:</b> {emailSubject}</p>
          {first && !lead.email_message && <p className="small muted" style={{ margin: '4px 0 0' }}>This lead has no email message, so the email uses the WhatsApp message.</p>}
          <p className="prose">{emailBody}</p>
        </details>
      )}
      {!hasMsg && canEdit && <p className="small muted" style={{ margin: 0 }}>No first message yet. The buttons open an empty chat or mail. <button className="btn-link small" onClick={onEdit}>Write one</button></p>}
    </section>
  );
}

function LeadForm({ initial, onSave, onCancel }: { initial: LeadFields; onSave: (f: LeadFields) => Promise<void>; onCancel: () => void }) {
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
      <div className="form-grid">
        {LEAD_FIELDS.filter((x) => !x.long).map((x) => x.key === 'priority' ? (
          <label key={x.key} className="field"><span>{x.label}</span>
            <select className="input" value={LEAD_PRIORITIES.some((p) => p.value === f.priority) ? f.priority : ''} onChange={(e) => setF({ ...f, priority: e.target.value })}>
              <option value="">Not set</option>{LEAD_PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </label>
        ) : x.key === 'sector' ? (
          <label key={x.key} className="field"><span>{x.label}</span>
            <select className="input" value={f.sector ?? ''} onChange={(e) => setF({ ...f, sector: e.target.value })}>
              <option value="">Not set</option>{LEAD_SECTORS.map((s) => <option key={s}>{s}</option>)}
              {f.sector && !(LEAD_SECTORS as readonly string[]).includes(f.sector) && <option value={f.sector}>{f.sector}</option>}
            </select>
          </label>
        ) : (
          <label key={x.key} className="field"><span>{x.label}</span>
            <input className="input" type={x.type === 'date' && /^\d{4}-\d{2}-\d{2}$|^$/.test(String(f[x.key] ?? '')) ? 'date' : x.type === 'email' ? 'email' : 'text'} value={(f[x.key] as string) ?? ''}
              aria-invalid={x.key === 'brand' && brandErr} onChange={(e) => { setF({ ...f, [x.key]: e.target.value }); if (x.key === 'brand') setBrandErr(false); }} />
            {x.key === 'brand' && brandErr && <span className="small" style={{ color: 'var(--warn-text)' }}>Add the brand first.</span>}
          </label>
        ))}
        <label className="field"><span>Stage</span><select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as LeadStatus })}>{LEAD_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
        <label className="field"><span>How you reached them</span><select className="input" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="">Not yet</option>{modes.map((m) => <option key={m}>{m}</option>)}</select></label>
      </div>
      {LEAD_FIELDS.filter((x) => x.long).map((x) => (
        <label key={x.key} className="field"><span>{x.label}</span><textarea className="input" value={(f[x.key] as string) ?? ''} onChange={(e) => setF({ ...f, [x.key]: e.target.value })} /></label>
      ))}
      {(f.notes ?? []).map((n, i) => (
        <label key={i} className="field"><span>{n.label}</span>
          <textarea className="input" value={n.text} onChange={(e) => setF({ ...f, notes: f.notes.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
        </label>
      ))}
      {!!f.notes?.length && <p className="small muted" style={{ margin: 0 }}>Empty a research note to remove it.</p>}
      <div className="row"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save lead'}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

type Choice = 'update' | 'skip' | 'new' | 'combine';
interface Plan { row: CsvLead; lead?: Lead; earlier?: number; why: string }

function ImportPreview({ csv, existing, onImport, onCancel }: {
  csv: ParsedLeads & { name: string }; existing: Lead[];
  onImport: (add: CsvLead[], update: { id: string; patch: Partial<LeadFields> }[], progress: (n: number) => void) => Promise<void>; onCancel: () => void;
}) {
  const [done, setDone] = useState<number | null>(null);
  const [withOdd, setWithOdd] = useState(false);
  const rows = useMemo(() => (withOdd ? [...csv.rows, ...csv.odd.map((o) => o.lead)] : csv.rows), [csv, withOdd]);
  // Each row is checked against the leads already in the hub, then against the rows above it in the file.
  const plans: Plan[] = useMemo(() => rows.map((row, i) => {
    // A lead with the same name wins over one that only shares a phone number or email.
    const named = existing.find((l) => sameBusiness(row, l) === 'same name');
    if (named) return { row, lead: named, why: 'same name' };
    const earlierNamed = rows.slice(0, i).findIndex((r) => sameBusiness(row, r) === 'same name');
    if (earlierNamed >= 0) return { row, earlier: earlierNamed, why: 'same name' };
    for (const lead of existing) { const why = sameBusiness(row, lead); if (why) return { row, lead, why }; }
    for (let j = 0; j < i; j++) { const why = sameBusiness(row, rows[j]!); if (why) return { row, earlier: j, why }; }
    return { row, why: '' };
  }), [rows, existing]);
  const [choice, setChoice] = useState<Record<number, Choice>>({});
  // Same name: update the lead. Only a shared phone or email: it may be another branch, so it is added unless you say otherwise.
  const pick = (i: number): Choice => choice[i] ?? (plans[i]!.lead ? (plans[i]!.why === 'same name' ? 'update' : 'new') : plans[i]!.earlier !== undefined ? (plans[i]!.why === 'same name' ? 'combine' : 'new') : 'new');
  const inHub = plans.map((p, i) => [p, i] as const).filter(([p]) => p.lead);
  const inFile = plans.map((p, i) => [p, i] as const).filter(([p]) => !p.lead && p.earlier !== undefined);
  const setAll = (list: typeof inHub, c: Choice) => setChoice((x) => ({ ...x, ...Object.fromEntries(list.map(([, i]) => [i, c])) }));

  const build = () => {
    const add: CsvLead[] = []; const addAt = new Map<number, number>();
    const updates = new Map<string, Partial<LeadFields>>();
    plans.forEach((p, i) => {
      const c = pick(i);
      if (c === 'skip') return;
      if (c === 'update' && p.lead) {
        const base = { ...p.lead, ...(updates.get(p.lead.id) ?? {}) } as Lead;
        updates.set(p.lead.id, { ...(updates.get(p.lead.id) ?? {}), ...updateFromRow(base, p.row) });
        return;
      }
      if (c === 'combine' && p.earlier !== undefined) {
        // Fold this row into the row it repeats, wherever that row ended up.
        let j = p.earlier; while (pick(j) === 'combine' && plans[j]!.earlier !== undefined) j = plans[j]!.earlier!;
        const target = plans[j]!;
        if (pick(j) === 'update' && target.lead) { const base = { ...target.lead, ...(updates.get(target.lead.id) ?? {}) } as Lead; updates.set(target.lead.id, { ...(updates.get(target.lead.id) ?? {}), ...updateFromRow(base, p.row) }); }
        else if (addAt.has(j)) { const k = addAt.get(j)!; add[k] = { ...add[k]!, ...updateFromRow(add[k]!, p.row) } as CsvLead; }
        return;
      }
      addAt.set(i, add.length); add.push(p.row);
    });
    return { add, update: [...updates].map(([id, patch]) => ({ id, patch })).filter((u) => Object.keys(u.patch).length) };
  };
  const plan = build();
  const unchanged = inHub.filter(([p, i]) => pick(i) === 'update' && !plan.update.some((u) => u.id === p.lead!.id)).length;
  const total = csv.rows.length + csv.odd.length;
  const what = [plan.add.length && `Add ${plan.add.length} new`, plan.update.length && `update ${plan.update.length}`].filter(Boolean).join(' and ') || 'Nothing to import';

  const choose = (i: number, opts: [Choice, string][]) => (
    <select className="input" style={{ height: 34, minWidth: 0 }} aria-label={`What to do with ${plans[i]!.row.brand}`} value={pick(i)} disabled={done !== null}
      onChange={(e) => setChoice((x) => ({ ...x, [i]: e.target.value as Choice }))}>
      {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
  return (
    <section className="card stack">
      <h2 style={{ fontSize: 18 }}>Import {total} {total === 1 ? 'lead' : 'leads'} from {csv.name}</h2>
      {csv.sheets.length > 1 && <p className="small" style={{ margin: 0 }}>Read from {csv.sheets.length} sheets: {csv.sheets.join(', ')}.{csv.merged.length ? ` ${csv.merged.map((x) => `${x.sheet} lists ${x.count} of the same businesses, so its details are added to those leads as notes`).join('. ')}.` : ''}</p>}

      {inHub.length > 0 && (
        <div className="dupes">
          <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <b>{inHub.length === 1 ? '1 is already in the hub' : `${inHub.length} are already in the hub`}</b>
            <span className="row small" style={{ gap: 6, flexWrap: 'wrap' }}>For all of them:
              <button className="btn-link small" disabled={done !== null} onClick={() => setAll(inHub, 'update')}>Update</button>·
              <button className="btn-link small" disabled={done !== null} onClick={() => setAll(inHub, 'skip')}>Skip</button>·
              <button className="btn-link small" disabled={done !== null} onClick={() => setAll(inHub, 'new')}>Add as new</button>
            </span>
          </div>
          <p className="small muted" style={{ margin: 0 }}>Update adds the sheet's WhatsApp and email messages, fills boxes that are empty and adds new notes. The stage, owner and anything you typed in the hub stay as they are. A lead that only shares a phone number or email may be another branch, so it starts as Add as new.</p>
          <ul className="dupe-list">
            {inHub.map(([p, i]) => (
              <li key={i}><span><b>{p.row.brand}</b><span className="small muted"> · {p.why === 'same name' ? 'same name' : `${p.why} as ${p.lead!.brand}`} · {leadStatusLabel(p.lead!.status)} in the hub</span></span>
                {choose(i, [['update', 'Update the lead'], ['skip', 'Skip'], ['new', 'Add as new']])}</li>
            ))}
          </ul>
          {unchanged > 0 && <p className="small muted" style={{ margin: 0 }}>{unchanged === 1 ? '1 of these has' : `${unchanged} of these have`} nothing new, so {unchanged === 1 ? 'it stays' : 'they stay'} as {unchanged === 1 ? 'it is' : 'they are'}.</p>}
        </div>
      )}
      {inFile.length > 0 && (
        <div className="dupes">
          <b>{inFile.length === 1 ? '1 row repeats a row above it in this file' : `${inFile.length} rows repeat rows above them in this file`}</b>
          <ul className="dupe-list">
            {inFile.map(([p, i]) => (
              <li key={i}><span><b>{p.row.brand}</b><span className="small muted"> · {p.why} as {plans[p.earlier!]!.row.brand}</span></span>
                {choose(i, [['combine', 'Combine with it'], ['skip', 'Skip'], ['new', 'Add as new']])}</li>
            ))}
          </ul>
        </div>
      )}

      {plan.add.length > 0 && (
        <div className="table-wrap">
          <table className="list">
            <thead><tr><th>New</th><th>Sector</th><th>Area</th><th>Priority</th><th>Stage</th></tr></thead>
            <tbody>
              {plan.add.slice(0, 5).map((r, i) => <tr key={i}><td>{r.brand}</td><td>{r.sector || '—'}</td><td>{r.area || '—'}</td><td>{r.priority ? <Prio p={r.priority} /> : '—'}</td><td>{leadStatusLabel(r.status)}</td></tr>)}
              {plan.add.length > 5 && <tr><td colSpan={5} className="muted">and {plan.add.length - 5} more</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {csv.odd.length > 0 && (
        <div className="notice warn-box" role="status">
          <b>{csv.odd.length === 1 ? '1 row looks out of line' : `${csv.odd.length} rows look out of line`} with its headers, so I left {csv.odd.length === 1 ? 'it' : 'them'} out for now.</b>
          <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
            {csv.odd.map((o, i) => <li key={i}><b>{o.brand}</b>: {o.why.join(', ')}.</li>)}
          </ul>
          <label className="row" style={{ gap: 8, marginTop: 8 }}><input type="checkbox" checked={withOdd} onChange={(e) => { setWithOdd(e.target.checked); setChoice({}); }} disabled={done !== null} /> Import {csv.odd.length === 1 ? 'it' : 'them'} anyway, as {csv.odd.length === 1 ? 'it is' : 'they are'} in the file (you can fix the details after)</label>
        </div>
      )}
      <details className="small">
        <summary>Which columns go where</summary>
        <p style={{ margin: '6px 0 0' }}><b>Fields:</b> {csv.fields.join('; ')}.</p>
        {csv.asNotes.length > 0 && <p style={{ margin: '6px 0 0' }}><b>Kept as research notes on each lead:</b> {csv.asNotes.join(', ')}.</p>}
        {csv.unknownStatus.length > 0 && <p style={{ margin: '6px 0 0' }}>These status words don't match a stage, so those leads start as Prospect and keep the word as a note: {csv.unknownStatus.join(', ')}.</p>}
        {!csv.fields.some((f) => /→ Email (message|subject)/.test(f)) && <p style={{ margin: '6px 0 0' }}>No email message column was found, so the Email button will use the WhatsApp message. Name the columns Email Subject and Email Message to bring your own.</p>}
      </details>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn btn-primary" disabled={done !== null || (!plan.add.length && !plan.update.length)} onClick={() => { setDone(0); void onImport(plan.add, plan.update, setDone); }}>
          {done === null ? what : `Working… ${done} of ${plan.add.length + plan.update.length}`}
        </button>
        <button className="btn" disabled={done !== null} onClick={onCancel}>Cancel</button>
      </div>
    </section>
  );
}
