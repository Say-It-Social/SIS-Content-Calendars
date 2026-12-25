import { isDueToday, isOverdue, priorityOf, statusOf, TASK_STATUSES, PRIORITIES, type Task } from '../data/tasks';
import { fmtDay } from '../data/people';
import '../pages/work.css';

/** Urgent is a solid red badge, High an orange one, Medium and Low quiet. Colours are in work.css. */
export function PriorityBadge({ priority, quiet = false }: { priority: string; quiet?: boolean }) {
  const p = PRIORITIES.find((x) => x.value === priorityOf(priority))!;
  return <span className={`prio prio-${p.value}${quiet ? ' quiet' : ''}`}>{p.value === 'urgent' && <span aria-hidden="true">!</span>}{p.label}</span>;
}

/** A task's stage as a tinted pill with its dot. */
export function StagePill({ status }: { status: string }) {
  const s = TASK_STATUSES.find((x) => x.value === statusOf(status))!;
  return <span className={`stage stage-${s.value}`}><i aria-hidden="true" />{s.label}</span>;
}

/** Overdue is red, due today orange, anything else plain. */
export function DueChip({ task, today, short = false }: { task: Task; today?: string; short?: boolean }) {
  if (!task.due) return <span className="due">{short ? '—' : 'No due date'}</span>;
  if (isOverdue(task, today)) return <span className="due-chip late">{short ? `Overdue · ${fmtDay(task.due)}` : `Overdue, was due ${fmtDay(task.due)}`}</span>;
  if (isDueToday(task, today)) return <span className="due-chip today">Due today</span>;
  return <span className="due">{short ? fmtDay(task.due) : `Due ${fmtDay(task.due)}`}</span>;
}

/** Class names that colour a card or row by priority, stage and lateness. */
export function taskTone(t: Task, today?: string) {
  const st = statusOf(t.status);
  return `p-${priorityOf(t.priority)} st-${st}${isOverdue(t, today) ? ' is-late' : ''}`;
}

export interface TaskClientInfo { key: string; name: string; color?: string; logo?: string | null }

/** Dark or light letters, whichever reads better on the client's colour. */
function inkOn(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#0d1b3d';
  const n = parseInt(m[1]!, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const lum = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return lum > 0.4 ? '#0d1b3d' : '#ffffff';
}

const letters = (name: string) => name.replace(/\(.*?\)|\|.*$/g, ' ').split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).slice(0, 2).map((w) => w.replace(/[^a-z0-9]/gi, '')[0]!.toUpperCase()).join('') || '?';

/** A small square for the client: its logo when it has one, or its letters on its colour. Agency and new clients are grey. */
export function ClientTile({ client, size = 22 }: { client: TaskClientInfo | null; size?: number }) {
  const style = { width: size, height: size, borderRadius: Math.max(5, Math.round(size / 4)) };
  // A logo keeps its own shape: square ones fill the tile, wide ones get a wider white box so the words stay readable.
  if (client?.logo) return <span className="ct-tile ct-logo" style={{ height: size, minWidth: size, maxWidth: size * 3, borderRadius: style.borderRadius }} aria-hidden="true"><img src={client.logo} alt="" /></span>;
  const bg = client?.color && /^#?[0-9a-f]{6}$/i.test(client.color) ? client.color : '';
  return (
    <span className={`ct-tile${bg ? '' : ' ct-plain'}`} aria-hidden="true"
      style={{ ...style, fontSize: Math.round(size * 0.42), ...(bg ? { background: bg, color: inkOn(bg) } : {}) }}>
      {client ? letters(client.name) : '–'}
    </span>
  );
}

/** Which client a task is for: the client's tile and name, so it can be found at a glance. */
export function TaskClient({ client, size = 22, className = '' }: { client: TaskClientInfo | null; size?: number; className?: string }) {
  return (
    <span className={`task-client${client ? '' : ' none'}${className ? ` ${className}` : ''}`} title={client?.name ?? 'No client'}>
      <ClientTile client={client} size={size} />
      <span className="tc-name">{client?.name ?? 'No client'}</span>
    </span>
  );
}
