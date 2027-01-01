import { createTask, PRIORITIES, TASK_STATUSES, type ClientOption, type Priority, type Task, type TaskInput, type TaskStatus } from './tasks';

/**
 * A tasks file: several tasks in one .json file, so a list the team jots down can come into the hub in one upload.
 *
 * { "hub": "sis-tasks", "version": 1,
 *   "tasks": [{ "title", "client": "<client slug, __general or prospect id>", "assignees": ["email"], "due": "YYYY-MM-DD" | "",
 *               "priority": "urgent|high|medium|low", "status": "todo|progress|review|done", "desc" }] }
 *
 * Everything is checked and trimmed here; anything the hub doesn't know is left out.
 */
export interface TaskFileRow extends TaskInput { line: number }

const MAX_TASKS = 100;
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'));
const str = (v: unknown, max = 5000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Reads a tasks file's text. Throws a plain-words error when it isn't one, or names a client the hub doesn't have. */
export function readTaskFile(text: string, opts: ClientOption[]): TaskFileRow[] {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error("This file isn't a tasks file. Pick the .json file made for these tasks."); }
  const f = raw as Record<string, unknown>;
  if (!f || typeof f !== 'object' || f.hub !== 'sis-tasks') throw new Error("This file isn't a tasks file. Pick the .json file made for these tasks.");
  if (f.version !== 1) throw new Error('This tasks file was made for a newer version of the hub.');
  if (!Array.isArray(f.tasks) || !f.tasks.length) throw new Error('The tasks file has no tasks in it.');
  if (f.tasks.length > MAX_TASKS) throw new Error(`The tasks file has ${f.tasks.length} tasks; the hub takes up to ${MAX_TASKS} at once.`);
  const known = new Set(['__general', ...opts.map((o) => o.id)]);
  const unknown = new Set<string>();
  const rows = f.tasks.map((x, i): TaskFileRow => {
    const o = (x ?? {}) as Record<string, unknown>;
    const title = str(o.title, 200);
    if (!title) throw new Error(`Task ${i + 1} in the file has no title.`);
    const client = str(o.client, 120);
    if (client && !known.has(client)) unknown.add(client);
    const assignees = (Array.isArray(o.assignees) ? o.assignees : []).map((e) => str(e, 200).toLowerCase()).filter((e) => /^[^\s@]+@[^\s@]+$/.test(e)).filter((e, j, a) => a.indexOf(e) === j).slice(0, 10);
    const priority = PRIORITIES.some((p) => p.value === o.priority) ? (o.priority as Priority) : 'medium';
    const status = TASK_STATUSES.some((s) => s.value === o.status) ? (o.status as TaskStatus) : 'todo';
    return { line: i + 1, title, client, assignees, due: isDate(o.due) ? o.due : '', priority, status, desc: str(o.desc, 5000), recurring: false };
  });
  if (unknown.size) throw new Error(`The tasks file names ${unknown.size === 1 ? 'a client' : 'clients'} the hub doesn't have: ${[...unknown].join(', ').slice(0, 200)}.`);
  return rows;
}

/** An open task already on the hub with the same title and client, so a file imported twice doesn't add the same task twice. */
export const alreadyOn = (row: TaskInput, tasks: Task[]) =>
  tasks.find((t) => t.status !== 'done' && (t.client || '') === row.client && t.title.trim().toLowerCase() === row.title.toLowerCase());

/** Adds the picked rows as new tasks, one after another, each logged like a task made by hand. */
export async function importTasks(by: string, rows: TaskInput[]) {
  let n = 0;
  for (const r of rows) { await createTask(by, r); n++; }
  return n;
}
