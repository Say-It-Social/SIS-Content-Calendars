import { useState } from 'react';
import { CLIENT_COLORS, type ClientDetails } from '../data/clients';

/** Name, brand, place, platforms and colour of a client. */
export default function ClientForm({ initial, busy, submitLabel, onSubmit, onCancel }: {
  initial?: Partial<ClientDetails>; busy: boolean; submitLabel: string;
  onSubmit: (d: ClientDetails) => void; onCancel: () => void;
}) {
  const [d, setD] = useState<ClientDetails>({
    name: initial?.name ?? '', brand: initial?.brand ?? '', location: initial?.location ?? '',
    platforms: initial?.platforms ?? '', color: initial?.color ?? CLIENT_COLORS[0]!,
  });
  const set = (k: keyof ClientDetails) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value });
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); onSubmit(d); }}>
      <div className="grid-2">
        <label className="field"><span>Client name</span><input className="input" required value={d.name} onChange={set('name')} placeholder="Green Sapio" autoFocus /></label>
        <label className="field"><span>Brand or business</span><input className="input" value={d.brand} onChange={set('brand')} placeholder="Organic skincare" /></label>
        <label className="field"><span>Location</span><input className="input" value={d.location} onChange={set('location')} placeholder="Mumbai" /></label>
        <label className="field"><span>Platforms</span><input className="input" value={d.platforms} onChange={set('platforms')} placeholder="Instagram, Facebook" /></label>
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ padding: 0, marginBottom: 6, fontWeight: 600, fontSize: 14 }}>Colour</legend>
        <div className="row" style={{ gap: 8 }}>
          {CLIENT_COLORS.map((c) => (
            <button type="button" key={c} className="swatch" aria-label={`Colour ${c}`} aria-pressed={d.color.toLowerCase() === c.toLowerCase()} onClick={() => setD({ ...d, color: c })} style={{ background: c }} />
          ))}
          <label className="small row" style={{ gap: 6 }}>Other <input type="color" value={d.color} onChange={set('color')} aria-label="Pick another colour" /></label>
        </div>
      </fieldset>
      <div className="row"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
