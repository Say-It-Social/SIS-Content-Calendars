import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { activityTime, watchRecentTaskActivity, watchTaskActivity, type TaskActivity, type TaskChange } from '../data/activity';
import { priorityLabel, taskStatusLabel, type Task } from '../data/tasks';
import { fmtDay, initials, personName } from '../data/people';
import type { Member } from '../data/members';
import { TaskClient, type TaskClientInfo } from './TaskBadges';

/** The log started recording task changes on this day; anything earlier shows only who added the task. */
export const LOG_STARTED = '31 Dec 2026';

type ClientName = (id: string) => TaskClientInfo | null;

const timeOf = (ms: number) => new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function dayLabel(ms: number) {
  const k = dayKey(ms);
  const now = Date.now();
  if (k === dayKey(now)) return 'Today';
  if (k === dayKey(now - 86400000)) return 'Yesterday';
  return new Date(ms).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
}
const whenFull = (ms: number) => `${dayLabel(ms)}, ${timeOf(ms)}`;

/** One changed field in plain words, with names in place of emails and client ids. */
export function changeText(c: TaskChange, members: Member[], clientName: ClientName): string {
  const who = (list: string) => list.split(',').filter(Boolean);
  switch (c.field) {
    case 'title': return `renamed it from “${c.from || 'Untitled'}” to “${c.to || 'Untitled'}”`;
    case 'client': return `client ${clientName(c.from)?.name ?? 'none'} → ${clientName(c.to)?.name ?? 'none'}`;
    case 'assignees': {
      const before = who(c.from), after = who(c.to);
      const added = after.filter((e) => !before.includes(e)).map((e) => personName(e, members));
      const removed = before.filter((e) => !after.includes(e)).map((e) => personName(e, members));
      const parts = [added.length ? `added ${added.join(', ')}` : '', removed.length ? `took off ${removed.join(', ')}` : ''].filter(Boolean);
      return parts.length ? parts.join(' and ') : 'changed the order of people';
    }
    case 'due': return c.from ? `due date ${fmtDay(c.from)} → ${c.to ? fmtDay(c.to) : 'none'}` : `due date set to ${c.to ? fmtDay(c.to) : 'none'}`;
    case 'priority': return `priority ${priorityLabel(c.from)} → ${priorityLabel(c.to)}`;
    case 'status': return `${taskStatusLabel(c.from || 'todo')} → ${taskStatusLabel(c.to)}`;
    case 'desc': return 'changed the details';
    case 'recurring': return c.to === 'yes' ? 'set it to repeat daily' : 'stopped it repeating';
    case 'link': return c.to ? `linked it to ${c.to}` : 'took off the calendar link';
  }
}

/** What happened, as a sentence after the person's name. `withTitle` names the task (for the Tasks page list). */
function sentence(a: TaskActivity, members: Member[], clientName: ClientName, withTitle: boolean): ReactNode {
  const t = <b className="act-task">{a.title || 'Untitled task'}</b>;
  const it = withTitle ? t : 'this task';
  const status = a.changes?.find((c) => c.field === 'status');
  const rest = (a.changes ?? []).map((c) => changeText(c, members, clientName));
  switch (a.taskAction) {
    case 'created': return <>added {it}</>;
    case 'deleted': return <>deleted {t}</>;
    case 'noted': return <>added a note to {it}{a.note ? <>: <q className="act-note">{a.note}</q></> : null}</>;
    case 'repeated': return <>finished a repeating task, so the next copy{withTitle ? <> of {t}</> : null} was added{a.changes?.[0]?.to ? ` for ${fmtDay(a.changes[0].to)}` : ''}</>;
    case 'moved': return status ? <>moved {it} from {taskStatusLabel(status.from || 'todo')} to <b>{taskStatusLabel(status.to)}</b></> : <>moved {it}</>;
    default: return <>changed {it}: {rest.join('; ')}</>;
  }
}

function Avatar({ name }: { name: string }) {
  return <span className="act-av" aria-hidden="true">{initials(name)}</span>;
}

