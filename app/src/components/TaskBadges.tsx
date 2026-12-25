import { useEffect, useState } from 'react';
import { isDueToday, isOverdue, priorityOf, statusOf, TASK_STATUSES, PRIORITIES, type Task } from '../data/tasks';
import { fmtDay } from '../data/people';
import '../pages/work.css';

/** Urgent is a solid red badge, High an orange one, Medium and Low quiet. Colours are in work.css. */
export function PriorityBadge({ priority, quiet = false }: { priority: string; quiet?: boolean }) {
  const p = PRIORITIES.find((x) => x.value === priorityOf(priority))!;
  return <span className={`prio prio-${p.value}${quiet ? ' quiet' : ''}`}>{p.value === 'urgent' && <span aria-hidden="true">!</span>}{p.label}</span>;
}

/** A task's stage as a tinted pill with its dot. */
export function StagePill({ status }: { status: string }) {
  const s = TASK_STATUSES.find((x) => x.value === statusOf(status))!;
  return <span className={`stage stage-${s.value}`}><i aria-hidden="true" />{s.label}</span>;
}

/** Overdue is red, due today orange, anything else plain. */
export function DueChip({ task, today, short = false }: { task: Task; today?: string; short?: boolean }) {
  if (!task.due) return <span className="due">{short ? '—' : 'No due date'}</span>;
  if (isOverdue(task, today)) return <span className="due-chip late">{short ? `Overdue · ${fmtDay(task.due)}` : `Overdue, was due ${fmtDay(task.due)}`}</span>;
  if (isDueToday(task, today)) return <span className="due-chip today">Due today</span>;
  return <span className="due">{short ? fmtDay(task.due) : `Due ${fmtDay(task.due)}`}</span>;
}

/** Class names that colour a card or row by priority, stage and lateness. */
export function taskTone(t: Task, today?: string) {
  const st = statusOf(t.status);
  return `p-${priorityOf(t.priority)} st-${st}${isOverdue(t, today) ? ' is-late' : ''}`;
}

export interface TaskClientInfo { key: string; name: string; color?: string; logo?: string | null }

/** Dark or light letters, whichever reads better on the client's colour. */
function inkOn(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#0d1b3d';
  const n = parseInt(m[1]!, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const lum = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return lum > 0.4 ? '#0d1b3d' : '#ffffff';
}

const letters = (name: string) => name.replace(/\(.*?\)|\|.*$/g, ' ').split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)).slice(0, 2).map((w) => w.replace(/[^a-z0-9]/gi, '')[0]!.toUpperCase()).join('') || '?';

/** A small square for the client: its logo when it has one, or its letters on its colour. Agency and new clients are grey. */
export function ClientTile({ client, size = 22, wide = 3 }: { client: TaskClientInfo | null; size?: number; wide?: number }) {
  const style = { width: size, height: size, borderRadius: Math.max(5, Math.round(size / 4)) };
  if (client?.logo) return <LogoTile src={client.logo} size={size} wide={wide} />;
  const bg = client?.color && /^#?[0-9a-f]{6}$/i.test(client.color) ? client.color : '';
  return (
    <span className={`ct-tile${bg ? '' : ' ct-plain'}`} aria-hidden="true"
      style={{ ...style, fontSize: Math.round(size * 0.42), ...(bg ? { background: bg, color: inkOn(bg) } : {}) }}>
      {client ? letters(client.name) : '–'}
    </span>
  );
}

/** Which client a task is for: the client's tile and name, so it can be found at a glance. */
export function TaskClient({ client, size = 22, wide = 3, className = '' }: { client: TaskClientInfo | null; size?: number; wide?: number; className?: string }) {
  return (
    <span className={`task-client${client ? '' : ' none'}${className ? ` ${className}` : ''}`} title={client?.name ?? 'No client'}>
      <ClientTile client={client} size={size} wide={wide} />
      <span className="tc-name">{client?.name ?? 'No client'}</span>
    </span>
  );
}

const trimmed = new Map<string, string>();

/** Cuts the empty white or see-through margin off a logo, so every logo fills its space the same way. */
function trimLogo(src: string): Promise<string> {
  const done = trimmed.get(src);
  if (done) return Promise.resolve(done);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth, h = img.naturalHeight;
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(img, 0, 0);
        const px = g.getImageData(0, 0, w, h).data;
        let x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const empty = px[i + 3]! < 20 || (px[i]! > 238 && px[i + 1]! > 238 && px[i + 2]! > 238);
          if (!empty) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        if (x1 < 0 || (x0 <= 1 && y0 <= 1 && x1 >= w - 2 && y1 >= h - 2)) { trimmed.set(src, src); resolve(src); return; }
        const m = Math.round(Math.max(x1 - x0, y1 - y0) * 0.03);
        x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w - 1, x1 + m); y1 = Math.min(h - 1, y1 + m);
        const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
        out.getContext('2d')!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
        const url = out.toDataURL('image/png');
        trimmed.set(src, url); resolve(url);
      } catch { trimmed.set(src, src); resolve(src); }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}

/** The logo alone, with no frame or box around it. Wide logos keep their shape up to three times as wide as tall. */
function LogoTile({ src, size, wide }: { src: string; size: number; wide: number }) {
  const [url, setUrl] = useState(() => trimmed.get(src) ?? '');
  useEffect(() => { let on = true; void trimLogo(src).then((u) => { if (on) setUrl(u); }); return () => { on = false; }; }, [src]);
  return (
    <span className="ct-logo" style={{ height: size, minWidth: size, maxWidth: size * wide }} aria-hidden="true">
      {url && <img src={url} alt="" />}
    </span>
  );
}
