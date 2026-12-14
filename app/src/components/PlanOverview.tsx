import type { Block } from '../data/calendars';

/** The plan's overview: goals, deliverables, key dates and guidelines, folded away until opened. */
export default function PlanOverview({ blocks, open }: { blocks?: Block[]; open?: boolean }) {
  const shown = (blocks ?? []).filter((b) => b.text || b.items?.length);
  if (!shown.length) return null;
  return (
    <details className="plan-overview" open={open}>
      <summary>About this plan</summary>
      <div className="plan-blocks">
        {shown.map((b, i) => (
          <div key={i}>
            {b.label && <div className="sec-label">{b.label}</div>}
            {b.text && <div className="prose">{b.text}</div>}
            {b.items && <ul>{b.items.map((x, j) => <li key={j} className="prose">{x}</li>)}</ul>}
          </div>
        ))}
      </div>
    </details>
  );
}
