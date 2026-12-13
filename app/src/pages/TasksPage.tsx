import { useEffect, useMemo, useState, type DragEvent, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMember } from '../auth';
import { useClients, useMembers } from '../data/useCalendar';
import {
  addNote, addProspect, assigneesOf, clientKey, clientOf, clientOptions, createdMonth, createTask, deleteTask, GENERAL, isDoneInMonth,
  isDueThisWeek, isDueToday, isOverdue, PRIORITIES, priorityLabel, priorityRank, TASK_STATUSES, taskStatusLabel, todayStr, updateTask,
  watchProspects, watchTasks, type Prospect, type Task, type TaskInput, type TaskStatus,
} from '../data/tasks';
import { fmtDay, fmtWhen, initials, isNarrow, personName, sameEmail, textOn } from '../data/people';
import type { Member } from '../data/members';
import './calendar.css';
import './work.css';

type View = 'board' | 'list' | 'month';
type Quick = 'open' | 'overdue' | 'today' | 'week' | 'donemonth' | '';

const blank = (me: string): TaskInput => ({ title: '', client: '', assignees: me ? [me] : [], due: '', priority: 'medium', status: 'todo', desc: '', recurring: false });

export default function TasksPage() {
  const { member } = useMember();
  const myEmail = member.email;
  const canEdit = member.role === 'admin' || member.role === 'member';
  const members = useMembers();
  const { clients } = useClients();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [err, setErr] = useState('');
  const [toast, setToast] = useState('');
  const [params, setParams] = useSearchParams();

  useEffect(() => watchTasks(setTasks, (e) => setErr(e.message)), []);
  useEffect(() => watchProspects(setProspects, () => setProspects([])), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3500); return () => clearTimeout(t); }, [toast]);

  const [view, setView] = useState<View>('board');
  const [scope, setScope] = useState<'mine' | 'all'>(myEmail ? 'mine' : 'all');
  const [quick, setQuick] = useState<Quick>('open');
  const [f, setF] = useState({ client: params.get('client') ?? '', person: '', priority: '', q: '' });
  const [showFilters, setShowFilters] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'edit' | 'new'>('view');

  const cl = clients ?? [];
  const opts = useMemo(() => clientOptions(cl, prospects), [cl, prospects]);
  const people = useMemo(() => {
    const extra = new Set<string>();
    (tasks ?? []).forEach((t) => assigneesOf(t).forEach((e) => { if (!members.some((m) => sameEmail(m.email, e))) extra.add(e); }));
    return [...members.map((m) => ({ email: m.email, name: m.name || personName(m.email, members) })), ...[...extra].map((e) => ({ email: e, name: personName(e, members) }))];
  }, [members, tasks]);

  const mine = (t: Task) => assigneesOf(t).some((e) => sameEmail(e, myEmail));
  const pool = (tasks ?? []).filter((t) => scope === 'all' || mine(t));
  const today = todayStr();
  const ym = today.slice(0, 7);
  const quickTest: Record<Exclude<Quick, ''>, (t: Task) => boolean> = {
    open: (t) => t.status !== 'done', overdue: (t) => isOverdue(t, today), today: (t) => isDueToday(t, today),
    week: (t) => isDueThisWeek(t, today), donemonth: (t) => isDoneInMonth(t, ym),
  };
  const shown = pool.filter((t) =>
    (!quick || view === 'board' && quick === 'open' || quickTest[quick](t)) &&
    (!f.client || clientKey(t.client, cl, prospects) === f.client) &&
    (!f.person || assigneesOf(t).some((e) => sameEmail(e, f.person))) &&
    (!f.priority || t.priority === f.priority) &&
    (!f.q || `${t.title} ${t.desc}`.toLowerCase().includes(f.q.toLowerCase())));
  const sorted = [...shown].sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || (a.due || '9999').localeCompare(b.due || '9999'));
  const sel = (tasks ?? []).find((t) => t.id === selected) ?? null;

  const open = (id: string) => { setSelected(id); setMode('view'); };
  const close = () => { setSelected(null); setMode('view'); };
  const run = async (fn: () => Promise<string | null | void>, done?: (r: string | null | void) => string) => {
    setErr('');
    try { const r = await fn(); if (done) setToast(done(r)); return true; } catch (e) { setErr(e instanceof Error ? e.message : String(e)); return false; }
  };
  const nextNote = (d: string | null | void) => (d ? ` It repeats, so the next one is on ${fmtDay(d)}.` : '');
  const move = (t: Task, status: TaskStatus) => {
    if (t.status === status) return;
    void run(() => updateTask(myEmail, t, { status }), (d) => `Moved to ${taskStatusLabel(status)}.${nextNote(d)}`);
  };

  if (tasks === null) return <p className="muted">{err || 'Loading tasks…'}</p>;

  const stat = (k: Exclude<Quick, ''>, label: string, warn = false) => {
    const n = pool.filter(quickTest[k]).length;
    return <button className={`stat${warn && n ? ' warn' : ''}`} aria-pressed={quick === k} onClick={() => setQuick(quick === k ? '' : k)}><b>{n}</b><span>{label}</span></button>;
  };

  const card = (t: Task, draggable: boolean) => {
    const c = clientOf(t.client, cl, prospects);
    const late = isOverdue(t, today);
    const pr = PRIORITIES.find((p) => p.value === t.priority);
    return (
      <button key={t.id} className="board-card task-card" aria-pressed={selected === t.id} onClick={() => open(t.id)}
        draggable={draggable && canEdit} onDragStart={(e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; }}>
        <span className="t">{t.title || 'Untitled task'}</span>
        <span className="row small" style={{ flexWrap: 'wrap' }}>
          {c && <span className="tag">{c.name}</span>}
          {pr && t.priority !== 'medium' && <span className="row" style={{ gap: 4 }}><i className="dot" style={{ background: pr.color }} />{pr.label}</span>}
          {t.recurring && <span className="tag">Repeats daily</span>}
        </span>
        <span className="row between" style={{ width: '100%' }}>
          <span className={`due${late ? ' late' : ''}`}>{t.due ? `${late ? 'Was due' : 'Due'} ${fmtDay(t.due)}` : 'No due date'}</span>
          <Who emails={assigneesOf(t)} members={members} />
        </span>
      </button>
    );
  };

  return (
    <>
      <div className="work-head">
        <div><h1>Tasks</h1><p className="muted" style={{ margin: '4px 0 0' }}>{scope === 'mine' ? `Tasks for ${member.name || 'you'}` : 'Everyone\'s tasks'}</p></div>
        {canEdit && <button className="btn btn-primary" onClick={() => { setSelected(null); setMode('new'); }}>New task</button>}
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {toast && <div className="notice" role="status">{toast}</div>}

      <div className="stats" aria-label="Quick filters">
        {stat('open', 'Open')}{stat('overdue', 'Overdue', true)}{stat('today', 'Due today')}{stat('week', 'Due this week')}{stat('donemonth', 'Done this month')}
      </div>

      <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="tabs" role="tablist" aria-label="View">
          {(['board', 'list', 'month'] as View[]).map((v) => <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}>{{ board: 'Board', list: 'List', month: 'Month' }[v]}</button>)}
        </div>
        <div className="seg" aria-label="Whose tasks">
          <button aria-pressed={scope === 'mine'} disabled={!myEmail} title={myEmail ? '' : 'Pick who you are at the bottom of the menu first'} onClick={() => setScope('mine')}>Mine</button>
          <button aria-pressed={scope === 'all'} onClick={() => setScope('all')}>Everyone</button>
        </div>
      </div>

      {view !== 'month' && (
        <>
          <button className="btn mobile-only mobile-full" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{showFilters ? 'Hide filters' : 'Filter'}</button>
          <div className={`filters${showFilters ? ' open' : ''}`}>
            <select className="input" aria-label="Client" value={f.client} onChange={(e) => { setF({ ...f, client: e.target.value }); setParams(e.target.value ? { client: e.target.value } : {}); }}>
              <option value="">All clients</option><option value={GENERAL}>Agency</option>
              {opts.map((o) => <option key={o.id} value={o.id}>{o.name}{o.prospect ? ' (new)' : ''}</option>)}
            </select>
            <select className="input" aria-label="Person" value={f.person} onChange={(e) => setF({ ...f, person: e.target.value })}>
              <option value="">Anyone</option>{people.map((p) => <option key={p.email} value={p.email}>{p.name}</option>)}
            </select>
            <select className="input" aria-label="Priority" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>
              <option value="">Any priority</option>{PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
            <input className="input" type="search" placeholder="Search tasks" aria-label="Search tasks" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          </div>
        </>
      )}

      <div className="cal-body">
        <div className="cal-main">
          {view === 'board' && (
            <div className="board four">
              {TASK_STATUSES.map((s) => {
                const col = sorted.filter((t) => t.status === s.value || (s.value === 'todo' && !TASK_STATUSES.some((x) => x.value === t.status)));
                const list = s.value === 'done' && quick === 'open' ? col.filter((t) => isDoneInMonth(t, ym)) : col;
                return (
                  <section key={s.value} className="board-col" aria-label={s.label}
                    onDragOver={(e: DragEvent) => { e.preventDefault(); e.currentTarget.classList.add('drop'); }}
                    onDragLeave={(e) => e.currentTarget.classList.remove('drop')}
                    onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove('drop'); const t = tasks.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (t) move(t, s.value); }}>
                    <h3><span className="row" style={{ gap: 6 }}><i className="dot" style={{ background: s.color, outline: '1px solid #0d1b3d22' }} />{s.label}</span><span className="muted">{list.length}</span></h3>
                    {s.value === 'done' && quick === 'open' && <div className="small muted" style={{ padding: '0 6px' }}>Done this month</div>}
                    {list.map((t) => card(t, true))}
                    {!list.length && <div className="empty-col">Nothing here</div>}
                  </section>
                );
              })}
            </div>
          )}

          {view === 'list' && (
            <div className="card" style={{ padding: 8 }}>
              <div className="table-wrap">
                <table className="list list-table stack-on-phone">
                  <thead><tr><th>Task</th><th>Client</th><th>Who</th><th>Due</th><th>Priority</th><th>Status</th></tr></thead>
                  <tbody>
                    {sorted.map((t) => {
                      const st = TASK_STATUSES.find((s) => s.value === t.status) ?? TASK_STATUSES[0]!;
                      const late = isOverdue(t, today);
                      return (
                        <tr key={t.id} className="pick" aria-selected={selected === t.id} onClick={() => open(t.id)}>
                          <td style={{ fontWeight: 600 }}><button className="btn-link" style={{ fontWeight: 600, textAlign: 'left' }} onClick={(e) => { e.stopPropagation(); open(t.id); }}>{t.title || 'Untitled task'}</button>{t.recurring && <span className="small muted"> · repeats</span>}</td>
                          <td data-label="Client">{clientOf(t.client, cl, prospects)?.name ?? '—'}</td>
                          <td data-label="Who">{assigneesOf(t).map((e) => personName(e, members)).join(', ') || '—'}</td>
                          <td data-label="Due"><span className={`due${late ? ' late' : ''}`}>{t.due ? fmtDay(t.due) : '—'}</span></td>
                          <td data-label="Priority">{priorityLabel(t.priority)}</td>
                          <td data-label="Status"><span className="pill" style={{ background: st.color, color: textOn(st.color) }}>{st.label}</span></td>
                        </tr>
                      );
                    })}
                    {!sorted.length && <tr><td colSpan={6} className="muted">No tasks match.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {view === 'month' && <MonthView tasks={pool} members={members} />}
        </div>

        {(sel || mode === 'new') && <div className="sheet-backdrop mobile-only" onClick={close} aria-hidden="true" />}
        <aside className={`cal-side${sel || mode === 'new' ? ' has-post' : ''}`} aria-label="Selected task">
          {mode === 'new' ? (
            <TaskForm title="New task" initial={blank(myEmail)} opts={opts} people={people} onCancel={close}
              onAddClient={(name) => addProspect(myEmail, name, opts.flatMap((o) => [o.id, o.name]))}
              onSave={async (input) => { const ok = await run(() => createTask(myEmail, input), (d) => `Task added.${nextNote(d)}`); if (ok) close(); }} />
          ) : sel ? (
            mode === 'edit' ? (
              <TaskForm title="Edit task" initial={{ title: sel.title, client: sel.client, assignees: assigneesOf(sel), due: sel.due, priority: sel.priority, status: sel.status, desc: sel.desc ?? '', recurring: !!sel.recurring }}
                opts={opts} people={people} onCancel={() => setMode('view')}
                onAddClient={(name) => addProspect(myEmail, name, opts.flatMap((o) => [o.id, o.name]))}
                onSave={async (input) => { const ok = await run(() => updateTask(myEmail, sel, input), (d) => `Saved.${nextNote(d)}`); if (ok) setMode('view'); }} />
            ) : (
              <TaskView task={sel} canEdit={canEdit} members={members} clientName={clientOf(sel.client, cl, prospects)?.name}
                onClose={close} onEdit={() => setMode('edit')} onMove={(s) => move(sel, s)}
                onNote={(text) => run(() => addNote(myEmail, sel.id, text))}
                onDelete={async () => { const ok = await run(() => deleteTask(sel.id), () => 'Task deleted.'); if (ok) close(); }} />
            )
          ) : (
            <div className="panel muted desktop-only">Pick a task to see its details and notes.{scope === 'mine' && !pool.length && ' Nothing is assigned to you yet.'}</div>
          )}
        </aside>
      </div>
    </>
  );
}

function Who({ emails, members }: { emails: string[]; members: Member[] }) {
  if (!emails.length) return <span className="small muted">No one yet</span>;
  const names = emails.map((e) => personName(e, members));
  return <span className="who" title={names.join(', ')} aria-label={names.join(', ')}>{names.slice(0, 3).map((n, i) => <span key={i} className="av">{initials(n)}</span>)}{names.length > 3 && <span className="av">+{names.length - 3}</span>}</span>;
}

function TaskView({ task, canEdit, members, clientName, onClose, onEdit, onMove, onNote, onDelete }: {
  task: Task; canEdit: boolean; members: Member[]; clientName?: string; onClose: () => void; onEdit: () => void;
  onMove: (s: TaskStatus) => void; onNote: (text: string) => Promise<boolean>; onDelete: () => void;
}) {
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  useEffect(() => { setNote(''); setConfirm(false); }, [task.id]);
  const late = isOverdue(task);
  const notes = [...(task.notes ?? [])].sort((a, b) => (a.ts || '').localeCompare(b.ts || ''));
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setSending(true);
    if (await onNote(note)) setNote('');
    setSending(false);
  };
  return (
    <div className="panel">
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <h2 style={{ overflowWrap: 'anywhere' }}>{task.title || 'Untitled task'}</h2>
        <button className="btn-link small" onClick={onClose}>Close</button>
      </div>
      <dl className="form-grid" style={{ margin: 0 }}>
        <div><dt className="sec-label">Client</dt><dd style={{ margin: 0 }}>{clientName ?? 'None'}</dd></div>
        <div><dt className="sec-label">Due</dt><dd style={{ margin: 0 }} className={late ? 'due late' : ''}>{task.due ? fmtDay(task.due) : 'No date'}{late ? ', overdue' : ''}</dd></div>
        <div><dt className="sec-label">Priority</dt><dd style={{ margin: 0 }}>{priorityLabel(task.priority)}</dd></div>
        <div><dt className="sec-label">Who</dt><dd style={{ margin: 0 }}>{assigneesOf(task).map((e) => personName(e, members)).join(', ') || 'No one yet'}</dd></div>
      </dl>
      {task.recurring && <p className="small" style={{ margin: 0 }}>Repeats daily. Marking it done adds the next day's copy.</p>}
      {canEdit ? (
        <label className="field"><span>Status</span>
          <select className="input" value={task.status} onChange={(e) => onMove(e.target.value as TaskStatus)}>{TASK_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
        </label>
      ) : <div><div className="sec-label">Status</div>{taskStatusLabel(task.status)}</div>}
      {task.desc && <div><div className="sec-label">Details</div><div className="prose">{task.desc}</div></div>}
      <div>
        <div className="sec-label">Notes</div>
        <div className="notes">
          {notes.map((n, i) => <div key={i} className="note"><div className="small muted">{personName(n.author, members) || 'Someone'} · {fmtWhen(n.ts)}</div><div className="prose">{n.text}</div></div>)}
          {!notes.length && <div className="small muted">No notes yet.</div>}
        </div>
      </div>
      {canEdit && (
        <form className="stack" style={{ gap: 8 }} onSubmit={(e) => void send(e)}>
          <label className="field"><span className="sr-only">Add a note</span><textarea className="input" style={{ minHeight: 64 }} placeholder="Add a note" value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <div><button className="btn" disabled={sending || !note.trim()}>{sending ? 'Adding…' : 'Add note'}</button></div>
        </form>
      )}
      {canEdit && (
        <div className="row between" style={{ flexWrap: 'wrap' }}>
          <button className="btn" onClick={onEdit}>Edit task</button>
          {confirm ? (
            <span className="row" style={{ gap: 8 }}><span className="small">Delete for everyone?</span><button className="btn btn-danger" onClick={onDelete}>Delete</button><button className="btn-link small" onClick={() => setConfirm(false)}>Keep</button></span>
          ) : <button className="btn-link small" onClick={() => setConfirm(true)}>Delete task</button>}
        </div>
      )}
    </div>
  );
}

function TaskForm({ title, initial, opts, people, onSave, onCancel, onAddClient }: {
  title: string; initial: TaskInput; opts: ReturnType<typeof clientOptions>; people: { email: string; name: string }[];
  onSave: (t: TaskInput) => Promise<void>; onCancel: () => void; onAddClient: (name: string) => Promise<string>;
}) {
  const [t, setT] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [newClient, setNewClient] = useState<string | null>(null);
  const [clientErr, setClientErr] = useState('');
  const [titleErr, setTitleErr] = useState(false);
  const known = new Set(people.map((p) => p.email.toLowerCase()));
  const shownPeople = [...people, ...t.assignees.filter((e) => !known.has(e.toLowerCase())).map((e) => ({ email: e, name: e }))];
  const toggle = (email: string) => setT({ ...t, assignees: t.assignees.some((e) => sameEmail(e, email)) ? t.assignees.filter((e) => !sameEmail(e, email)) : [...t.assignees, email] });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!t.title.trim()) { setTitleErr(true); return; }
    setBusy(true); await onSave(t); setBusy(false);
  };
  const addClient = async () => {
    setClientErr('');
    try { const id = await onAddClient(newClient ?? ''); setT({ ...t, client: id }); setNewClient(null); } catch (e) { setClientErr(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <form className="panel" onSubmit={(e) => void submit(e)}>
      <div className="row between"><h2>{title}</h2><button type="button" className="btn-link small" onClick={onCancel}>Cancel</button></div>
      <label className="field"><span>What needs doing</span><input className="input" value={t.title} onChange={(e) => { setT({ ...t, title: e.target.value }); setTitleErr(false); }} aria-invalid={titleErr} autoFocus={!isNarrow()} />{titleErr && <span className="small" style={{ color: '#c2391f' }}>Add a title first.</span>}</label>
      <label className="field"><span>Client</span>
        <select className="input" value={t.client} onChange={(e) => { if (e.target.value === '__new') setNewClient(''); else setT({ ...t, client: e.target.value }); }}>
          <option value="">None</option><option value={GENERAL}>Agency</option>
          {opts.map((o) => <option key={o.id} value={o.id}>{o.name}{o.prospect ? ' (new)' : ''}</option>)}
          {!opts.some((o) => o.id === t.client) && t.client && t.client !== GENERAL && <option value={t.client}>{t.client}</option>}
          <option value="__new">Add a new client…</option>
        </select>
      </label>
      {newClient !== null && (
        <div className="stack" style={{ gap: 8, background: 'var(--cloud)', padding: 12, borderRadius: 12 }}>
          <label className="field"><span>New client's name</span><input className="input" value={newClient} onChange={(e) => setNewClient(e.target.value)} /></label>
          <span className="small muted">For a client without a calendar yet. It shows on the old Tasks page too.</span>
          {clientErr && <span className="small" style={{ color: '#c2391f' }}>{clientErr}</span>}
          <div className="row"><button type="button" className="btn" onClick={() => void addClient()}>Add client</button><button type="button" className="btn-link small" onClick={() => setNewClient(null)}>Cancel</button></div>
        </div>
      )}
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ fontWeight: 600, marginBottom: 6 }}>Who's on it</legend>
        <div className="people-pick">
          {shownPeople.map((p) => <label key={p.email}><input type="checkbox" checked={t.assignees.some((e) => sameEmail(e, p.email))} onChange={() => toggle(p.email)} />{p.name}</label>)}
          {!shownPeople.length && <span className="small muted">Add people under Team and access.</span>}
        </div>
      </fieldset>
      <div className="form-grid">
        <label className="field"><span>Due</span><input className="input" type="date" value={t.due} onChange={(e) => setT({ ...t, due: e.target.value })} /></label>
        <label className="field"><span>Priority</span><select className="input" value={t.priority} onChange={(e) => setT({ ...t, priority: e.target.value as TaskInput['priority'] })}>{PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label>
        <label className="field"><span>Status</span><select className="input" value={t.status} onChange={(e) => setT({ ...t, status: e.target.value as TaskStatus })}>{TASK_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
      </div>
      <label className="field"><span>Details</span><textarea className="input" value={t.desc} onChange={(e) => setT({ ...t, desc: e.target.value })} /></label>
      <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={t.recurring} onChange={(e) => setT({ ...t, recurring: e.target.checked })} />Repeats daily</label>
      <div className="row"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save task'}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function MonthView({ tasks, members }: { tasks: Task[]; members: Member[] }) {
  const [cursor, setCursor] = useState(() => todayStr().slice(0, 7));
  const [y, m] = cursor.split('-').map(Number) as [number, number];
  const label = new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const shift = (d: number) => { const dt = new Date(y, m - 1 + d, 1); setCursor(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`); };
  const byDay = new Map<string, number>();
  tasks.forEach((t) => { if (isDoneInMonth(t, cursor)) { const k = String(t.completedAt).slice(0, 10); byDay.set(k, (byDay.get(k) ?? 0) + 1); } });
  const max = Math.max(1, ...byDay.values());
  const level = (n: number) => (!n ? 0 : n / max > 0.75 ? 4 : n / max > 0.5 ? 3 : n / max > 0.25 ? 2 : 1);
  const days = new Date(y, m, 0).getDate();
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const today = todayStr();
  const done = [...byDay.values()].reduce((a, b) => a + b, 0);
  const created = tasks.filter((t) => createdMonth(t) === cursor).length;
  const overdue = tasks.filter((t) => isOverdue(t, today)).length;
  const rate = created ? Math.round((done / created) * 100) : done ? 100 : 0;
  const credit = new Map<string, number>();
  tasks.forEach((t) => { if (isDoneInMonth(t, cursor)) new Set(assigneesOf(t).map((e) => e.toLowerCase())).forEach((e) => credit.set(e, (credit.get(e) ?? 0) + 1)); });
  const board = [...credit.entries()].sort((a, b) => b[1] - a[1]);
  return (
    <div className="stack">
      <div className="row between"><button className="btn" onClick={() => shift(-1)} aria-label="Previous month">‹</button><h2 style={{ fontSize: 20 }}>{label}</h2><button className="btn" onClick={() => shift(1)} aria-label="Next month">›</button></div>
      <div className="stats">
        <div className="stat"><b>{created}</b><span>Added</span></div>
        <div className="stat"><b>{done}</b><span>Done</span></div>
        <div className={`stat${overdue ? ' warn' : ''}`}><b>{overdue}</b><span>Overdue now</span></div>
        <div className="stat"><b>{rate}%</b><span>Done vs added</span></div>
      </div>
      <section className="card stack">
        <h3 style={{ fontSize: 16, fontWeight: 600 }}>Tasks done each day</h3>
        <div className="heat" role="grid" aria-label={`Tasks done each day in ${label}`}>
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="dow">{d}</div>)}
          {Array.from({ length: lead }, (_, i) => <div key={`o${i}`} className="d out" />)}
          {Array.from({ length: days }, (_, i) => {
            const k = `${cursor}-${String(i + 1).padStart(2, '0')}`;
            const n = byDay.get(k) ?? 0;
            return <div key={k} className={`d l${level(n)}${k === today ? ' today' : ''}`} title={`${n} done`}><span>{i + 1}</span>{n > 0 && <b>{n}</b>}</div>;
          })}
        </div>
      </section>
      <section className="card stack">
        <h3 style={{ fontSize: 16, fontWeight: 600 }}>Who finished most</h3>
        {board.length ? (
          <div className="lb">
            {board.map(([email, n], i) => (
              <div key={email} className="lb-row"><span className="muted">{i + 1}</span><span>{personName(email, members)}</span><span className="lb-bar"><span style={{ width: `${Math.round((n / board[0]![1]) * 100)}%` }} /></span><b>{n}</b></div>
            ))}
          </div>
        ) : <p className="muted" style={{ margin: 0 }}>No tasks with people on them were done this month.</p>}
        <p className="small muted" style={{ margin: 0 }}>Everyone on a task gets credit when it's done.</p>
      </section>
      <p className="small muted" style={{ margin: 0 }}>Counts follow Mine or Everyone above.</p>
    </div>
  );
}
