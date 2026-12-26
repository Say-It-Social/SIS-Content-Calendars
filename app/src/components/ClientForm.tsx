import { useState } from 'react';
import { CLIENT_COLORS, type ClientDetails } from '../data/clients';

/** Name, brand, place, platforms and colour of a client. */
export default function ClientForm({ initial, busy, submitLabel, onSubmit, onCancel }: {
  initial?: Partial<ClientDetails>; busy: boolean; submitLabel: string;
  onSubmit: (d: ClientDetails) => void; onCancel: () => void;
}) {
  const [d, setD] = useState<ClientDetails>({
    name: initial?.name ?? '', brand: initial?.brand ?? '', location: initial?.location ?? '',
    platforms: initial?.platforms ?? '', color: initial?.color ?? CLIENT_COLORS[0]!, logo: initial?.logo ?? null, whatsapp: initial?.whatsapp ?? '',
  });
  const [logoErr, setLogoErr] = useState('');
  const pickLogo = async (file?: File) => {
    setLogoErr('');
    if (!file) return;
    try { setD((x) => ({ ...x, logo: null })); const logo = await shrinkLogo(file); setD((x) => ({ ...x, logo })); }
    catch (e) { setLogoErr((e as Error).message); }
  };
  const set = (k: keyof ClientDetails) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value });
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); onSubmit(d); }}>
      <div className="grid-2">
        <label className="field"><span>Client name</span><input className="input" required value={d.name} onChange={set('name')} placeholder="Green Sapio" autoFocus /></label>
        <label className="field"><span>Brand or business</span><input className="input" value={d.brand} onChange={set('brand')} placeholder="Organic skincare" /></label>
        <label className="field"><span>Location</span><input className="input" value={d.location} onChange={set('location')} placeholder="Mumbai" /></label>
        <label className="field"><span>Platforms</span><input className="input" value={d.platforms} onChange={set('platforms')} placeholder="Instagram, Facebook" /></label>
        <label className="field"><span>WhatsApp number for approvals</span><input className="input" type="tel" value={d.whatsapp ?? ''} onChange={set('whatsapp')} placeholder="+91 98765 43210" />
          <span className="small muted">Remind on WhatsApp opens a chat with this number. Only the team sees it.</span></label>
      </div>
      <div className="field">
        <span>Logo</span>
        <div className="row" style={{ gap: 12 }}>
          {d.logo && <img src={d.logo} alt="Logo preview" style={{ height: 48, maxWidth: 160, objectFit: 'contain', background: '#fff', border: '1px solid #e3e8e8', borderRadius: 8, padding: 3 }} />}
          <label className="btn" style={{ cursor: 'pointer' }}>{d.logo ? 'Change logo' : 'Upload logo'}
            <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {d.logo && <button type="button" className="btn-link small" onClick={() => setD({ ...d, logo: null })}>Remove logo</button>}
        </div>
        {logoErr && <span className="small" style={{ color: 'var(--warn-text)' }}>{logoErr}</span>}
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

/** Makes a small copy of the logo (at most 480 by 240) so it can be kept with the client. */
async function shrinkLogo(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Pick a picture file, like a PNG or JPG.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error("That picture couldn't be opened.")); img.src = url; });
    const w0 = img.naturalWidth || 480, h0 = img.naturalHeight || 240;
    const scale = Math.min(1, 480 / w0, 240 / h0);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w0 * scale)); canvas.height = Math.max(1, Math.round(h0 * scale));
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    let out = canvas.toDataURL('image/png');
    if (out.length > 200_000) out = canvas.toDataURL('image/jpeg', 0.85);
    if (out.length > 300_000) throw new Error('That logo is too detailed to keep. Try a smaller PNG or JPG.');
    return out;
  } finally { URL.revokeObjectURL(url); }
}
