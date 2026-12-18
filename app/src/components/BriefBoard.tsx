import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { BRIEF_STATUSES, type Brief, type BriefStatus } from '../data/briefs';
import type { Client } from '../data/clients';
import type { Member } from '../data/members';
import { fmtDay, initials, personName, sameEmail } from '../data/people';

/**
 * Briefs in one column per stage. Drag a card to another column to change its stage: a mouse drags as soon
 * as it moves, a finger presses and holds first, so a quick swipe still scrolls the board and the page.
 * Tapping a card opens it. Holding a card near the board's left or right edge scrolls the columns.
 */
export default function BriefBoard({ briefs, all, myEmail, today, canEdit, members, clients, onOpen, onMove }: {
  briefs: Brief[]; all: Brief[]; myEmail: string; today: string; canEdit: boolean; members: Member[]; clients: Client[];
  onOpen: (id: string) => void; onMove: (b: Brief, s: BriefStatus) => void;
}) {
  const board = useRef<HTMLDivElement>(null);
  const drag = useBoardDrag(canEdit, board, (id, s) => { const b = all.find((x) => x.id === id); if (b && b.status !== s) onMove(b, s); });
  const known = (s: string) => BRIEF_STATUSES.some((x) => x.value === s);

  return (
    <>
      {canEdit && <p className="small muted drag-hint no-print">Drag a brief to another column to change its stage; on a phone, press and hold it first. Tap a brief to open it.</p>}
      <div ref={board} className="board five brief-board">
        {BRIEF_STATUSES.map((s) => {
          const col = briefs.filter((b) => b.status === s.value || (s.value === 'briefed' && !known(b.status)));
          return (
            <section key={s.value} className={`board-col${drag.over === s.value && drag.dragging?.status !== s.value ? ' drop' : ''}`} aria-label={s.label} data-stage={s.value}>
              <h3><span className="row" style={{ gap: 6 }}><i className="dot" style={{ background: s.color, outline: '1px solid var(--dot-ring)' }} />{s.label}</span><span className="muted">{col.length}</span></h3>
              {col.map((b) => {
                const late = !!b.deadline && b.deadline < today && b.status !== 'posted';
                const mine = sameEmail(b.assignee, myEmail);
                const color = clients.find((c) => c.id === b.clientSlug || c.name === b.client)?.color ?? '#BFE9E7';
                const who = personName(b.assignee, members);
                return (
                  <button key={b.id} type="button" className="board-card brief-tile" data-drag={drag.dragging?.id === b.id ? 'from' : undefined} data-draggable={canEdit || undefined}
                    onPointerDown={(e) => drag.start(e, b)}
                    onClick={() => { if (!drag.justDropped()) onOpen(b.id); }}
                    onContextMenu={(e) => { if (canEdit) e.preventDefault(); }}>
                    <span className="row" style={{ gap: 8, alignItems: 'flex-start', flexWrap: 'nowrap', width: '100%' }}>
                      <span className="cal-badge" style={{ width: 28, height: 28, borderRadius: 8, fontSize: 11, flex: 'none', background: `${color}33`, border: `2px solid ${color}` }} aria-hidden="true">{b.client.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}</span>
                      <span className="t" style={{ overflowWrap: 'anywhere', minWidth: 0, flex: 1 }}>{b.title || 'Untitled brief'}</span>
                    </span>
                    <span className="small muted">{b.client}{b.format ? ` · ${b.format}` : ''}</span>
                    {(b.priority && b.priority !== 'Normal' || mine) && (
                      <span className="row small" style={{ flexWrap: 'wrap', gap: 6 }}>
                        {b.priority && b.priority !== 'Normal' && <span className="tag" style={b.priority === 'Urgent' ? { background: 'var(--peach)' } : undefined}>{b.priority}</span>}
                        {mine && <span className="tag" style={{ background: 'var(--mint)' }}>Yours</span>}
                      </span>
                    )}
                    <span className="row between" style={{ width: '100%' }}>
                      <span className={`due${late ? ' late' : ''}`}>{b.deadline ? `${late ? 'Was due' : 'Due'} ${fmtDay(b.deadline)}` : 'No deadline'}</span>
                      {who ? <span className="who" title={who} aria-label={`For ${who}`}><span className="av">{initials(who)}</span></span> : <span className="small muted">No one yet</span>}
                    </span>
                  </button>
                );
              })}
              {!col.length && <div className="empty-col">Nothing here</div>}
            </section>
          );
        })}
      </div>
      {drag.dragging && (
        <div className="drag-ghost" style={{ left: drag.dragging.x, top: drag.dragging.y }} aria-hidden="true">
          <strong>{drag.dragging.title || 'Untitled brief'}</strong>
          {drag.over ? BRIEF_STATUSES.find((s) => s.value === drag.over)?.label : 'Drop on a column'}
        </div>
      )}
    </>
  );
}

