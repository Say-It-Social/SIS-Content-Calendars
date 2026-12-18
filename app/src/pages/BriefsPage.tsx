import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMember } from '../auth';
import { useClients, useMembers } from '../data/useCalendar';
import {
  BRIEF_FORMATS, BRIEF_PLATFORMS, BRIEF_PRIORITIES, BRIEF_STATUSES, BRIEF_TEXT_FIELDS, blankBrief, createBrief, deleteBrief,
  briefStatusLabel, missingBriefFields, nextBriefStatus, setBriefStatus, updateBrief, watchBriefs, whatsappText, type Brief, type BriefFields, type BriefStatus,
} from '../data/briefs';
import type { Client } from '../data/clients';
import { fmtDay, personName, sameEmail, textOn } from '../data/people';
import { todayStr } from '../data/tasks';
import BriefBoard from '../components/BriefBoard';
import Modal from '../components/Modal';
import './calendar.css';
import './work.css';

/** What the calendar page passes when someone writes a brief for a post. */
export interface BriefPrefill { fields: Partial<BriefFields> }

export default function BriefsPage() {
  const { member } = useMember();
  const myEmail = member.email;
  const canEdit = member.role === 'admin' || member.role === 'member';
  const members = useMembers();
  const { clients } = useClients();
  const loc = useLocation();
  const nav = useNavigate();
  const [briefs, setBriefs] = useState<Brief[] | null>(null);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [f, setF] = useState({ client: '', status: '', person: '', q: '' });
  const [showFilters, setShowFilters] = useState(false);
  const [form, setForm] = useState<{ id: string | null; fields: BriefFields } | null>(null);
  const [view, setViewState] = useState<'board' | 'list'>(() => (localStorage.getItem('sis-briefs-view') === 'list' ? 'list' : 'board'));
  const setView = (v: 'board' | 'list') => { setViewState(v); try { localStorage.setItem('sis-briefs-view', v); } catch { /* private mode */ } };
  const [openId, setOpenId] = useState<string | null>(null);
  const [moved, setMoved] = useState<{ id: string; title: string; from: BriefStatus; to: BriefStatus } | null>(null);
  const closeOpen = useCallback(() => setOpenId(null), []);

  useEffect(() => watchBriefs(setBriefs, (e) => setErr(e.message)), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => {
    const pre = (loc.state as BriefPrefill | null)?.fields;
    if (pre && canEdit) {
      setForm({ id: null, fields: { ...blankBrief(), assignee: myEmail, ...pre } });
      nav('.', { replace: true, state: null });
      window.scrollTo(0, 0);
    }
  }, [loc.state, canEdit, myEmail, nav]);

  const all = briefs ?? [];
  const clientNames = useMemo(() => [...new Set([...(clients ?? []).filter((c) => !c.archived).map((c) => c.name), ...all.map((b) => b.client)].filter(Boolean))].sort(), [clients, all]);
  const today = todayStr();
  const shown = all.filter((b) => (!f.client || b.client === f.client) && (!f.status || b.status === f.status) && (!f.person || sameEmail(b.assignee, f.person)) &&
    (!f.q || `${b.title} ${b.client} ${b.direction ?? ''} ${b.hook ?? ''}`.toLowerCase().includes(f.q.toLowerCase())));
  const sorted = [...shown].sort((a, b) => Number(sameEmail(b.assignee, myEmail)) - Number(sameEmail(a.assignee, myEmail)) || (a.deadline || '9999').localeCompare(b.deadline || '9999'));

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setErr('');
    try { await fn(); if (done) setToast(done); return true; } catch (e) { setErr(e instanceof Error ? e.message : String(e)); return false; }
  };

  const changeStage = (b: Brief, to: BriefStatus) => {
    if (b.status === to) return;
    const from = (BRIEF_STATUSES.some((x) => x.value === b.status) ? b.status : 'briefed') as BriefStatus;
    setMoved({ id: b.id, title: b.title || 'Untitled brief', from, to });
    void run(() => setBriefStatus(b.id, to));
  };
  const undoMove = () => {
    if (!moved) return;
    const back = moved; setMoved(null);
    void run(() => setBriefStatus(back.id, back.from));
  };
  const editBrief = (b: Brief) => { setOpenId(null); setForm({ id: b.id, fields: { ...blankBrief(), ...Object.fromEntries(Object.entries(b).filter(([k]) => k in blankBrief() || k.startsWith('post'))) } as BriefFields }); window.scrollTo(0, 0); };
  const opened = all.find((b) => b.id === openId) ?? null;

  if (briefs === null) return <p className="muted">{err || 'Loading briefs…'}</p>;
  const count = (fn: (b: Brief) => boolean) => all.filter(fn).length;

  return (
    <>
      <div className="work-head">
        <div><h1>Briefs</h1><p className="muted" style={{ margin: '4px 0 0' }}>What the designer or editor needs for each post, ready to send on WhatsApp.</p></div>
        {canEdit && !form && <button className="btn btn-primary" onClick={() => setForm({ id: null, fields: { ...blankBrief(), assignee: myEmail } })}>New brief</button>}
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {toast && <div className="notice" role="status">{toast}</div>}
      {moved && (
        <div className="notice row between" role="status">
          <span className="small">Moved “{moved.title}” to {briefStatusLabel(moved.to)}.</span>
          <span className="row" style={{ gap: 6 }}>
            <button className="btn" onClick={undoMove}>Undo</button>
            <button className="btn-link small" onClick={() => setMoved(null)}>Hide</button>
          </span>
        </div>
      )}

      {form && (
        <BriefForm key={form.id ?? 'new'} id={form.id} initial={form.fields} clients={clients ?? []} members={members} onCancel={() => setForm(null)}
          onSave={async (fields) => {
            const ok = await run(() => (form.id ? updateBrief(form.id, fields) : createBrief(myEmail, fields)), form.id ? 'Brief saved.' : 'Brief added.');
            if (ok) setForm(null);
          }} />
      )}

      <div className="stats">
        <button className="stat" aria-pressed={!f.status} onClick={() => setF({ ...f, status: '' })}><b>{all.length}</b><span>All briefs</span></button>
        <button className="stat" aria-pressed={f.status === 'in-production'} onClick={() => setF({ ...f, status: f.status === 'in-production' ? '' : 'in-production' })}><b>{count((b) => b.status === 'in-production')}</b><span>In production</span></button>
        <button className="stat" aria-pressed={f.status === 'review'} onClick={() => setF({ ...f, status: f.status === 'review' ? '' : 'review' })}><b>{count((b) => b.status === 'review')}</b><span>Awaiting review</span></button>
        <button className="stat" aria-pressed={f.status === 'posted'} onClick={() => setF({ ...f, status: f.status === 'posted' ? '' : 'posted' })}><b>{count((b) => b.status === 'posted')}</b><span>Posted</span></button>
        <div className={`stat${count((b) => b.priority === 'Urgent' && b.status !== 'posted') ? ' warn' : ''}`}><b>{count((b) => b.priority === 'Urgent' && b.status !== 'posted')}</b><span>Urgent, not posted</span></div>
      </div>

      <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="tabs" role="tablist" aria-label="View">
          {(['board', 'list'] as const).map((v) => <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}>{v === 'board' ? 'Board' : 'List'}</button>)}
        </div>
      </div>

      <button className="btn mobile-only mobile-full" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{showFilters ? 'Hide filters' : 'Filter'}</button>
      <div className={`filters${showFilters ? ' open' : ''}`}>
        <select className="input" aria-label="Client" value={f.client} onChange={(e) => setF({ ...f, client: e.target.value })}><option value="">All clients</option>{clientNames.map((c) => <option key={c}>{c}</option>)}</select>
        <select className="input" aria-label="Stage" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">Any stage</option>{BRIEF_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
        <select className="input" aria-label="Person" value={f.person} onChange={(e) => setF({ ...f, person: e.target.value })}><option value="">Anyone</option>{members.map((m) => <option key={m.email} value={m.email}>{m.name || personName(m.email, members)}</option>)}</select>
        <input className="input" type="search" placeholder="Search briefs" aria-label="Search briefs" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
      </div>

      {view === 'board' && (all.length
        ? <BriefBoard briefs={sorted} all={all} myEmail={myEmail} today={today} canEdit={canEdit} members={members} clients={clients ?? []} onOpen={setOpenId} onMove={changeStage} />
        : <div className="card empty muted">No briefs yet. Press New brief, or open a post in a calendar and press Write a brief.</div>)}

      {view === 'list' && (
        <div className="stack">
          {sorted.map((b) => <BriefCard key={b.id} b={b} mine={sameEmail(b.assignee, myEmail)} late={!!b.deadline && b.deadline < today && b.status !== 'posted'} canEdit={canEdit} members={members} clients={clients ?? []}
            onCycle={() => changeStage(b, nextBriefStatus(b.status))}
            onEdit={() => editBrief(b)}
            onDelete={() => void run(() => deleteBrief(b.id), 'Brief deleted.')}
            onCopied={(what) => setToast(`${what} copied.`)} />)}
          {!sorted.length && <div className="card empty muted">{all.length ? 'No briefs match.' : 'No briefs yet. Press New brief, or open a post in a calendar and press Write a brief.'}</div>}
        </div>
      )}

      {opened && (
        <Modal title={opened.title || 'Untitled brief'} onClose={closeOpen} wide>
          {canEdit && (
            <label className="field" style={{ marginBottom: 14 }}><span>Stage</span>
              <select className="input" value={BRIEF_STATUSES.some((x) => x.value === opened.status) ? opened.status : 'briefed'} onChange={(e) => changeStage(opened, e.target.value as BriefStatus)}>
                {BRIEF_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </label>
          )}
          <BriefCard b={opened} inPopup mine={sameEmail(opened.assignee, myEmail)} late={!!opened.deadline && opened.deadline < today && opened.status !== 'posted'} canEdit={canEdit} members={members} clients={clients ?? []}
            onCycle={() => changeStage(opened, nextBriefStatus(opened.status))}
            onEdit={() => editBrief(opened)}
            onDelete={() => { setOpenId(null); void run(() => deleteBrief(opened.id), 'Brief deleted.'); }}
            onCopied={(what) => setToast(`${what} copied.`)} />
        </Modal>
      )}
    </>
  );
}

