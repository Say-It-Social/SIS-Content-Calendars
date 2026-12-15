import { useEffect, useId, useRef, useState } from 'react';

const still = () => typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || window.matchMedia?.('print').matches;

/** A number that counts up to its value when it first shows or changes. */
export function CountUp({ n, fmt, ms = 900 }: { n: number; fmt: (n: number) => string; ms?: number }) {
  const [v, setV] = useState(still() ? n : 0);
  const from = useRef(0);
  useEffect(() => {
    if (still()) { setV(n); return; }
    const start = performance.now(); const a = from.current; let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms); const e = 1 - Math.pow(1 - p, 3);
      setV(a + (n - a) * e);
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = n;
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); from.current = n; };
  }, [n, ms]);
  return <>{fmt(v === n ? n : v)}</>;
}

/** Green or red badge for the change on the month before. */
export function ChangeBadge({ c, on }: { c: number | null | undefined; on?: string }) {
  if (c == null) return null;
  const up = c >= 0;
  return <span className={`rp-badge ${up ? 'up' : 'down'}`}>{up ? '▲' : '▼'} {Math.abs(c)}%{on ? <span className="rp-badge-on"> on {on}</span> : null}</span>;
}

/** A small line with a soft fill, one point a month. The last point is the month being looked at. */
export function Spark({ values, color = 'var(--teal)', at, w = 120, h = 34 }: { values: number[]; color?: string; at?: number; w?: number; h?: number }) {
  const id = useId().replace(/:/g, '');
  if (values.length < 2) return null;
  const max = Math.max(1, ...values); const pad = 3;
  const x = (i: number) => pad + (i * (w - pad * 2)) / (values.length - 1);
  const y = (v: number) => pad + (h - pad * 2) * (1 - v / max);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const i = at ?? values.length - 1;
  return (
    <svg className="rp-spark" viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true">
      <defs><linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={`${d} L${x(values.length - 1)},${h} L${x(0)},${h} Z`} fill={`url(#g${id})`} className="rp-fade" />
      <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="rp-draw" />
      <circle cx={x(i)} cy={y(values[i]!)} r={3.2} fill={color} className="rp-pop" />
    </svg>
  );
}

/** A ring split between two or more parts, with the parts drawn in turn. */
export function Donut({ parts, label, size = 132 }: { parts: { label: string; v: number; color: string }[]; label: string; size?: number }) {
  const total = parts.reduce((s, p) => s + p.v, 0);
  const r = 15.915; let off = 25;
  return (
    <div className="rp-donut" style={{ width: size }}>
      <svg viewBox="0 0 42 42" width={size} height={size} role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${total ? Math.round((p.v / total) * 100) : 0}%`).join(', ')}`}>
        <circle cx="21" cy="21" r={r} fill="none" stroke="var(--cloud)" strokeWidth="5.5" />
        {total > 0 && parts.map((p, i) => {
          const pct = (p.v / total) * 100; const el = (
            <circle key={p.label} cx="21" cy="21" r={r} fill="none" stroke={p.color} strokeWidth="5.5" strokeDasharray={`${pct} ${100 - pct}`} strokeDashoffset={off}
              className="rp-ring" style={{ animationDelay: `${i * 220}ms` }}><title>{`${p.label}: ${Math.round(pct)}%`}</title></circle>
          );
          off -= pct; return el;
        })}
      </svg>
      <div className="rp-donut-mid"><b>{total ? `${Math.round((parts[0]!.v / total) * 100)}%` : '—'}</b><span>{parts[0]?.label}</span></div>
    </div>
  );
}
