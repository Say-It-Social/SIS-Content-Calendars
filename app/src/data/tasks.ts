import { addDoc, arrayUnion, collection, deleteDoc, deleteField, doc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where, type Timestamp } from 'firebase/firestore';
import { db } from '../firebase';
import type { Client } from './clients';
import { slugify } from './calendars';
import { logTaskActivity, type TaskChange } from './activity';

// Tasks keep the fields and formats that tasks.html reads and writes, so both pages work on the same list until switch-over.

export type TaskStatus = 'todo' | 'progress' | 'review' | 'done';
// Each stage has its own cool colour (grey, blue, purple, green) so it never reads as a priority. The colours live in theme.css.
export const TASK_STATUSES: { value: TaskStatus; label: string; color: string }[] = [
  { value: 'todo', label: 'To do', color: 'var(--s-todo)' },
  { value: 'progress', label: 'In progress', color: 'var(--s-progress)' },
  { value: 'review', label: 'Review', color: 'var(--s-review)' },
  { value: 'done', label: 'Done', color: 'var(--s-done)' },
];
export const taskStatusLabel = (s: string) => TASK_STATUSES.find((x) => x.value === s)?.label ?? s;

export type Priority = 'urgent' | 'high' | 'medium' | 'low';
// Priorities use warm colours that get louder with urgency: red, orange, then calm teal and grey.
export const PRIORITIES: { value: Priority; label: string; color: string }[] = [
  { value: 'urgent', label: 'Urgent', color: 'var(--p-urgent)' },
  { value: 'high', label: 'High', color: 'var(--p-high)' },
  { value: 'medium', label: 'Medium', color: 'var(--p-medium)' },
  { value: 'low', label: 'Low', color: 'var(--p-low)' },
];
/** A priority the old page saved in another form, or none, counts as medium. */
export const priorityOf = (p: string): Priority => (PRIORITIES.some((x) => x.value === p) ? (p as Priority) : 'medium');
export const statusOf = (s: string): TaskStatus => (TASK_STATUSES.some((x) => x.value === s) ? (s as TaskStatus) : 'todo');
export const priorityRank = (p: string) => { const i = PRIORITIES.findIndex((x) => x.value === p); return i < 0 ? 2 : i; };
export const priorityLabel = (p: string) => PRIORITIES.find((x) => x.value === p)?.label ?? 'Medium';

export interface Note { author: string; text: string; ts: string }

export interface Task {
  id: string;
  title: string;
  /** A client slug, '__general' for the agency itself, a prospect id like 'prospect-acme', or ''. */
  client: string;
  assignee?: string;
  assignee2?: string;
  /** Any number of people. assignee and assignee2 mirror the first two for the old page. */
  assignees?: string[];
  due: string;
  priority: Priority;
  status: TaskStatus;
  desc: string;
  recurring: boolean;
  notes?: Note[];
  createdBy?: string;
  createdAt?: Timestamp | string | null;
  completedAt?: string;
  recurringParentId?: string;
  _spawnedFor?: string;
  /** Set when the task was made from a calendar post or Story: the calendar, the post and its title then. */
  postCid?: string;
  postId?: string;
  postTitle?: string;
  /** Set when the task was made from a shoot day on a calendar (postCid is that calendar). */
  shootDate?: string;
}

export type TaskLink = Pick<Task, 'postCid' | 'postId' | 'postTitle' | 'shootDate'>;
const LINK_KEYS = ['postCid', 'postId', 'postTitle', 'shootDate'] as const;

export type TaskInput = Pick<Task, 'title' | 'client' | 'due' | 'priority' | 'status' | 'desc' | 'recurring'> & { assignees: string[] } & TaskLink;

export const GENERAL = '__general';

/** Who a task is for. If the old page changed the first two people, its choice wins and any extra people stay. */
export function assigneesOf(t: Pick<Task, 'assignee' | 'assignee2' | 'assignees'>): string[] {
  const pair = [t.assignee, t.assignee2].filter((x): x is string => !!x);
  const list = t.assignees ?? [];
  const same = pair.length === Math.min(list.length, 2) && pair.every((p, i) => list[i] === p);
  return [...new Set(same ? list : [...pair, ...list.slice(2)])];
}

const assigneeFields = (people: string[]) => {
  const list = [...new Set(people.filter(Boolean))];
  return { assignees: list, assignee: list[0] ?? '', assignee2: list[1] ?? '' };
};

const tasksCol = collection(db, 'tasks');
const prospectsCol = collection(db, 'prospect_clients');

/** Tasks made from posts, Stories or shoot days on one calendar. */
export function watchTasksForCalendar(cid: string, onChange: (t: Task[]) => void) {
  return onSnapshot(query(tasksCol, where('postCid', '==', cid)), (snap) => onChange(snap.docs.map((d) => ({ ...(d.data() as Omit<Task, 'id'>), id: d.id }))), () => onChange([]));
}

export function watchTasks(onChange: (t: Task[]) => void, onError: (e: Error) => void) {
  return onSnapshot(tasksCol, (snap) => onChange(snap.docs.map((d) => ({ ...(d.data() as Omit<Task, 'id'>), id: d.id }))), onError);
}