function BriefCard({ b, inPopup, mine, late, canEdit, members, clients, onCycle, onEdit, onDelete, onCopied }: {
  b: Brief; inPopup?: boolean; mine: boolean; late: boolean; canEdit: boolean; members: ReturnType<typeof useMembers>; clients: Client[];
  onCycle: () => void; onEdit: () => void; onDelete: () => void; onCopied: (what: string) => void;
}) {
  const [open, setOpen] = useState(mine || !!inPopup);
  const [wa, setWa] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const s = BRIEF_STATUSES.find((x) => x.value === b.status) ?? BRIEF_STATUSES[0]!;
  const who = personName(b.assignee, members) || 'No one yet';
  const text = whatsappText(b, who);
  const copy = (t: string, what: string) => void navigator.clipboard?.writeText(t).then(() => onCopied(what), () => undefined);
  const color = clients.find((c) => c.id === b.clientSlug || c.name === b.client)?.color ?? '#BFE9E7';
  return (
    <article className={`brief-card${mine ? ' mine' : ''}${inPopup ? ' in-popup' : ''}`}>
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div className="row" style={{ gap: 12, alignItems: 'flex-start', minWidth: 0 }}>
          <span className="cal-badge" style={{ width: 40, height: 40, borderRadius: 12, fontSize: 13, background: `${color}33`, border: `2px solid ${color}` }} aria-hidden="true">{b.client.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}</span>
          <div style={{ minWidth: 0 }}>
            {!inPopup && <h3 style={{ overflowWrap: 'anywhere' }}>{b.title}</h3>}
            <div className={inPopup ? 'muted' : 'small muted'} style={inPopup ? { paddingTop: 9 } : undefined}>{b.client} · {b.format || '—'} · <span className={late ? 'due late' : ''}>{b.deadline ? `${late ? 'Was due' : 'Due'} ${fmtDay(b.deadline)}` : 'No deadline'}</span></div>
          </div>
        </div>
        {inPopup ? null : canEdit
          ? <button className="status-btn" style={{ background: s.color, color: textOn(s.color) }} title="Move to the next stage" onClick={onCycle}>{s.label}</button>
          : <span className="pill" style={{ background: s.color, color: textOn(s.color) }}>{s.label}</span>}
      </div>
      <div className="meta">
        {(b.platforms ?? []).map((p) => <span key={p} className="tag">{p}</span>)}
        {b.priority && b.priority !== 'Normal' && <span className="tag" style={b.priority === 'Urgent' ? { background: 'var(--peach)' } : undefined}>{b.priority}</span>}
        <span className="tag">For {who}</span>
        {mine && <span className="tag" style={{ background: 'var(--mint)' }}>Yours</span>}
        {b.postCid && <Link className="tag" to={`/clients/${b.clientSlug}/${b.postCid}`}>Calendar post{b.postTitle ? `: ${b.postTitle}` : ''}</Link>}
      </div>
      {!inPopup && <div><button className="btn-link small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the brief' : 'Show the brief'}</button></div>}
      {open && (
        <>
          <div className="brief-grid">
            {BRIEF_TEXT_FIELDS.filter((x) => b[x.key]).map((x) => <div key={x.key} style={x.long ? { gridColumn: '1 / -1' } : undefined}><div className="sec-label">{x.label}</div><div className="prose">{String(b[x.key])}</div></div>)}
            {!BRIEF_TEXT_FIELDS.some((x) => b[x.key]) && <div className="small muted">Only the basics are filled in.</div>}
          </div>
          {wa && (
            <div className="stack" style={{ gap: 8 }}>
              <label className="field"><span>WhatsApp message</span><textarea className="input wa" readOnly value={text} onFocus={(e) => e.target.select()} /></label>
              <div className="row"><button className="btn btn-primary" onClick={() => copy(text, 'WhatsApp message')}>Copy message</button><button className="btn-link small" onClick={() => setWa(false)}>Hide</button></div>
            </div>
          )}
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {!wa && <button className="btn" onClick={() => setWa(true)}>Copy for WhatsApp</button>}
            {b.caption && <button className="btn" onClick={() => copy(b.caption!, 'Caption notes')}>Copy caption notes</button>}
            {canEdit && <button className="btn" onClick={onEdit}>Edit</button>}
            {canEdit && (confirm
              ? <span className="row" style={{ gap: 8 }}><span className="small">Delete this brief?</span><button className="btn btn-danger" onClick={onDelete}>Delete</button><button className="btn-link small" onClick={() => setConfirm(false)}>Keep</button></span>
              : <button className="btn-link small" onClick={() => setConfirm(true)}>Delete</button>)}
          </div>
        </>
      )}
    </article>
  );
}

function BriefForm({ id, initial, clients, members, onSave, onCancel }: {
  id: string | null; initial: BriefFields; clients: Client[]; members: ReturnType<typeof useMembers>; onSave: (f: BriefFields) => Promise<void>; onCancel: () => void;
}) {
  const [b, setB] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [miss, setMiss] = useState<string[]>([]);
  const live = clients.filter((c) => !c.archived);
  const extraClient = b.client && !live.some((c) => c.name === b.client) ? b.client : '';
  const set = (patch: Partial<BriefFields>) => { setB({ ...b, ...patch }); setMiss([]); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const m = missingBriefFields(b);
    if (m.length) { setMiss(m); return; }
    setBusy(true); await onSave(b); setBusy(false);
  };
  return (
    <form className="card stack" onSubmit={(e) => void submit(e)}>
      <div className="row between"><h2 style={{ fontSize: 20 }}>{id ? 'Edit brief' : 'New brief'}</h2><button type="button" className="btn-link small" onClick={onCancel}>Cancel</button></div>
      {b.postCid && (
        <div className="notice row between" style={{ flexWrap: 'wrap' }}>
          <span>For the calendar post {b.postTitle ? `"${b.postTitle}"` : ''}</span>
          <button type="button" className="btn-link small" onClick={() => set({ postCid: undefined, postId: undefined, postTitle: undefined })}>Don't link it</button>
        </div>
      )}
      <div className="form-grid">
        <label className="field"><span>Client</span>
          <select className="input" value={b.client} onChange={(e) => { const c = live.find((x) => x.name === e.target.value); set({ client: e.target.value, clientSlug: c?.id ?? '' }); }}>
            <option value="">Pick a client</option>{live.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}{extraClient && <option value={extraClient}>{extraClient}</option>}
          </select>
        </label>
        <label className="field"><span>For</span>
          <select className="input" value={b.assignee} onChange={(e) => set({ assignee: e.target.value })}>
            <option value="">Pick a person</option>{members.map((m) => <option key={m.email} value={m.email}>{m.name || personName(m.email, members)}</option>)}
            {b.assignee && !members.some((m) => sameEmail(m.email, b.assignee)) && <option value={b.assignee}>{personName(b.assignee, members)}</option>}
          </select>
        </label>
        <label className="field"><span>Deadline</span><input className="input" type="date" value={b.deadline} onChange={(e) => set({ deadline: e.target.value })} /></label>
        <label className="field"><span>Priority</span><select className="input" value={b.priority} onChange={(e) => set({ priority: e.target.value as BriefFields['priority'] })}>{BRIEF_PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></label>
      </div>
      <label className="field"><span>Post title or theme</span><input className="input" value={b.title} onChange={(e) => set({ title: e.target.value })} placeholder="Classroom tour reel, week 3" /></label>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ fontWeight: 600, marginBottom: 6 }}>Format</legend>
        <div className="people-pick">{BRIEF_FORMATS.map((x) => <label key={x}><input type="radio" name="format" checked={b.format === x} onChange={() => set({ format: x })} />{x}</label>)}</div>
      </fieldset>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ fontWeight: 600, marginBottom: 6 }}>Platforms</legend>
        <div className="people-pick">{BRIEF_PLATFORMS.map((x) => <label key={x}><input type="checkbox" checked={b.platforms.includes(x)} onChange={() => set({ platforms: b.platforms.includes(x) ? b.platforms.filter((p) => p !== x) : [...b.platforms, x] })} />{x}</label>)}</div>
      </fieldset>
      <div className="form-grid">
        {BRIEF_TEXT_FIELDS.map((x) => (
          <label key={x.key} className="field" style={x.long ? { gridColumn: '1 / -1' } : undefined}><span>{x.label}</span>
            {x.long ? <textarea className="input" value={b[x.key] as string} onChange={(e) => set({ [x.key]: e.target.value })} /> : <input className="input" value={b[x.key] as string} placeholder={x.hint} onChange={(e) => set({ [x.key]: e.target.value })} />}
          </label>
        ))}
      </div>
      {miss.length > 0 && <div className="error" role="alert">Add the {miss.join(', ')} first.</div>}
      <div className="row"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : id ? 'Save brief' : 'Add brief'}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
