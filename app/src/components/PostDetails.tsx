import type { Block, ViewItem } from '../data/calendars';
import { formatLabel, platformLabel } from '../data/calendars';

export function whenLabel(it: { date: string | null; when: string | null }, long = false) {
  if (it.date) {
    const d = new Date(it.date + 'T00:00:00');
    return d.toLocaleDateString('en-IN', long ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' });
  }
  return it.when || 'Date not set';
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  if (!blocks.length) return null;
  return (
    <div className="blocks">
      {blocks.map((b, i) => (
        b.heading ? <div key={i} className="block-heading">{b.heading}</div> : (
          <div key={i}>
            {b.label && <div className="sec-label">{b.label}</div>}
            {b.text && <div className="prose">{b.text}</div>}
            {b.items && <ul>{b.items.map((x, j) => <li key={j} className="prose">{x}</li>)}</ul>}
          </div>
        )
      ))}
    </div>
  );
}

/** Everything about a post, read only. Used in the side panel and in print. */
export function PostBody({ it, internal = true }: { it: ViewItem; internal?: boolean }) {
  return (
    <>
      <div className="meta">
        <span className="tag">{formatLabel(it.format)}</span>
        {it.platforms.map((p) => <span key={p} className="tag">{platformLabel(p)}</span>)}
        {it.facts.map((f) => <span key={f} className="tag">{f}</span>)}
      </div>
      {it.caption && <div><div className="sec-label">Caption</div><div className="prose">{it.caption}</div></div>}
      {it.hashtags.length > 0 && <div><div className="sec-label">Hashtags</div><div className="prose">{it.hashtags.join(' ')}</div></div>}
      {internal && it.note && <div className="team-note"><strong>Team note:</strong> {it.note}</div>}
      {internal && <Blocks blocks={it.blocks} />}
      {internal && it.allLinks.length > 0 && (
        <div><div className="sec-label">Creative links</div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{it.allLinks.map((l, i) => <li key={i}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.label || l.url}</a></li>)}</ul>
        </div>
      )}
    </>
  );
}
