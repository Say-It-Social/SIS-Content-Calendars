import { useState } from 'react';
import { formatLabel, statusInfo, type Shoot, type Status } from '../data/calendars';
import { priorityLabel, ShootPopup } from './ShootDays';

/** What a day cell needs to show a post. The team's posts and the client's published copy both fit. */
export interface MonthItem {
  id: string; date: string | null; when?: string | null; group?: string | null; title: string; format: string; status: Status;
  /** A short note shown as a small mark on the chip, like "Approved by the client". */
  flag?: string;
  /** An extra post outside the plan. */
  extra?: boolean;
}

const chipLabel = (i: MonthItem) => (i.extra ? `Extra · ${formatLabel(i.format)}` : formatLabel(i.format));

/** A month grid with arrows between months, and the posts with no date listed under it. */
export default function MonthCalendar({ items, selected, onPick, label = (s) => statusInfo(s).label, shoots = [] }: {
  items: MonthItem[]; selected: string | null; onPick: (id: string) => void; label?: (s: Status) => string; shoots?: Shoot[];
}) {
  const months = [...new Set([...items.filter((i) => i.date).map((i) => i.date!.slice(0, 7)), ...shoots.map((s) => s.date.slice(0, 7))])].sort();
  const [idx, setIdx] = useState(0);
  const [shoot, setShoot] = useState<Shoot | null>(null);
  const month = months[Math.min(idx, months.length - 1)];
  const undated = items.filter((i) => !i.date);
  return (
    <>
      {month && (
        <div className="month">
          <div className="row between" style={{ marginBottom: 10 }}>
            <h2 style={{ fontSize: 18 }}>{new Date(month + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h2>
            {months.length > 1 && <div className="row" style={{ gap: 6 }}>
              <button className="btn" disabled={idx === 0} onClick={() => setIdx(idx - 1)} aria-label="Previous month">‹</button>
              <button className="btn" disabled={idx >= months.length - 1} onClick={() => setIdx(idx + 1)} aria-label="Next month">›</button>
            </div>}
          </div>
          <MonthGrid month={month} items={items.filter((i) => i.date?.startsWith(month))} selected={selected} onPick={onPick} label={label}
            shoots={shoots.filter((s) => s.date.startsWith(month))} onShoot={setShoot} />
        </div>
      )}
      {shoot && <ShootPopup shoot={shoot} onClose={() => setShoot(null)} />}
      {undated.length > 0 && (
        <div className="unscheduled">
          <h2 style={{ fontSize: 16 }}>No date yet ({undated.length})</h2>
          <div className="grid-2" style={{ gap: 8 }}>
            {undated.map((i) => (
              <button key={i.id} className={`chip-post st-${i.status}${i.extra ? ' chip-extra' : ''}`} aria-pressed={selected === i.id} onClick={() => onPick(i.id)}
                aria-label={`${chipLabel(i)}: ${i.title}, ${label(i.status)}${i.flag ? `, ${i.flag}` : ''}`}>
                {i.flag && <span className="chip-flag" title={i.flag} />}
                <strong>{chipLabel(i)} · {i.when || i.group || 'Not scheduled'}</strong>{i.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function MonthGrid({ month, items, selected, onPick, label, shoots, onShoot }: {
  month: string; items: MonthItem[]; selected: string | null; onPick: (id: string) => void; label: (s: Status) => string; shoots: Shoot[]; onShoot: (s: Shoot) => void;
}) {
  const first = new Date(month + '-01T00:00:00');
  const lead = (first.getDay() + 6) % 7; // Monday first
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const total = Math.ceil((lead + days) / 7) * 7;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="month-grid">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="dow">{d}</div>)}
      {Array.from({ length: total }, (_, k) => {
        const n = k - lead + 1;
        if (n < 1 || n > days) return <div key={k} className="cell out" />;
        const date = `${month}-${String(n).padStart(2, '0')}`;
        const here = items.filter((i) => i.date === date);
        const shootsHere = shoots.filter((s) => s.date === date);
        return (
          <div key={k} className={`cell${date === today ? ' today' : ''}${shootsHere.length ? ` shoot-day pr-${shootsHere.some((s) => s.priority === 'essential') ? 'essential' : 'optional'}` : ''}`}>
            <span className="cell-num">{n}</span>
            {shootsHere.map((s) => (
              <button key={s.title} className={`chip-shoot pr-${s.priority}`} onClick={() => onShoot(s)} aria-label={`Shoot day, ${priorityLabel(s.priority)}: ${s.title}`}>
                <strong>Shoot · {priorityLabel(s.priority)}</strong><span className="chip-title">{s.title}</span>
              </button>
            ))}
            {here.map((i) => (
              <button key={i.id} className={`chip-post st-${i.status}${i.extra ? ' chip-extra' : ''}`} aria-pressed={selected === i.id} onClick={() => onPick(i.id)}
                title={`${label(i.status)}${i.flag ? ` · ${i.flag}` : ''}`} aria-label={`${chipLabel(i)}: ${i.title}, ${label(i.status)}${i.flag ? `, ${i.flag}` : ''}`}>
                {i.flag && <span className="chip-flag" />}
                <strong>{chipLabel(i)}</strong><span className="chip-title">{i.title}</span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}
