import type { ReactNode } from 'react';
import Modal from './Modal';
import type { Shoot } from '../data/calendars';

export const shootDate = (d: string, long = false) =>
  new Date(d + 'T00:00:00').toLocaleDateString('en-IN', long ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' });
export const priorityLabel = (p: Shoot['priority']) => (p === 'essential' ? 'Essential' : 'Optional');

/** The days the team has to be there in person, in date order. Each one opens its details. */
export default function ShootDays({ shoots, onPick, title = 'Shoot days: when the team has to be there' }: {
  shoots?: Shoot[]; onPick: (s: Shoot) => void; title?: string;
}) {
  const list = [...(shoots ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  if (!list.length) return null;
  return (
    <div className="card shoot-days">
      <h2 style={{ fontSize: 16 }}>{title}</h2>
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

export function ShootPopup({ shoot: s, onClose, children }: { shoot: Shoot; onClose: () => void; children?: ReactNode }) {
  return (
    <Modal title={s.title} onClose={onClose}>
      <div className="row between" style={{ marginBottom: 12 }}>
        <span className="muted">{shootDate(s.date, true)} · Shoot day</span>
        <span className={`shoot-tag pr-${s.priority}`}>{priorityLabel(s.priority)}</span>
      </div>
      <div className="sec-label">What to shoot</div>
      <div className="prose">{s.what}</div>
      {children && <div className="stack" style={{ marginTop: 16 }}>{children}</div>}
    </Modal>
  );
}
