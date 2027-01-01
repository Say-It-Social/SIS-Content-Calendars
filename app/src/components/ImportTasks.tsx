import { useState } from 'react';
import { alreadyOn, importTasks, readTaskFile, type TaskFileRow } from '../data/taskFile';
import { priorityLabel, type ClientOption, type Task } from '../data/tasks';
import { fmtDay, personName } from '../data/people';
import type { Member } from '../data/members';

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Brings several tasks in at once from a tasks file (.json). Tasks already on the hub start unticked. */
export default function ImportTasks({ me, opts, tasks, members, people, onDone, onCancel }: {
  me: string; opts: ClientOption[]; tasks: Task[]; members: Member[]; people: { email: string; name: string }[];
  onDone: (n: number) => void; onCancel: () => void;
}) {
  const [rows, setRows] = useState<TaskFileRow[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const clientName = (id: string) => (id === '__general' ? 'Agency' : opts.find((o) => o.id === id)?.name ?? (id || 'No client'));
  const onTeam = (e: string) => people.some((p) => p.email.toLowerCase() === e);

  const pick = async (f?: File) => {
    setErr(''); setRows(null);
    if (!f) return;
    if (f.size > 1_000_000) { setErr('That file is too big to be a tasks file.'); return; }
    try {
      const r = readTaskFile(await f.text(), opts);
      setRows(r); setName(f.name);
      setPicked(new Set(r.filter((x) => !alreadyOn(x, tasks)).map((x) => x.line)));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const toggle = (line: number) => { const s = new Set(picked); if (s.has(line)) s.delete(line); else s.add(line); setPicked(s); };
  const go = async () => {
    if (!rows) return;
    setBusy(true); setErr('');
    try { onDone(await importTasks(me, rows.filter((r) => picked.has(r.line)).map(({ line: _l, ...r }) => r))); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };

  const strangers = [...new Set(rows?.flatMap((r) => r.assignees).filter((e) => !onTeam(e)) ?? [])];

  return (
    <div className="stack">
      <p className="small muted" style={{ margin: 0 }}>Pick the .json tasks file. Each task comes in as a new task with its client, people, due date and details, just like one added by hand.</p>
      <div className="row" style={{ gap: 12 }}>
        <label className="btn" style={{ cursor: 'pointer' }}>{rows ? 'Pick another file' : 'Choose file'}
          <input type="file" accept=".json,application/json" className="sr-only" aria-label="Tasks file" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {rows && <span className="small muted">{name}</span>}
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {rows && (
        <div className="stack" style={{ gap: 8 }}>
          <div className="small muted">{plural(rows.length, 'task')} in the file · {picked.size} ticked to add</div>
          <ul className="import-tasks" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {rows.map((r) => {
              const dup = alreadyOn(r, tasks);
              return (
                <li key={r.line} className="card" style={{ padding: 10 }}>
                  <label style={{ display: 'flex', flexWrap: 'nowrap', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                    <input type="checkbox" checked={picked.has(r.line)} onChange={() => toggle(r.line)} style={{ marginTop: 4, flex: 'none' }} />
                    <span className="stack" style={{ gap: 2, minWidth: 0 }}>
                      <strong>{r.title}</strong>
                      <span className="small muted">{clientName(r.client)} · {r.assignees.map((e) => personName(e, members)).join(', ') || 'No one yet'} · {r.due ? `Due ${fmtDay(r.due)}` : 'No due date'} · {priorityLabel(r.priority)}</span>
                      {r.desc && <span className="small" style={{ whiteSpace: 'pre-wrap' }}>{r.desc}</span>}
                      {dup && <span className="small" style={{ color: 'var(--warn-text)' }}>Already on the hub as an open task, so it starts unticked.</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {strangers.length > 0 && <p className="small" style={{ margin: 0, color: 'var(--warn-text)' }}>Not on the Team page: {strangers.join(', ')}. Their tasks still come in with that address on them.</p>}
        </div>
      )}
      <div className="row">
        <button className="btn btn-primary" disabled={!rows || !picked.size || busy} onClick={() => void go()}>{busy ? 'Adding…' : rows ? `Add ${plural(picked.size, 'task')}` : 'Add tasks'}</button>
        <button className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </div>
  );
}