export interface Prospect { docId: string; id: string; name: string; emoji?: string }

export function watchProspects(onChange: (p: Prospect[]) => void, onError: (e: Error) => void) {
  return onSnapshot(prospectsCol, (snap) => onChange(snap.docs.map((d) => {
    const data = d.data() as Partial<Prospect>;
    return { docId: d.id, id: data.id || d.id, name: data.name || d.id, emoji: data.emoji };
  })), onError);
}

/** Same format as the old page's "Add new client", so it shows there too. */
export async function addProspect(by: string, name: string, taken: string[]) {
  const clean = name.trim();
  if (!clean) throw new Error('Enter a client name.');
  const id = `prospect-${slugify(clean)}`;
  if (taken.some((t) => t.toLowerCase() === id || t.toLowerCase() === clean.toLowerCase())) throw new Error('A client with this name already exists.');
  await addDoc(prospectsCol, { id, name: clean, emoji: '🏢', addedBy: by });
  return id;
}

export interface ClientOption { id: string; name: string; prospect: boolean; color?: string }

/** Every place a task can be filed: real clients, prospects, and the agency itself. */
export function clientOptions(clients: Client[], prospects: Prospect[]): ClientOption[] {
  const real = clients.filter((c) => !c.archived).map((c) => ({ id: c.id, name: c.name, prospect: false, color: c.color }));
  const slugs = new Set(clients.map((c) => c.id));
  const pros = prospects.filter((p) => !slugs.has(p.id.replace(/^prospect-/, ''))).map((p) => ({ id: p.id, name: p.name, prospect: true }));
  return [...real, ...pros.sort((a, b) => a.name.localeCompare(b.name))];
}

/** A prospect that later became a client is shown as that client, without changing the saved task. */
export function clientOf(id: string, clients: Client[], prospects: Prospect[]): { key: string; name: string; color?: string; logo?: string | null; prospect?: boolean } | null {
  if (!id) return null;
  if (id === GENERAL) return { key: GENERAL, name: 'Agency' };
  const direct = clients.find((c) => c.id === id);
  if (direct) return { key: direct.id, name: direct.name, color: direct.color, logo: direct.logo };
  if (id.startsWith('prospect-')) {
    const became = clients.find((c) => c.id === id.slice(9));
    if (became) return { key: became.id, name: became.name, color: became.color, logo: became.logo };
    const p = prospects.find((x) => x.id === id);
    if (p) return { key: p.id, name: p.name, prospect: true };
    // Prospect names are saved in their ids (prospect-dazze-eyewear), so show the words while the list loads.
    const words = id.slice(9).replace(/-prospect$/, '').split('-').filter(Boolean);
    if (words.length) return { key: id, name: words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' '), prospect: true };
  }
  return { key: id, name: id };
}

/** The key used to filter by client, so a prospect that became a client groups with it. */
export const clientKey = (id: string, clients: Client[], prospects: Prospect[]) => clientOf(id, clients, prospects)?.key ?? '';

