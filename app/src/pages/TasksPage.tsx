import { useCallback, useEffect, useMemo, useState, type DragEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMember } from '../auth';
import { useClients, useMembers } from '../data/useCalendar';
import {
  addNote, addProspect, assigneesOf, clientKey, clientOf, clientOptions, createdMonth, createTask, deleteTask, isDoneInMonth,
  isDueThisWeek, isDueToday, isOverdue, PRIORITIES, priorityRank, TASK_STATUSES, taskStatusLabel, todayStr, updateTask,
  watchProspects, watchTasks, type Prospect, type Task, type TaskInput, type TaskStatus,
} from '../data/tasks';
import { fmtDay, fmtWhen, initials, personName, sameEmail } from '../data/people';
import { DueChip, PriorityBadge, StagePill, TaskClient, taskTone, type TaskClientInfo } from '../components/TaskBadges';
import type { Member } from '../data/members';
import Modal from '../components/Modal';
import TaskForm from '../components/TaskForm';
import { LeaveClash } from '../components/LeaveParts';
import ImportTasks from '../components/ImportTasks';
import TaskSource from '../components/TaskSource';
import { RecentActivity, TaskHistory } from '../components/TaskActivity';
import './calendar.css';
import './work.css';

type View = 'board' | 'list' | 'month' | 'activity';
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
  const asked = params.get('quick');
  const [quick, setQuick] = useState<Quick>(asked === 'overdue' || asked === 'today' || asked === 'week' ? asked : 'open');
  const [f, setF] = useState({ client: params.get('client') ?? '', person: '', priority: '', q: '' });
  const [showFilters, setShowFilters] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'edit' | 'new'>('view');
  const [importing, setImporting] = useState(false);

  // Opened from a calendar post: /tasks?task=<id> shows that task straight away.
  const askedTask = params.get('task');
  useEffect(() => {
    if (!askedTask || !tasks) return;
    if (tasks.some((t) => t.id === askedTask)) { setSelected(askedTask); setMode('view'); }
    const next = new URLSearchParams(params); next.delete('task'); setParams(next, { replace: true });
  }, [askedTask, tasks, params, setParams]);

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
  const notClient = pool.filter((t) =>
    (!quick || view === 'board' && quick === 'open' && (t.status !== 'done' || isDoneInMonth(t, ym)) || quickTest[quick](t)) &&
    (!f.person || assigneesOf(t).some((e) => sameEmail(e, f.person))) &&
    (!f.priority || t.priority === f.priority) &&
    (!f.q || `${t.title} ${t.desc}`.toLowerCase().includes(f.q.toLowerCase())));
  const NONE = '__none';
  const shown = notClient.filter((t) => !f.client || (f.client === NONE ? !t.client : clientKey(t.client, cl, prospects) === f.client));
  // One button per client that has tasks in view, busiest first, so a client's work is one tap away.
  const chipMap = new Map<string, { info: TaskClientInfo | null; n: number }>();
  for (const t of notClient) {
    const info = clientOf(t.client, cl, prospects);
    const k = info?.key ?? NONE;
    const e = chipMap.get(k); if (e) e.n++; else chipMap.set(k, { info, n: 1 });
  }
  const clientChips = [...chipMap.entries()].sort((a, b) => b[1].n - a[1].n || (a[1].info?.name ?? '~').localeCompare(b[1].info?.name ?? '~'));
  const pickClient = (k: string) => { setF({ ...f, client: k }); setParams(k && k !== NONE ? { client: k } : {}); };
  const sorted = [...shown].sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || (a.due || '9999').localeCompare(b.due || '9999'));
  const sel = (tasks ?? []).find((t) => t.id === selected) ?? null;

  const open = (id: string) => { setSelected(id); setMode('view'); };
  const close = useCallback(() => { setSelected(null); setMode('view'); }, []);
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
    const done = t.status === 'done';
    return (
      <button key={t.id} className={`board-card task-card ${taskTone(t, today)}`} aria-pressed={selected === t.id} onClick={() => open(t.id)}
        draggable={draggable && canEdit} onDragStart={(e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; }}>
        <span className="row between task-card-top"><TaskClient client={c} wide={2} /><PriorityBadge priority={t.priority} quiet={done} /></span>
        <span className="t">{t.title || 'Untitled task'}</span>
        <span className="row small" style={{ flexWrap: 'wrap' }}>
          {t.recurring && <span className="tag">Repeats daily</span>}
          {t.postCid && <span className="tag">{t.shootDate ? 'Shoot day' : 'Calendar post'}</span>}
        </span>
        <span className="row between" style={{ width: '100%' }}>
          {done ? <span className="due">{t.due ? `Was due ${fmtDay(t.due)}` : 'No due date'}</span> : <DueChip task={t} today={today} />}
          <Who emails={assigneesOf(t)} members={members} />
        </span>
      </button>
    );
  };

  return (
    <>
      <div className="work-head">
        <div><h1>Tasks</h1><p className="muted" style={{ margin: '4px 0 0' }}>{scope === 'mine' ? `Tasks for ${member.name || 'you'}` : 'Everyone\'s tasks'}</p></div>
        {canEdit && <div className="row" style={{ gap: 8 }}>
          <button className="btn" onClick={() => setImporting(true)}>Import tasks</button>
          <button className="btn btn-primary" onClick={() => { setSelected(null); setMode('new'); }}>New task</button>
        </div>}
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {toast && <div className="notice" role="status">{toast}</div>}

      <div className="stats" aria-label="Quick filters">
        {stat('open', 'Open')}{stat('overdue', 'Overdue', true)}{stat('today', 'Due today')}{stat('week', 'Due this week')}{stat('donemonth', 'Done this month')}
      </div>

      <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="tabs" role="tablist" aria-label="View">
          {(['board', 'list', 'month', 'activity'] as View[]).map((v) => <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}>{{ board: 'Board', list: 'List', month: 'Month', activity: 'Activity' }[v]}</button>)}
        </div>
        {view !== 'activity' && <div className="seg" aria-label="Whose tasks">
          <button aria-pressed={scope === 'mine'} disabled={!myEmail} title={myEmail ? '' : 'Pick who you are at the bottom of the menu first'} onClick={() => setScope('mine')}>Mine</button>
          <button aria-pressed={scope === 'all'} onClick={() => setScope('all')}>Everyone</button>
        </div>}
      </div>

      {view !== 'month' && view !== 'activity' && (
        <>
          <button className="btn mobile-only mobile-full" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{showFilters ? 'Hide filters' : 'Filter'}</button>
          {clientChips.length > 1 || f.client ? (
            <div className="client-chips" role="group" aria-label="Show one client's tasks">
              <button className="client-chip all" aria-pressed={!f.client} onClick={() => pickClient('')}>All clients <b>{notClient.length}</b></button>
              {clientChips.map(([k, { info, n }]) => (
                <button key={k} className="client-chip" aria-pressed={f.client === k} onClick={() => pickClient(f.client === k ? '' : k)}>
                  <TaskClient client={info} size={20} /><b>{n}</b>
                </button>
              ))}
              {f.client && !clientChips.some(([k]) => k === f.client) && (
                <span className="client-chip" aria-pressed="true" role="note"><TaskClient client={f.client === NONE ? null : clientOf(f.client, cl, prospects)} size={20} /><b>0</b></span>
              )}
            </div>
          ) : null}
          <div className={`filters${showFilters ? ' open' : ''}`}>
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

      <div className="work-body">
        <div className="cal-main" style={{ flexBasis: '100%' }}>
          {view === 'board' && (
            <div className="board four">
              {TASK_STATUSES.map((s) => {
                const col = sorted.filter((t) => t.status === s.value || (s.value === 'todo' && !TASK_STATUSES.some((x) => x.value === t.status)));
                const list = s.value === 'done' && quick === 'open' ? col.filter((t) => isDoneInMonth(t, ym)) : col;
                return (
                  <section key={s.value} className={`board-col task-col col-${s.value}`} aria-label={s.label}
                    onDragOver={(e: DragEvent) => { e.preventDefault(); e.currentTarget.classList.add('drop'); }}
                    onDragLeave={(e) => e.currentTarget.classList.remove('drop')}
                    onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove('drop'); const t = tasks.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (t) move(t, s.value); }}>
                    <h3><span className="row" style={{ gap: 6 }}><i className="dot" style={{ background: s.color }} />{s.label}</span><span className="col-count">{list.length}</span></h3>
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
                      return (
                        <tr key={t.id} className={`pick task-row ${taskTone(t, today)}`} aria-selected={selected === t.id} onClick={() => open(t.id)}>
                          <td style={{ fontWeight: 600 }}><button className="btn-link" style={{ fontWeight: 600, textAlign: 'left' }} onClick={(e) => { e.stopPropagation(); open(t.id); }}>{t.title || 'Untitled task'}</button>{t.recurring && <span className="small muted"> · repeats</span>}</td>
                          <td data-label="Client"><TaskClient client={clientOf(t.client, cl, prospects)} /></td>
                          <td data-label="Who">{assigneesOf(t).map((e) => personName(e, members)).join(', ') || '—'}</td>
                          <td data-label="Due">{t.status === 'done' ? <span className="due">{t.due ? fmtDay(t.due) : '—'}</span> : <DueChip task={t} today={today} short />}</td>
                          <td data-label="Priority"><PriorityBadge priority={t.priority} quiet={t.status === 'done'} /></td>
                          <td data-label="Status"><StagePill status={t.status} /></td>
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

          {view === 'activity' && (
            <RecentActivity members={members} clientName={(id) => clientOf(id, cl, prospects)}
              isLive={(id) => tasks.some((t) => t.id === id)} onOpen={open} />
          )}
        </div>

        {importing && (
          <Modal title="Import tasks" onClose={() => setImporting(false)}>
            <ImportTasks me={myEmail} opts={opts} tasks={tasks ?? []} members={members} people={people}
              onCancel={() => setImporting(false)}
              onDone={(n) => { setImporting(false); setScope('all'); setToast(`${n === 1 ? '1 task' : `${n} tasks`} added.`); }} />
          </Modal>
        )}

        {(sel || mode === 'new') && (
          <Modal title={mode === 'new' ? 'New task' : mode === 'edit' ? 'Edit task' : sel?.title || 'Untitled task'} onClose={close} wide={mode === 'view' && !!sel?.postCid}>
          {err && <div className="error" role="alert" style={{ marginBottom: 8 }}>{err}</div>}
          {mode === 'new' ? (
            <TaskForm initial={blank(myEmail)} opts={opts} people={people} onCancel={close}
              onAddClient={(name) => addProspect(myEmail, name, opts.flatMap((o) => [o.id, o.name]))}
              clash={(due, who) => <LeaveClash day={due} emails={who} members={members} what="on the due date" />}
              onSave={async (input) => { const ok = await run(() => createTask(myEmail, input), (d) => `Task added.${nextNote(d)}`); if (ok) close(); }} />
          ) : sel ? (
            mode === 'edit' ? (
              <TaskForm initial={{ title: sel.title, client: sel.client, assignees: assigneesOf(sel), due: sel.due, priority: sel.priority, status: sel.status, desc: sel.desc ?? '', recurring: !!sel.recurring,
                postCid: sel.postCid, postId: sel.postId, postTitle: sel.postTitle, shootDate: sel.shootDate }}
                opts={opts} people={people} onCancel={() => setMode('view')}
                onAddClient={(name) => addProspect(myEmail, name, opts.flatMap((o) => [o.id, o.name]))}
                clash={(due, who) => <LeaveClash day={due} emails={who} members={members} what="on the due date" />}
                onSave={async (input) => { const ok = await run(() => updateTask(myEmail, sel, input), (d) => `Saved.${nextNote(d)}`); if (ok) setMode('view'); }} />
            ) : (
              <TaskView task={sel} canEdit={canEdit} members={members} client={clientOf(sel.client, cl, prospects)} clientSlug={clientOf(sel.client, cl, prospects)?.key}
                clientName={(id) => clientOf(id, cl, prospects)}
                onEdit={() => setMode('edit')} onMove={(s) => move(sel, s)}
                onNote={(text) => run(() => addNote(myEmail, sel, text))}
                onDelete={async () => { const ok = await run(() => deleteTask(myEmail, sel), () => 'Task deleted.'); if (ok) close(); }} />
            )
          ) : null}
          </Modal>
        )}
      </div>
    </>
  );
}

function Who({ emails, members }: { emails: string[]; members: Member[] }) {
  if (!emails.length) return <span className="small muted">No one yet</span>;
  const names = emails.map((e) => personName(e, members));
  return <span className="who" title={names.join(', ')} aria-label={names.join(', ')}>{names.slice(0, 3).map((n, i) => <span key={i} className="av">{initials(n)}</span>)}{names.length > 3 && <span className="av">+{names.length - 3}</span>}</span>;
}

function TaskView({ task, canEdit, members, client, clientSlug, clientName, onEdit, onMove, onNote, onDelete }: {
  task: Task; canEdit: boolean; members: Member[]; client: TaskClientInfo | null; clientSlug?: string; clientName: (id: string) => TaskClientInfo | null; onEdit: () => void;
  onMove: (s: TaskStatus) => void; onNote: (text: string) => Promise<boolean>; onDelete: () => void;
}) {
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  useEffect(() => { setNote(''); setConfirm(false); }, [task.id]);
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
      <dl className="form-grid" style={{ margin: 0 }}>
        <div><dt className="sec-label">Client</dt><dd style={{ margin: 0 }}><TaskClient client={client} size={24} /></dd></div>
        <div><dt className="sec-label">Due</dt><dd style={{ margin: 0 }}>{task.status === 'done' ? (task.due ? fmtDay(task.due) : 'No date') : <DueChip task={task} />}</dd></div>
        <div><dt className="sec-label">Priority</dt><dd style={{ margin: 0 }}><PriorityBadge priority={task.priority} /></dd></div>
        <div><dt className="sec-label">Who</dt><dd style={{ margin: 0 }}>{assigneesOf(task).map((e) => personName(e, members)).join(', ') || 'No one yet'}</dd></div>
      </dl>
      {task.status !== 'done' && <LeaveClash day={task.due} emails={assigneesOf(task)} members={members} what="on the due date" />}
      {task.postCid && (
        <div className="small">
          {clientSlug ? (
            <Link className="tag tag-link" to={`/clients/${clientSlug}/${task.postCid}${task.postId ? `?post=${task.postId}` : ''}`}>
              {task.shootDate ? `From the shoot day on ${fmtDay(task.shootDate)}` : 'From the calendar post'}{task.postTitle ? `: ${task.postTitle}` : ''}
            </Link>
          ) : <span className="tag">{task.shootDate ? 'From a shoot day' : 'From a calendar post'}{task.postTitle ? `: ${task.postTitle}` : ''}</span>}
        </div>
      )}
      {task.recurring && <p className="small" style={{ margin: 0 }}>Repeats daily. Marking it done adds the next day's copy.</p>}
      {canEdit ? (
        <label className="field"><span className="row" style={{ gap: 8 }}>Status <StagePill status={task.status} /></span>
          <select className="input" value={task.status} onChange={(e) => onMove(e.target.value as TaskStatus)}>{TASK_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
        </label>
      ) : <div><div className="sec-label">Status</div><StagePill status={task.status} /></div>}
      {task.desc && <div><div className="sec-label">Details</div><div className="prose">{task.desc}</div></div>}
      <TaskSource task={task} members={members} />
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
      <TaskHistory task={task} members={members} clientName={clientName} />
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
