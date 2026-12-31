import { addDoc, collection, limit as take, onSnapshot, orderBy, query, serverTimestamp, where, type Timestamp } from 'firebase/firestore';
import { db } from '../firebase';

const activityCol = collection(db, 'activity');

/** Records who changed what. Failures here never block the change itself. */
export async function logActivity(by: string, action: string, target: string) {
  try {
    await addDoc(activityCol, { by, action, target, at: serverTimestamp() });
  } catch (e) {
    console.warn('Could not write activity log', e);
  }
}

/** One field that changed on a task, kept as saved (emails, client ids, dates) and made readable when shown. */
export interface TaskChange { field: TaskField; from: string; to: string }
export type TaskField = 'title' | 'client' | 'assignees' | 'due' | 'priority' | 'status' | 'desc' | 'recurring' | 'link';
export type TaskAction = 'created' | 'changed' | 'moved' | 'noted' | 'deleted' | 'repeated';

export interface TaskActivity {
  id: string;
  by: string;
  kind: 'task';
  action: string;
  taskAction: TaskAction;
  /** The task's id. */
  target: string;
  /** The task's title at the time, so a deleted task still reads well. */
  title: string;
  client?: string;
  changes?: TaskChange[];
  /** The first words of a note that was added. */
  note?: string;
  at?: Timestamp | null;
}

/**
 * Records a change to a task in the same activity log as the rest of the hub, with enough detail to
 * show who changed what. The database rules already let team members add to this log (as themselves)
 * and never change or delete it. Failures never block the change itself.
 */
export async function logTaskActivity(by: string, entry: { taskAction: TaskAction; target: string; title: string; client?: string; changes?: TaskChange[]; note?: string }) {
  if (entry.taskAction === 'changed' && !entry.changes?.length) return;
  const action = {
    created: 'added a task', changed: 'changed a task', moved: 'moved a task', noted: 'added a note to a task', deleted: 'deleted a task', repeated: 'made the next copy of a repeating task',
  }[entry.taskAction];
  const data: Record<string, unknown> = { by, kind: 'task', action, ...entry, title: entry.title || 'Untitled task', at: serverTimestamp() };
  for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k];
  try {
    await addDoc(activityCol, data);
  } catch (e) {
    console.warn('Could not write task activity', e);
  }
}

const toEntries = (docs: { id: string; data: () => unknown }[]) =>
  docs.map((d) => ({ ...(d.data() as Omit<TaskActivity, 'id'>), id: d.id })).filter((a) => a.kind === 'task');

export const activityTime = (a: Pick<TaskActivity, 'at'>) => (a.at && typeof a.at.toMillis === 'function' ? a.at.toMillis() : Date.now());

/** Everything recorded for one task, newest first. */
export function watchTaskActivity(taskId: string, onChange: (a: TaskActivity[]) => void) {
  return onSnapshot(query(activityCol, where('target', '==', taskId)),
    (snap) => onChange(toEntries(snap.docs).sort((a, b) => activityTime(b) - activityTime(a))), () => onChange([]));
}

/**
 * The latest task changes across the team, newest first. The log also holds calendar and report
 * changes, so this reads the newest entries and keeps the task ones; that needs no extra database index.
 */
export function watchRecentTaskActivity(count: number, onChange: (a: TaskActivity[]) => void, onError: (e: Error) => void) {
  return onSnapshot(query(activityCol, orderBy('at', 'desc'), take(Math.max(count * 4, 200))),
    (snap) => onChange(toEntries(snap.docs).slice(0, count)), onError);
}
