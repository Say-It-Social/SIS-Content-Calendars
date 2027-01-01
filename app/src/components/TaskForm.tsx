import { useState, type FormEvent, type ReactNode } from 'react';
import { GENERAL, PRIORITIES, TASK_STATUSES, type clientOptions, type TaskInput, type TaskStatus } from '../data/tasks';
import { isNarrow, sameEmail } from '../data/people';

/** The add/edit task form, used on Tasks and from a calendar post's pop-up. */
export default function TaskForm({ initial, opts, people, onSave, onCancel, onAddClient, clash }: {
  initial: TaskInput; opts: ReturnType<typeof clientOptions>; people: { email: string; name: string }[];
  /** A warning for the due date and the people on it, such as who is on leave then. */
  clash?: (due: string, assignees: string[]) => ReactNode;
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
      <label className="field"><span>What needs doing</span><input className="input" value={t.title} onChange={(e) => { setT({ ...t, title: e.target.value }); setTitleErr(false); }} aria-invalid={titleErr} autoFocus={!isNarrow()} />{titleErr && <span className="small" style={{ color: 'var(--warn-text)' }}>Add a title first.</span>}</label>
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
          {clientErr && <span className="small" style={{ color: 'var(--warn-text)' }}>{clientErr}</span>}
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
      {clash?.(t.due, t.assignees)}
      <label className="field"><span>Details</span><textarea className="input" value={t.desc} onChange={(e) => setT({ ...t, desc: e.target.value })} /></label>
      {(t.postCid || t.shootDate) && (
        <div className="row small" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span className="tag">{t.shootDate ? 'Linked to the shoot day' : 'Linked to the calendar post'}{t.postTitle ? `: ${t.postTitle}` : ''}</span>
          <button type="button" className="btn-link small" onClick={() => setT({ ...t, postCid: '', postId: '', postTitle: '', shootDate: '' })}>Don't link it</button>
        </div>
      )}
      <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={t.recurring} onChange={(e) => setT({ ...t, recurring: e.target.checked })} />Repeats daily</label>
      <div className="row"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save task'}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
