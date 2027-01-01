import { useState, type ReactNode } from 'react';
import Modal from './Modal';
import type { Shoot } from '../data/calendars';

export const shootDate = (d: string, long = false) =>
  new Date(d + 'T00:00:00').toLocaleDateString('en-IN', long ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' });
export const priorityLabel = (p: Shoot['priority']) => (p === 'essential' ? 'Essential' : 'Optional');

/** The days the team has to be there in person, in date order. Each one opens its details. */
export default function ShootDays({ shoots, onPick, title = 'Shoot days: when the team has to be there', onAdd }: {
  shoots?: Shoot[]; onPick: (s: Shoot) => void; title?: string; onAdd?: () => void;
}) {
  const list = [...(shoots ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  if (!list.length) return null;
  return (
    <div className="card shoot-days">
      <div className="row between" style={{ gap: 8 }}>
        <h2 style={{ fontSize: 16 }}>{title}</h2>
        {onAdd && <button className="btn-link small no-print" onClick={onAdd}>Add a shoot day</button>}
      </div>
      <div className="shoot-rows">
        {list.map((s) => (
          <button key={s.date + s.title} className={`shoot-row pr-${s.priority}`} onClick={() => onPick(s)}>
            <span className="shoot-when">{shootDate(s.date)}</span>
            <span className="shoot-title">{s.title}</span>
            <span className={`shoot-tag pr-${s.priority}`}>{priorityLabel(s.priority)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ShootPopup({ shoot: s, onClose, children, footer }: { shoot: Shoot; onClose: () => void; children?: ReactNode; footer?: ReactNode }) {
  return (
    <Modal title={s.title} onClose={onClose} footer={footer}>
      <div className="row between" style={{ marginBottom: 12 }}>
        <span className="muted">{shootDate(s.date, true)} · Shoot day</span>
        <span className={`shoot-tag pr-${s.priority}`}>{priorityLabel(s.priority)}</span>
      </div>
      <div className="sec-label">What to shoot</div>
      <div className={s.what ? 'prose' : 'small muted'}>{s.what || 'Nothing written yet.'}</div>
      {children && <div className="stack" style={{ marginTop: 16 }}>{children}</div>}
    </Modal>
  );
}

/**
 * Adds a shoot day or changes one: the date, what it's for, whether the team must be there, and what to shoot.
 * The last box is for the whole calendar: whether its client link shows the shoot days.
 */
export function ShootForm({ shoot, date: startDate, onClientLink, published, onSave, onClose, clash }: {
  shoot?: Shoot; date?: string; onClientLink: boolean; published: boolean;
  /** A warning for the picked date, such as who is on leave then. */
  clash?: (date: string) => ReactNode;
  onSave: (s: Shoot, onClientLink: boolean) => Promise<void>; onClose: () => void;
}) {
  const [date, setDate] = useState(shoot?.date ?? startDate ?? '');
  const [title, setTitle] = useState(shoot?.title ?? '');
  const [priority, setPriority] = useState<Shoot['priority']>(shoot?.priority ?? 'essential');
  const [what, setWhat] = useState(shoot?.what ?? '');
  const [onLink, setOnLink] = useState(onClientLink);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    if (!date) { setErr('Pick the date of the shoot.'); return; }
    if (!title.trim()) { setErr('Say what the shoot is for, like "Attend Open House".'); return; }
    setBusy(true);
    try { await onSave({ date, title: title.trim(), what: what.trim(), priority }, onLink); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  return (
    <Modal title={shoot ? 'Edit shoot day' : 'Add a shoot day'} onClose={() => { if (!busy) onClose(); }}
      footer={<>
        <button className="btn btn-primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : shoot ? 'Save changes' : 'Add the shoot day'}</button>
        <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
      </>}>
      <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <p className="small muted" style={{ margin: 0 }}>A day the team has to be at the client's place to shoot. It shows on the calendar, on the Today page and on tasks made from it.</p>
        <label className="field">Date<input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} autoFocus={!shoot} /></label>
        {clash?.(date)}
        <label className="field">What it's for<input className="input" placeholder="For example: Attend Open House" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ marginBottom: 6 }}>Does the team have to be there?</legend>
          <div className="check-row">
            <label><input type="radio" name="shoot-priority" checked={priority === 'essential'} onChange={() => setPriority('essential')} />Essential</label>
            <label><input type="radio" name="shoot-priority" checked={priority === 'optional'} onChange={() => setPriority('optional')} />Optional</label>
          </div>
        </fieldset>
        <label className="field">What to shoot<textarea className="input" rows={5} placeholder="For example: welcome desk, parents touring classrooms, short teacher interviews" value={what} onChange={(e) => setWhat(e.target.value)} /></label>
        <label className="check-line"><input type="checkbox" checked={onLink} onChange={(e) => setOnLink(e.target.checked)} />Show shoot days on the client link (for this whole calendar)</label>
        {published && <p className="small muted" style={{ margin: 0 }}>The client sees changes once you press Update client link.</p>}
        {err && <div className="error" role="alert">{err}</div>}
      </form>
    </Modal>
  );
}
