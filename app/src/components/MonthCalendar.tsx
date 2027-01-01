import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { formatLabel, statusInfo, type Shoot, type Status } from '../data/calendars';
import { priorityLabel, shootDate, ShootPopup } from './ShootDays';
import Modal from './Modal';
import { festivalsOn } from '../data/festivals';
import '../pages/festivals.css';

/** What a day cell needs to show a post. The team's posts and the client's published copy both fit. */
export interface MonthItem {
  id: string; date: string | null; when?: string | null; group?: string | null; title: string; format: string; status: Status;
  /** A short note shown as a small mark on the chip, like "Approved by the client". */
  flag?: string;
  /** An extra post outside the plan. */
  extra?: boolean;
  kind?: string;
}

const narrowScreen = () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 820px)').matches;
const isStory = (i: MonthItem) => i.kind === 'story' || i.format === 'story';
const isReel = (i: MonthItem) => !isStory(i) && (i.format === 'reel' || i.format === 'video');
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const chipLabel = (i: MonthItem) => (i.extra ? `Extra · ${formatLabel(i.format)}` : formatLabel(i.format));

/** A month grid with arrows between months, and the posts with no date listed under it. */
export default function MonthCalendar({ items, selected, onPick, label = (s) => statusInfo(s).label, shoots = [], onMove, onAddOn, renderShoot, festivals = false }: {
  items: MonthItem[]; selected: string | null; onPick: (id: string) => void; label?: (s: Status) => string; shoots?: Shoot[];
  /** When given, the team can drag a post onto another day to move it there. */
  onMove?: (id: string, date: string) => void;
  /** When given, the day view offers to add a post, or an extra post, on that day. */
  onAddOn?: (date: string, what: 'post' | 'extra' | 'shoot') => void;
  /** When given, draws the shoot day's pop-up in place of the plain one (the team's has tasks). */
  renderShoot?: (s: Shoot, close: () => void) => ReactNode;
  /** Names the festivals on each day. For the team only: the client's link leaves them out. */
  festivals?: boolean;
}) {
  const months = [...new Set([...items.filter((i) => i.date).map((i) => i.date!.slice(0, 7)), ...shoots.map((s) => s.date.slice(0, 7))])].sort();
  const [idx, setIdx] = useState(0);
  const [shoot, setShoot] = useState<Shoot | null>(null);
  const [day, setDay] = useState<string | null>(null);
  // After a post or shoot opened from the day view closes, the day view comes back.
  const backTo = useRef<string | null>(null);
  useEffect(() => { if (!selected && !shoot && backTo.current) { setDay(backTo.current); backTo.current = null; } }, [selected, shoot]);
  const month = months[Math.min(idx, months.length - 1)];
  const undated = items.filter((i) => !i.date);
  const drag = useDrag(onMove, months, idx, setIdx);
  const chipDrag = (i: MonthItem) => (onMove ? {
    onPointerDown: (e: RPointerEvent) => drag.start(e, i),
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    'data-draggable': 'true',
    'data-drag': drag.dragging?.id === i.id ? 'from' : undefined,
  } : {});
  const pick = (id: string) => { if (drag.justDropped()) return; onPick(id); };
  const openDay = (date: string) => { if (drag.justDropped()) return; setDay(date); };
  // On a phone the posts in a day are too small to tell apart, so a tap opens the whole day.
  const pickInGrid = (id: string) => { const it = items.find((i) => i.id === id); if (narrowScreen() && it?.date) openDay(it.date); else pick(id); };
  return (
    <>
      {month && (
        <div className="month">
          <div className="row between" style={{ marginBottom: 10 }}>
            <h2 style={{ fontSize: 18 }}>{new Date(month + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h2>
            {months.length > 1 && <div className="row" style={{ gap: 6 }}>
              <button className="btn" data-flip="-1" disabled={idx === 0} onClick={() => setIdx(idx - 1)} aria-label="Previous month">‹</button>
              <button className="btn" data-flip="1" disabled={idx >= months.length - 1} onClick={() => setIdx(idx + 1)} aria-label="Next month">›</button>
            </div>}
          </div>
          <p className="small muted drag-hint no-print">{onMove ? 'Tap a day to see everything on it. Drag a post onto another day to move it; on a phone, press and hold the post first.' : 'Tap a day to see everything on it.'}</p>
          <MonthGrid month={month} items={items.filter((i) => i.date?.startsWith(month))} selected={selected} label={label}
            shoots={shoots.filter((s) => s.date.startsWith(month))} onShoot={(s) => (narrowScreen() ? openDay(s.date) : setShoot(s))} chipDrag={chipDrag} over={drag.over}
            onPickPost={pickInGrid} onDay={openDay} festivals={festivals} />
        </div>
      )}
      {drag.dragging && (
        <div className="drag-ghost" style={{ left: drag.dragging.x, top: drag.dragging.y }} aria-hidden="true">
          <strong>{chipLabel(drag.dragging.item)}</strong>{drag.dragging.item.title}
        </div>
      )}
      {shoot && (renderShoot ? renderShoot(shoot, () => setShoot(null)) : <ShootPopup shoot={shoot} onClose={() => setShoot(null)} />)}
      {day && <DayView date={day} items={items.filter((i) => i.date === day)} shoots={shoots.filter((s) => s.date === day)} label={label} festivals={festivals}
        onClose={() => setDay(null)}
        onPick={(id) => { backTo.current = day; setDay(null); onPick(id); }}
        onShoot={(s) => { backTo.current = day; setDay(null); setShoot(s); }}
        onAdd={onAddOn ? (what) => { setDay(null); onAddOn(day, what); } : undefined} />}
      {undated.length > 0 && (
        <div className="unscheduled">
          <h2 style={{ fontSize: 16 }}>No date yet ({undated.length})</h2>
          <div className="grid-2" style={{ gap: 8 }}>
            {undated.map((i) => (
              <button key={i.id} className={`chip-post st-${i.status}${i.extra ? ' chip-extra' : ''}`} aria-pressed={selected === i.id} onClick={() => pick(i.id)} {...chipDrag(i)}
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

function MonthGrid({ month, items, selected, onPickPost: onPick, label, shoots, onShoot, chipDrag, over, onDay, festivals }: {
  month: string; items: MonthItem[]; selected: string | null; onPickPost: (id: string) => void; label: (s: Status) => string; shoots: Shoot[]; onShoot: (s: Shoot) => void;
  chipDrag: (i: MonthItem) => object; over: string | null; onDay: (date: string) => void; festivals: boolean;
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
        const fests = festivals ? festivalsOn(date) : [];
        return (
          <div key={k} data-date={date} onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) onDay(date); }} className={`cell${date === today ? ' today' : ''}${over === date ? ' drop-here' : ''}${shootsHere.length ? ` shoot-day pr-${shootsHere.some((s) => s.priority === 'essential') ? 'essential' : 'optional'}` : ''}`}>
            <button className="cell-num" onClick={() => onDay(date)}
              aria-label={`${shootDate(date, true)}: ${here.length ? plural(here.length, 'item', 'items') : 'nothing planned'}${shootsHere.length ? ', shoot day' : ''}${fests.length ? `, ${fests.map((f) => f.name).join(', ')}` : ''}. Open the day`}>{n}</button>
            {fests.map((f) => <span key={f.name} className={`fv-chip k-${f.kind}`} title={f.name}>{f.name}</span>)}
            {shootsHere.map((s) => (
              <button key={s.title} className={`chip-shoot pr-${s.priority}`} onClick={() => onShoot(s)} aria-label={`Shoot day, ${priorityLabel(s.priority)}: ${s.title}`}>
                <strong>Shoot · {priorityLabel(s.priority)}</strong><span className="chip-title">{s.title}</span>
              </button>
            ))}
            {here.map((i) => (
              <button key={i.id} className={`chip-post st-${i.status}${i.extra ? ' chip-extra' : ''}`} aria-pressed={selected === i.id} onClick={() => onPick(i.id)} {...chipDrag(i)}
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

/** Everything on one day: the shoot, then posts, Reels and Stories, each opening its own details. */
function DayView({ date, items, shoots, label, onClose, onPick, onShoot, onAdd, festivals }: {
  date: string; items: MonthItem[]; shoots: Shoot[]; label: (s: Status) => string; onClose: () => void; festivals: boolean;
  onPick: (id: string) => void; onShoot: (s: Shoot) => void; onAdd?: (what: 'post' | 'extra' | 'shoot') => void;
}) {
  const groups = [
    { name: 'Posts', one: 'post', many: 'posts', list: items.filter((i) => !isStory(i) && !isReel(i)) },
    { name: 'Reels and videos', one: 'Reel', many: 'Reels', list: items.filter(isReel) },
    { name: 'Stories', one: 'Story', many: 'Stories', list: items.filter(isStory) },
  ].filter((g) => g.list.length);
  const fests = festivals ? festivalsOn(date) : [];
  const summary = groups.map((g) => plural(g.list.length, g.one, g.many)).join(', ');
  return (
    <Modal title={shootDate(date, true)} onClose={onClose}
      footer={onAdd ? (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => onAdd('shoot')}>Add a shoot day</button>
          <button className="btn" onClick={() => onAdd('extra')}>Add an extra post on this day</button>
          <button className="btn btn-primary" onClick={() => onAdd('post')}>Add post on this day</button>
        </div>
      ) : undefined}>
      <div className="stack day-view" style={{ gap: 14 }}>
        <p className="muted" style={{ margin: 0 }}>{summary || 'Nothing planned on this day yet.'}</p>
        {fests.length > 0 && <div className="row" style={{ gap: 6 }}>{fests.map((f) => <span key={f.name} className={`pill fv-pill k-${f.kind}`}>{f.name}</span>)}</div>}
        {shoots.length > 0 && (
          <section className="stack" style={{ gap: 6 }}>
            <h3 className="day-group">Shoot</h3>
            {shoots.map((s) => (
              <button key={s.title} className={`chip-shoot day-row pr-${s.priority}`} onClick={() => onShoot(s)}>
                <strong>Shoot · {priorityLabel(s.priority)}</strong><span>{s.title}</span>
              </button>
            ))}
          </section>
        )}
        {groups.map((g) => (
          <section key={g.name} className="stack" style={{ gap: 6 }}>
            <h3 className="day-group">{g.name} ({g.list.length})</h3>
            {g.list.map((i) => (
              <button key={i.id} className={`chip-post day-row st-${i.status}${i.extra ? ' chip-extra' : ''}`} onClick={() => onPick(i.id)}>
                {i.flag && <span className="chip-flag" />}
                <span className="day-row-top"><strong>{chipLabel(i)}</strong><span className="day-status">{label(i.status)}</span></span>
                <span>{i.title}</span>
                {i.flag && <span className="small">{i.flag}</span>}
              </button>
            ))}
          </section>
        ))}
      </div>
    </Modal>
  );
}

/**
 * Dragging a post to another day. A mouse drags as soon as it moves. A finger has to press and hold first;
 * a quick swipe that starts on a post scrolls the page as usual. Holding over the month arrows turns the month.
 */
function useDrag(onMove: ((id: string, date: string) => void) | undefined, months: string[], idx: number, setIdx: (n: number) => void) {
  const [dragging, setDragging] = useState<{ id: string; item: MonthItem; x: number; y: number } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const st = useRef<{ item: MonthItem; x0: number; y0: number; lastY: number; touch: boolean; mode: 'wait' | 'drag' | 'scroll'; timer?: number; flip?: { dir: number; timer: number }; over: string | null } | null>(null);
  const dropped = useRef(0);
  const idxRef = useRef(idx); idxRef.current = idx;
  const monthsRef = useRef(months); monthsRef.current = months;
  const moveRef = useRef(onMove); moveRef.current = onMove;

  useEffect(() => {
    const stopFlip = () => { if (st.current?.flip) { clearTimeout(st.current.flip.timer); st.current.flip = undefined; } };
    const end = (drop: boolean) => {
      const s = st.current; if (!s) return;
      clearTimeout(s.timer); stopFlip();
      if (s.mode === 'drag') {
        dropped.current = Date.now();
        if (drop && s.over && s.over !== s.item.date) moveRef.current?.(s.item.id, s.over);
      }
      st.current = null; setDragging(null); setOver(null);
      document.body.classList.remove('dragging-post');
    };
    const move = (e: PointerEvent) => {
      const s = st.current; if (!s) return;
      if (s.mode === 'scroll') { window.scrollBy(0, s.lastY - e.clientY); s.lastY = e.clientY; return; }
      if (s.mode === 'wait') {
        if (Math.hypot(e.clientX - s.x0, e.clientY - s.y0) <= (s.touch ? 10 : 6)) return;
        if (s.touch) { clearTimeout(s.timer); s.mode = 'scroll'; s.lastY = e.clientY; return; }
        s.mode = 'drag'; document.body.classList.add('dragging-post');
      }
      setDragging({ id: s.item.id, item: s.item, x: e.clientX, y: e.clientY });
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      s.over = el?.closest<HTMLElement>('[data-date]')?.dataset.date ?? null; setOver(s.over);
      const flipEl = el?.closest<HTMLButtonElement>('[data-flip]');
      const dir = flipEl && !flipEl.disabled ? Number(flipEl.dataset.flip) : 0;
      if (dir !== (s.flip?.dir ?? 0)) {
        stopFlip();
        if (dir) s.flip = { dir, timer: window.setTimeout(function turn() {
          const n = idxRef.current + dir;
          if (n < 0 || n >= monthsRef.current.length || !st.current?.flip) return;
          setIdx(n); st.current.flip.timer = window.setTimeout(turn, 900);
        }, 500) };
      }
      // Scroll the page when the post is held near the top or bottom edge, then see which day is under it now.
      const edge = e.clientY < 50 ? -12 : e.clientY > window.innerHeight - 50 ? 12 : 0;
      if (edge) {
        window.scrollBy(0, edge);
        const now = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
        s.over = now?.closest<HTMLElement>('[data-date]')?.dataset.date ?? null; setOver(s.over);
      }
    };
    const up = () => end(true);
    const cancel = () => end(false);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') end(false); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel); window.removeEventListener('keydown', key);
    };
  }, [setIdx]);

  return {
    dragging, over,
    isDragging: () => st.current?.mode === 'drag',
    justDropped: () => Date.now() - dropped.current < 400,
    start(e: RPointerEvent, item: MonthItem) {
      if (!onMove || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const touch = e.pointerType !== 'mouse';
      const { clientX, clientY } = e;
      st.current = { item, x0: clientX, y0: clientY, lastY: clientY, touch, mode: 'wait', over: null };
      if (touch) {
        st.current.timer = window.setTimeout(() => {
          const s = st.current; if (!s || s.mode !== 'wait') return;
          s.mode = 'drag'; document.body.classList.add('dragging-post'); navigator.vibrate?.(15);
          setDragging({ id: item.id, item, x: clientX, y: clientY });
        }, 380);
      }
    },
  };
}