export const todayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function addDays(date: string, days: number) {
  const base = new Date(`${date || todayStr()}T00:00:00`);
  base.setDate(base.getDate() + days);
  return todayStr(base);
}
export const isOverdue = (t: Task, today = todayStr()) => !!t.due && t.status !== 'done' && t.due < today;
export const isDueToday = (t: Task, today = todayStr()) => t.status !== 'done' && t.due === today;
export function isDueThisWeek(t: Task, today = todayStr()) {
  if (!t.due || t.status === 'done') return false;
  const diff = (new Date(`${t.due}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86400000;
  return diff >= 0 && diff <= 7;
}
export const isDoneInMonth = (t: Task, ym: string) => t.status === 'done' && !!t.completedAt && String(t.completedAt).startsWith(ym);
export function createdMonth(t: Task): string | null {
  const c = t.createdAt as { seconds?: number } | string | null | undefined;
  if (c && typeof c === 'object' && typeof c.seconds === 'number') return new Date(c.seconds * 1000).toISOString().slice(0, 7);
  if (typeof c === 'string') return c.slice(0, 7);
  return null;
}

/** When a recurring task is done, the next day's copy is made once, as the old page does. */
async function spawnNext(by: string, t: Task) {
  if (!t.recurring || t._spawnedFor) return null;
  const next = addDays(t.due, 1);
  const ref = await addDoc(tasksCol, {
    title: t.title, client: t.client || '', ...assigneeFields(assigneesOf(t)), due: next, priority: t.priority || 'medium',
    status: 'todo', desc: t.desc || '', recurring: true, notes: [], createdBy: by, createdAt: serverTimestamp(),
    recurringParentId: t.recurringParentId || t.id,
  });
  await updateDoc(doc(tasksCol, t.id), { _spawnedFor: next });
  await logTaskActivity(by, { taskAction: 'repeated', target: ref.id, title: t.title, client: t.client || '', changes: [{ field: 'due', from: '', to: next }] });
  return next;
}

export async function createTask(by: string, input: TaskInput) {
  const { assignees, ...rest } = input;
  for (const k of LINK_KEYS) if (!rest[k]) delete rest[k];
  const data: Record<string, unknown> = { ...rest, title: rest.title.trim(), desc: rest.desc.trim(), ...assigneeFields(assignees), notes: [], createdBy: by, createdAt: serverTimestamp() };
  if (input.status === 'done') data.completedAt = new Date().toISOString();
  const ref = await addDoc(tasksCol, data);
  await logTaskActivity(by, { taskAction: 'created', target: ref.id, title: data.title as string, client: input.client || '' });
  if (input.status === 'done') return spawnNext(by, { ...(data as unknown as Task), id: ref.id });
  return null;
}

/** Saves changes. Returns the date of the next recurring copy if one was made. */
export async function updateTask(by: string, before: Task, patch: Partial<TaskInput>) {
  const { assignees, ...rest } = patch;
  const data: Record<string, unknown> = { ...rest };
  // A link the form took off is removed; a task that never had one is left alone.
  for (const k of LINK_KEYS) if (k in patch && !patch[k]) data[k] = before[k] ? deleteField() : undefined;
  for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k];
  if (assignees) Object.assign(data, assigneeFields(assignees));
  if (typeof data.title === 'string') data.title = data.title.trim();
  if (typeof data.desc === 'string') data.desc = data.desc.trim();
  const finishing = patch.status === 'done' && before.status !== 'done';
  if (finishing) data.completedAt = new Date().toISOString();
  await updateDoc(doc(tasksCol, before.id), data);
  const changes = taskChanges(before, { ...patch, ...(typeof data.title === 'string' ? { title: data.title } : {}), ...(typeof data.desc === 'string' ? { desc: data.desc } : {}) });
  const onlyStatus = changes.length === 1 && changes[0]!.field === 'status';
  await logTaskActivity(by, { taskAction: onlyStatus ? 'moved' : 'changed', target: before.id, title: (data.title as string | undefined) ?? before.title, client: (data.client as string | undefined) ?? before.client ?? '', changes });
  return finishing ? spawnNext(by, { ...before, ...(data as Partial<Task>) }) : null;
}

/** What a save changed, field by field, as it reads before and after. */
export function taskChanges(before: Task, patch: Partial<TaskInput>): TaskChange[] {
  const out: TaskChange[] = [];
  const add = (field: TaskChange['field'], from: string, to: string) => { if (from !== to) out.push({ field, from, to }); };
  if (patch.title !== undefined) add('title', before.title ?? '', patch.title);
  if (patch.client !== undefined) add('client', before.client ?? '', patch.client);
  if (patch.assignees) add('assignees', assigneesOf(before).join(','), [...new Set(patch.assignees.filter(Boolean))].join(','));
  if (patch.due !== undefined) add('due', before.due ?? '', patch.due);
  if (patch.priority !== undefined) add('priority', before.priority ?? '', patch.priority);
  if (patch.status !== undefined) add('status', before.status ?? '', patch.status);
  // Details can be long, so only the fact that they changed is kept.
  if (patch.desc !== undefined && (before.desc ?? '').trim() !== patch.desc.trim()) out.push({ field: 'desc', from: '', to: '' });
  if (patch.recurring !== undefined) add('recurring', before.recurring ? 'yes' : 'no', patch.recurring ? 'yes' : 'no');
  if (LINK_KEYS.some((k) => k in patch && (patch[k] || '') !== (before[k] || ''))) add('link', before.postTitle || (before.postCid ? 'a calendar post' : ''), patch.postTitle || (patch.postCid ? 'a calendar post' : ''));
  return out;
}

export async function deleteTask(by: string, t: Task) {
  await deleteDoc(doc(tasksCol, t.id));
  await logTaskActivity(by, { taskAction: 'deleted', target: t.id, title: t.title, client: t.client || '' });
}

export async function addNote(by: string, t: Task, text: string) {
  const note: Note = { author: by, text: text.trim(), ts: new Date().toISOString() };
  await updateDoc(doc(tasksCol, t.id), { notes: arrayUnion(note) });
  const short = note.text.length > 80 ? `${note.text.slice(0, 77)}…` : note.text;
  await logTaskActivity(by, { taskAction: 'noted', target: t.id, title: t.title, client: t.client || '', note: short });
}

/**
 * After a shoot day's date or name changes, the tasks made from it follow, so they still open it.
 * Only the link changes; each task keeps its own title, due date and details.
 */
export async function relinkShootTasks(cid: string, before: { date: string; title: string }, after: { date: string; title: string }) {
  if (before.date === after.date && before.title === after.title) return 0;
  const snap = await getDocs(query(tasksCol, where('postCid', '==', cid)));
  const hit = snap.docs.filter((d) => { const t = d.data() as Partial<Task>; return t.shootDate === before.date && (!t.postTitle || t.postTitle === before.title); });
  await Promise.all(hit.map((d) => updateDoc(d.ref, { shootDate: after.date, postTitle: after.title })));
  return hit.length;
}