/** Who changed this task and when, newest first, shown on the task itself. */
export function TaskHistory({ task, members, clientName }: { task: Task; members: Member[]; clientName: ClientName }) {
  const [log, setLog] = useState<TaskActivity[] | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => { setLog(null); setAll(false); return watchTaskActivity(task.id, setLog); }, [task.id]);
  const created = createdInfo(task);
  const hasCreated = !!log?.some((a) => a.taskAction === 'created' || a.taskAction === 'repeated');
  const list = log ?? [];
  const shown = all ? list : list.slice(0, 5);
  return (
    <section aria-label="History">
      <div className="sec-label">History</div>
      {log === null ? <div className="small muted">Loading…</div> : (
        <ol className="act-list compact">
          {shown.map((a) => (
            <li key={a.id} className="act-row">
              <Avatar name={personName(a.by, members)} />
              <span className="act-text"><b>{personName(a.by, members) || 'Someone'}</b> {sentence(a, members, clientName, false)}</span>
              <time className="act-time" title={whenFull(activityTime(a))}>{whenFull(activityTime(a))}</time>
            </li>
          ))}
          {!hasCreated && (all || list.length < 5) && (
            <li className="act-row">
              <Avatar name={created.by ? personName(created.by, members) : '?'} />
              <span className="act-text">{created.by ? <><b>{personName(created.by, members)}</b> added this task</> : 'Added before the history started'}</span>
              {created.ms ? <time className="act-time">{whenFull(created.ms)}</time> : <span />}
            </li>
          )}
        </ol>
      )}
      {list.length > 5 && <button className="btn-link small" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length} changes`}</button>}
      {!hasCreated && log !== null && <p className="small muted" style={{ margin: '4px 0 0' }}>Changes are recorded from {LOG_STARTED}.</p>}
    </section>
  );
}

function createdInfo(t: Task): { by?: string; ms?: number } {
  const c = t.createdAt as { seconds?: number } | string | null | undefined;
  const ms = c && typeof c === 'object' && typeof c.seconds === 'number' ? c.seconds * 1000 : typeof c === 'string' && c ? Date.parse(c) : undefined;
  return { by: t.createdBy, ms: ms && !Number.isNaN(ms) ? ms : undefined };
}

/** The team's latest task changes, grouped by day, on the Tasks page. */
export function RecentActivity({ members, clientName, isLive, onOpen }: {
  members: Member[]; clientName: ClientName; isLive: (taskId: string) => boolean; onOpen: (taskId: string) => void;
}) {
  const [count, setCount] = useState(50);
  const [log, setLog] = useState<TaskActivity[] | null>(null);
  const [err, setErr] = useState('');
  const [person, setPerson] = useState('');
  useEffect(() => watchRecentTaskActivity(count, setLog, (e) => setErr(e.message)), [count]);
  const people = useMemo(() => [...new Set((log ?? []).map((a) => a.by))].map((e) => ({ email: e, name: personName(e, members) })).sort((a, b) => a.name.localeCompare(b.name)), [log, members]);
  if (err) return <div className="error" role="alert">{err}</div>;
  if (log === null) return <p className="muted">Loading activity…</p>;
  const shown = log.filter((a) => !person || a.by === person);
  const days: { label: string; rows: TaskActivity[] }[] = [];
  for (const a of shown) {
    const label = dayLabel(activityTime(a));
    const last = days[days.length - 1];
    if (last?.label === label) last.rows.push(a); else days.push({ label, rows: [a] });
  }
  return (
    <section className="card stack" aria-label="Recent activity">
      <div className="row between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 18 }}>Recent activity</h2>
          <p className="small muted" style={{ margin: '2px 0 0' }}>Who added, moved, changed or deleted a task, newest first. Recorded from {LOG_STARTED}.</p>
        </div>
        {people.length > 1 && (
          <select className="input" style={{ width: 'auto' }} aria-label="Whose changes" value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="">Everyone</option>{people.map((p) => <option key={p.email} value={p.email}>{p.name}</option>)}
          </select>
        )}
      </div>
      {!shown.length && <p className="muted" style={{ margin: 0 }}>No task changes recorded yet. They show here as soon as someone adds, moves or edits a task.</p>}
      {days.map((d) => (
        <div key={d.label}>
          <div className="sec-label">{d.label}</div>
          <ol className="act-list">
            {d.rows.map((a) => {
              const name = personName(a.by, members) || 'Someone';
              const live = a.taskAction !== 'deleted' && isLive(a.target);
              const c = a.client ? clientName(a.client) : null;
              return (
                <li key={a.id}>
                  <button className="act-row act-pick" disabled={!live} title={live ? 'Open the task' : 'This task was deleted'} onClick={() => onOpen(a.target)}>
                    <Avatar name={name} />
                    <span className="act-text"><b>{name}</b> {sentence(a, members, clientName, true)}{c && <TaskClient client={c} size={18} className="act-client" />}</span>
                    <time className="act-time">{timeOf(activityTime(a))}</time>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
      {log.length >= count && count < 400 && <div><button className="btn" onClick={() => setCount(count * 2)}>Show more</button></div>}
    </section>
  );
}
