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