function useBoardDrag(enabled: boolean, board: React.RefObject<HTMLDivElement | null>, onDrop: (id: string, s: BriefStatus) => void) {
  const [dragging, setDragging] = useState<{ id: string; title: string; status: string; x: number; y: number } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const st = useRef<{ b: Brief; x0: number; y0: number; x: number; y: number; touch: boolean; mode: 'wait' | 'drag' | 'scroll'; timer?: number; edge?: number; over: string | null } | null>(null);
  const dropped = useRef(0);
  const dropRef = useRef(onDrop); dropRef.current = onDrop;

  useEffect(() => {
    const look = (x: number, y: number) => {
      const s = st.current; if (!s) return;
      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      s.over = (el?.closest<HTMLElement>('[data-stage]')?.dataset.stage) ?? null; setOver(s.over);
    };
    const stopEdge = () => { if (st.current?.edge) { clearInterval(st.current.edge); st.current.edge = undefined; } };
    const end = (drop: boolean) => {
      const s = st.current; if (!s) return;
      clearTimeout(s.timer); stopEdge();
      if (s.mode === 'drag') {
        dropped.current = Date.now();
        if (drop && s.over) dropRef.current(s.b.id, s.over as BriefStatus);
      }
      st.current = null; setDragging(null); setOver(null);
      document.body.classList.remove('dragging-post');
    };
    const move = (e: PointerEvent) => {
      const s = st.current; if (!s) return;
      if (s.mode === 'scroll') return; // the browser scrolls on its own; we just wait for the finger to lift
      if (s.mode === 'wait') {
        if (Math.hypot(e.clientX - s.x0, e.clientY - s.y0) <= (s.touch ? 10 : 6)) return;
        if (s.touch) { clearTimeout(s.timer); s.mode = 'scroll'; return; }
        s.mode = 'drag'; document.body.classList.add('dragging-post');
      }
      s.x = e.clientX; s.y = e.clientY;
      setDragging({ id: s.b.id, title: s.b.title, status: s.b.status, x: e.clientX, y: e.clientY });
      look(e.clientX, e.clientY);
      // Near the board's left or right edge, or the window's top or bottom, keep scrolling while the card is held there.
      const r = board.current?.getBoundingClientRect();
      const dx = r ? (e.clientX < r.left + 40 ? -9 : e.clientX > r.right - 40 ? 9 : 0) : 0;
      const dy = e.clientY < 50 ? -12 : e.clientY > window.innerHeight - 50 ? 12 : 0;
      stopEdge();
      if (dx || dy) s.edge = window.setInterval(() => {
        const c = st.current; if (!c) return;
        if (dx && board.current) board.current.scrollLeft += dx;
        if (dy) window.scrollBy(0, dy);
        look(c.x, c.y);
      }, 16);
    };
    const up = () => end(true);
    const cancel = () => end(false);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') end(false); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
    // While a finger holds a card, stop the page and the board from scrolling under it.
    const hold = (e: TouchEvent) => { if (st.current?.mode === 'drag' && e.cancelable) e.preventDefault(); };
    window.addEventListener('touchmove', hold, { passive: false });
    return () => {
      window.removeEventListener('touchmove', hold);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel); window.removeEventListener('keydown', key);
    };
  }, [board]);

  return {
    dragging, over,
    justDropped: () => Date.now() - dropped.current < 400,
    start(e: RPointerEvent, b: Brief) {
      if (!enabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const touch = e.pointerType !== 'mouse';
      const { clientX, clientY } = e;
      st.current = { b, x0: clientX, y0: clientY, x: clientX, y: clientY, touch, mode: 'wait', over: null };
      if (touch) {
        st.current.timer = window.setTimeout(() => {
          const s = st.current; if (!s || s.mode !== 'wait') return;
          s.mode = 'drag'; document.body.classList.add('dragging-post'); navigator.vibrate?.(15);
          setDragging({ id: b.id, title: b.title, status: b.status, x: clientX, y: clientY });
          s.over = b.status; setOver(b.status);
        }, 380);
      }
    },
  };
}
