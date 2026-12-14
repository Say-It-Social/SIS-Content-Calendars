import { useState } from 'react';
import { formatLabel, statusInfo, type Status } from '../data/calendars';

/** What a day cell needs to show a post. The team's posts and the client's published copy both fit. */
export interface MonthItem {
  id: string; date: string | null; when?: string | null; group?: string | null; title: string; format: string; status: Status;
  /** A short note shown as a small mark on the chip, like "Approved by the client". */
  flag?: string;
}

const chipLabel = (i: MonthItem) => formatLabel(i.format);

/** A month grid with arrows between months, and the posts with no date listed under it. */
export default function MonthCalendar({ items, selected, onPick, label = (s) => statusInfo(s).label }: {
  items: MonthItem[]; selected: string | null; onPick: (id: string) => void; label?: (s: Status) => string;
}) {
  const months = [...new Set(items.filter((i) => i.date).map((i) => i.date!.slice(0, 7)))].sort();
  const [idx, setIdx] = useState(0);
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
          <MonthGrid month={month} items={items.filter((i) => i.date?.startsWith(month))} selected={selected} onPick={onPick} label={label} />
        </div>
      )}
      {undated.length > 0 && (
        <div className="unscheduled">
          <h2 style={{ fontSize: 16 }}>No date yet ({undated.length})</h2>
          <div className="grid-2" style={{ gap: 8 }}>
            {undated.map((i) => (
              <button key={i.id} className={`chip-post st-${i.status}`} aria-pressed={selected === i.id} onClick={() => onPick(i.id)}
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

function MonthGrid({ month, items, selected, onPick, label }: { month: string; items: MonthItem[]; selected: string | null; onPick: (id: string) => void; label: (s: Status) => string }) {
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
        return (
          <div key={k} className={`cell${date === today ? ' today' : ''}`}>
            <span className="cell-num">{n}</span>
            {here.map((i) => (
              <button key={i.id} className={`chip-post st-${i.status}`} aria-pressed={selected === i.id} onClick={() => onPick(i.id)}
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
