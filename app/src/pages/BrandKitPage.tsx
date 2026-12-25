import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMember } from '../auth';
import { useClient } from '../data/useCalendar';
import {
  addAsset, deleteAsset, inkOn, isWebAddress, MAX_FILE_KB, normalHex, normalUrl, prepareImage, readAssetFile, saveGuidelines, updateAsset, GUIDE_FIELDS, hasGuidelines,
  watchAssets, watchNotes, type Asset, type AssetInput, type AssetKind, type BrandNotes, type GuideKey, type PreparedFile,
} from '../data/brandKit';
import ClientMark from '../components/ClientMark';
import Modal from '../components/Modal';
import Icon from '../components/Icon';
import './calendar.css';
import './brandkit.css';

const KINDS: Record<AssetKind, { title: string; one: string; add: string; empty: string }> = {
  logo: { title: 'Logos', one: 'logo', add: 'Add a logo', empty: 'No logo files yet. Add the main logo and any white, dark or icon versions.' },
  color: { title: 'Brand colours', one: 'colour', add: 'Add a colour', empty: 'No colours yet. Add each brand colour with its code.' },
  font: { title: 'Fonts', one: 'font', add: 'Add a font', empty: 'No fonts yet. Add the font names and where to download them.' },
  link: { title: 'Raw footage and folders', one: 'link', add: 'Add a link', empty: 'No links yet. Add Drive folders with raw footage, shoot photos or originals.' },
  creative: { title: 'Past creatives', one: 'creative', add: 'Add a creative', empty: 'No past creatives yet. Add posts and designs that worked well, as a reference.' },
};
const blank = (kind: AssetKind): AssetInput => ({ kind, label: '', value: kind === 'color' ? '#' : '', note: '', date: '', platform: '' });
const kb = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
const typeName = (mime: string) => ({ 'image/svg+xml': 'SVG', 'image/png': 'PNG', 'image/jpeg': 'JPG', 'image/webp': 'WebP', 'image/gif': 'GIF' }[mime] ?? 'File');
const fmtDate = (d: string) => {
  if (!d) return '';
  const day = d.length === 10;
  return new Date((day ? d : d + '-01') + 'T00:00:00').toLocaleDateString('en-IN', day ? { day: 'numeric', month: 'short', year: 'numeric' } : { month: 'long', year: 'numeric' });
};
const logoBg = (a: Asset, bg: string) => (bg === 'auto' ? (a.file?.light ? 'dark' : 'light') : bg);
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

async function download(client: string, a: Asset) {
  const data = await readAssetFile(client, a.id);
  if (!data) throw new Error('That file is no longer here.');
  const el = document.createElement('a');
  el.href = data; el.download = a.file?.name || `${a.label || a.kind}`;
  document.body.appendChild(el); el.click(); el.remove();
}

function useCopy(): [string, (key: string, text: string) => void] {
  const [done, setDone] = useState('');
  const t = useRef<number>(0);
  return [done, (key, text) => { void navigator.clipboard.writeText(text).then(() => { setDone(key); clearTimeout(t.current); t.current = window.setTimeout(() => setDone(''), 1800); }); }];
}

export default function BrandKitPage() {
  const { slug = '' } = useParams();
  const { member, me } = useMember();
  const { client, err: clientErr } = useClient(slug);
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [notes, setNotes] = useState<BrandNotes | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [form, setForm] = useState<{ id?: string; input: AssetInput; asset?: Asset } | null>(null);
  const [big, setBig] = useState<Asset | null>(null);
  const [bg, setBg] = useState<'auto' | 'light' | 'dark' | 'check'>('auto');
  const [copied, copy] = useCopy();
  const [editGuide, setEditGuide] = useState(false);
  const [busy, setBusy] = useState('');
  useEffect(() => watchAssets(slug, setAssets, (e) => setErr(e.message)), [slug]);
  useEffect(() => watchNotes(slug, setNotes), [slug]);

  const canEdit = member.role === 'admin' || member.role === 'member';
  if (clientErr) return <div className="error" role="alert">{clientErr}</div>;
  if (client === undefined || assets === null) return <p className="muted">Loading…</p>;
  if (client === null) return <div className="card stack"><h2>This client isn't here</h2><p style={{ margin: 0 }}><Link to="/clients">Back to clients</Link></p></div>;

  const of = (k: AssetKind) => assets.filter((a) => a.kind === k);
  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label); setErr('');
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(''); }
  };
  const open = (a: Asset) => setForm({ id: a.id, input: { kind: a.kind, label: a.label, value: a.value, note: a.note, date: a.date, platform: a.platform }, asset: a });
  const head = (k: AssetKind, extra?: React.ReactNode) => (
    <div className="row between kit-head">
      <h2 style={{ fontSize: 18 }}>{KINDS[k].title}{of(k).length > 0 && <span className="muted kit-count"> {of(k).length}</span>}</h2>
      <div className="row" style={{ gap: 8 }}>{extra}{canEdit && <button className="btn btn-sm" onClick={() => { setErr(''); setForm({ input: blank(k) }); }}><Icon name="plus" size={16} /> {KINDS[k].add}</button>}</div>
    </div>
  );
  const empty = (k: AssetKind) => <p className="small muted" style={{ margin: 0 }}>{KINDS[k].empty}</p>;
  const editBtn = (a: Asset) => canEdit && <button className="btn-link small" aria-label={`Edit ${a.label || KINDS[a.kind].one}`} onClick={() => { setErr(''); open(a); }}>Edit</button>;

  return (
    <>
      <div className="crumbs"><Link to="/clients">Clients</Link> / <Link to={`/clients/${slug}`}>{client.name}</Link> / Brand kit</div>
      <div className="cal-head">
        <div className="cal-id">
          <ClientMark name={client.name} color={client.color} logo={client.logo} />
          <div><h1 style={{ fontSize: 28, lineHeight: '34px' }}>Brand kit</h1><div className="muted">{client.name}. Only your team sees this. It isn't on the client link.</div></div>
        </div>
        <button className="btn mobile-full no-print" onClick={() => window.print()}>Print or save as PDF</button>
      </div>
      {err && !form && <div className="error" role="alert">{err}</div>}

      <section className="card stack kit-guide">
        <div className="row between kit-head">
          <h2 style={{ fontSize: 18 }}>Brand guidelines</h2>
          {canEdit && <button className="btn btn-sm" onClick={() => setEditGuide(true)}>{hasGuidelines(notes) ? 'Edit guidelines' : 'Add guidelines'}</button>}
        </div>
        {notes?.fileUrl && <p className="small" style={{ margin: 0 }}><a href={notes.fileUrl} target="_blank" rel="noreferrer">Open the full guidelines document on {host(notes.fileUrl)} <Icon name="external" size={13} /></a></p>}
        {hasGuidelines(notes) ? (
          <div className="kit-guide-grid">
            {GUIDE_FIELDS.filter((f) => notes?.sections?.[f.key]?.trim()).map((f) => (
              <div key={f.key} className="kit-guide-item"><div className="sec-label">{f.title}</div><div className="kit-notes">{notes!.sections![f.key]}</div></div>
            ))}
            {notes?.text?.trim() && <div className="kit-guide-item"><div className="sec-label">Other notes</div><div className="kit-notes">{notes.text}</div></div>}
          </div>
        ) : <p className="small muted" style={{ margin: 0 }}>No guidelines yet. Add the brand's story, audience, tone of voice, do's and don'ts, logo and colour rules, photo style, captions and contacts.</p>}
      </section>

      <section className="card stack">
        {head('logo', of('logo').length > 0 && (
          <div className="seg" role="group" aria-label="Logo background">
            {(['auto', 'light', 'dark', 'check'] as const).map((b) => <button key={b} type="button" aria-pressed={bg === b} onClick={() => setBg(b)}>{{ auto: 'Best fit', light: 'Light', dark: 'Dark', check: 'See-through' }[b]}</button>)}
          </div>
        ))}
        {of('logo').length ? (
          <div className="kit-grid">
            {of('logo').map((a) => (
              <div key={a.id} className="kit-tile">
                <button type="button" className={`kit-logo bg-${logoBg(a, bg)}`} onClick={() => setBig(a)} aria-label={`Open ${a.label}`}>{a.thumb && <img src={a.thumb} alt="" />}</button>
                <div className="kit-tile-body">
                  <div className="row between" style={{ gap: 6 }}><strong>{a.label}</strong>{editBtn(a)}</div>
                  {a.file && <div className="small muted">{typeName(a.file.mime)} · {a.file.w}×{a.file.h} · {kb(a.file.size)}</div>}
                  {a.note && <div className="small">{a.note}</div>}
                  <div className="row" style={{ gap: 12 }}>
                    <button className="btn-link small" disabled={busy === a.id} onClick={() => void run(a.id, () => download(slug, a))}>{busy === a.id ? 'Getting it…' : 'Download'}</button>
                    {a.value && <a className="small" href={a.value} target="_blank" rel="noreferrer">Original</a>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : empty('logo')}
      </section>

      <section className="card stack">
        {head('color', of('color').length > 1 && <button className="btn-link small" onClick={() => copy('all', of('color').map((c) => `${c.label} ${c.value}`).join('\n'))}>{copied === 'all' ? 'Copied all' : 'Copy all codes'}</button>)}
        {of('color').length ? (
          <div className="kit-colors">
            {of('color').map((a) => (
              <div key={a.id} className="kit-color">
                <button type="button" className="kit-swatch" style={{ background: a.value, color: inkOn(a.value) }} onClick={() => copy(a.id, a.value)} aria-label={`Copy ${a.value}`}>
                  <span>{copied === a.id ? 'Copied' : a.value}</span>
                </button>
                <div className="kit-tile-body">
                  <div className="row between" style={{ gap: 6 }}><strong>{a.label}</strong>{editBtn(a)}</div>
                  {a.note && <div className="small muted">{a.note}</div>}
                </div>
              </div>
            ))}
          </div>
        ) : empty('color')}
      </section>

      <div className="kit-two">
        <section className="card stack">
          {head('font')}
          {of('font').length ? of('font').map((a) => (
            <div key={a.id} className="kit-row">
              <div className="kit-font-sample" style={{ fontFamily: `"${a.label}", var(--font-head)` }} aria-hidden="true">Aa</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row between" style={{ gap: 6 }}><strong>{a.label}</strong>{editBtn(a)}</div>
                {a.note && <div className="small muted">{a.note}</div>}
                {a.value && <a className="small" href={a.value} target="_blank" rel="noreferrer">Download from {host(a.value)} <Icon name="external" size={13} /></a>}
              </div>
            </div>
          )) : empty('font')}
        </section>

        <section className="card stack">
          {head('link')}
          {of('link').length ? of('link').map((a) => (
            <div key={a.id} className="kit-row">
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row between" style={{ gap: 6 }}><strong>{a.label}</strong>{editBtn(a)}</div>
                <div className="small muted">{[fmtDate(a.date), a.note].filter(Boolean).join(' · ')}</div>
                <div className="row" style={{ gap: 14 }}>
                  <a className="small" href={a.value} target="_blank" rel="noreferrer">Open on {host(a.value)} <Icon name="external" size={13} /></a>
                  <button className="btn-link small" onClick={() => copy(a.id, a.value)}>{copied === a.id ? 'Copied' : 'Copy link'}</button>
                </div>
              </div>
            </div>
          )) : empty('link')}
        </section>
      </div>

      <section className="card stack">
        {head('creative')}
        {of('creative').length ? (
          <div className="kit-grid creatives">
            {of('creative').map((a) => (
              <div key={a.id} className="kit-tile">
                {a.thumb ? <button type="button" className="kit-creative" onClick={() => setBig(a)} aria-label={`Open ${a.label || 'creative'}`}><img src={a.thumb} alt="" loading="lazy" /></button>
                  : <a className="kit-creative kit-creative-link" href={a.value} target="_blank" rel="noreferrer"><Icon name="external" size={22} /><span className="small">{host(a.value)}</span></a>}
                <div className="kit-tile-body">
                  <div className="row between" style={{ gap: 6 }}><strong>{a.label || 'Untitled'}</strong>{editBtn(a)}</div>
                  <div className="small muted">{[a.platform, fmtDate(a.date)].filter(Boolean).join(' · ')}</div>
                  {a.note && <div className="small">{a.note}</div>}
                  {a.thumb && a.value && <a className="small" href={a.value} target="_blank" rel="noreferrer">Open the post</a>}
                </div>
              </div>
            ))}
          </div>
        ) : empty('creative')}
      </section>

      {editGuide && <GuidelinesForm client={slug} me={me} notes={notes ?? null} onClose={() => setEditGuide(false)} />}
      {form && <AssetForm client={slug} me={me} initial={form} onClose={() => { setForm(null); setErr(''); }} />}
      {big && <BigView client={slug} asset={big} bg={big.kind === 'logo' ? logoBg(big, bg) : 'light'} onClose={() => setBig(null)} />}
    </>
  );
}

/** Shows an uploaded file large. The whole file is fetched only now. */
function BigView({ client, asset, bg, onClose }: { client: string; asset: Asset; bg: string; onClose: () => void }) {
  const [data, setData] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { readAssetFile(client, asset.id).then((d) => (d ? setData(d) : setErr('That file is no longer here.')), (e: Error) => setErr(e.message)); }, [client, asset.id]);
  return (
    <Modal title={asset.label || 'Creative'} wide onClose={onClose}
      footer={data && <a className="btn" href={data} download={asset.file?.name || asset.label}>Download</a>}>
      {err ? <div className="error">{err}</div> : <div className={`kit-big bg-${bg}`}>{data ? <img src={data} alt="" /> : asset.thumb && <img src={asset.thumb} alt="" style={{ filter: 'blur(2px)' }} />}</div>}
      {asset.file && <p className="small muted" style={{ margin: 0 }}>{asset.file.name} · {asset.file.w}×{asset.file.h} · {kb(asset.file.size)}</p>}
    </Modal>
  );
}

function AssetForm({ client, me, initial, onClose }: { client: string; me: string; initial: { id?: string; input: AssetInput; asset?: Asset }; onClose: () => void }) {
  const [d, setD] = useState<AssetInput>(initial.input);
  const [file, setFile] = useState<{ prepared: PreparedFile; shrunk: boolean } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const k = d.kind;
  const editing = !!initial.id;
  const hasPic = k === 'logo' || k === 'creative';
  const set = (key: keyof AssetInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setD({ ...d, [key]: e.target.value });
  const pick = async (f?: File) => {
    if (!f) return;
    setErr(''); setBusy('file');
    try {
      const prepared = await prepareImage(f, k as 'logo' | 'creative');
      setFile({ prepared, shrunk: prepared.meta.size !== f.size });
      if (!d.label && k === 'logo') setD((x) => ({ ...x, label: x.label || 'Main logo' }));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  const save = async () => {
    setErr(''); setBusy('save');
    try {
      const out = { ...d, value: k === 'color' ? normalHex(d.value) || d.value : normalUrl(d.value) };
      if (editing) await updateAsset(me, client, initial.id!, out, file?.prepared);
      else await addAsset(me, client, out, file?.prepared);
      onClose();
    } catch (e) { setErr((e as Error).message); setBusy(''); }
  };
  const hex = normalHex(d.value);
  const preview = file?.prepared.thumb ?? initial.asset?.thumb;
  const title = `${editing ? 'Edit' : 'Add a'} ${KINDS[k].one}`;
  return (
    <Modal title={title} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {err && <div className="error" role="alert">{err}</div>}
        {hasPic && (
          <div className="field">
            <span>{k === 'logo' ? 'Logo file' : 'Picture'}</span>
            <div className="row" style={{ gap: 12 }}>
              {preview && <img src={preview} alt="Preview" className={`kit-preview${k === 'logo' ? ' bg-check' : ''}`} />}
              <label className="btn" style={{ cursor: 'pointer' }}>{busy === 'file' ? 'Reading…' : preview ? 'Choose another file' : 'Choose a file'}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
            </div>
            <span className="small muted" style={{ fontWeight: 400 }}>
              {file?.shrunk ? `This file was over ${MAX_FILE_KB} KB, so a smaller copy is kept. Keep the full-size original in Drive and add its link below.`
                : `PNG, JPG, WebP or SVG. Files up to ${MAX_FILE_KB} KB are kept exactly as they are.`}
            </span>
          </div>
        )}
        <div className="grid-2">
          <label className="field"><span>{{ logo: 'Name', color: 'Colour name', font: 'Font name', link: 'What it is', creative: 'Title' }[k]}</span>
            <input className="input" value={d.label} onChange={set('label')} autoFocus={!hasPic}
              placeholder={{ logo: 'Main logo, White version, Icon', color: 'Primary teal', font: 'Montserrat', link: 'Raw footage, 19 Dec shoot', creative: 'MRI myths carousel' }[k]} /></label>
          {k === 'color' && (
            <label className="field"><span>Colour code</span>
              <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                <input className="input" style={{ flex: 1, minWidth: 0 }} value={d.value} onChange={set('value')} placeholder="#00B8B5" />
                <input type="color" aria-label="Pick the colour" value={hex || '#000000'} onChange={(e) => setD({ ...d, value: e.target.value.toUpperCase() })} className="kit-picker" />
              </div>
            </label>
          )}
          {(k === 'link' || k === 'font' || k === 'logo' || k === 'creative') && (
            <label className="field"><span>{{ link: 'Link', font: 'Download link (optional)', logo: 'Link to the original (optional)', creative: file || initial.asset?.thumb ? 'Link to the post (optional)' : 'Link (if no picture)' }[k]}</span>
              <input className="input" inputMode="url" value={d.value} onChange={set('value')} placeholder={k === 'font' ? 'fonts.google.com/…' : 'drive.google.com/…'} /></label>
          )}
          {(k === 'link' || k === 'creative') && (
            <label className="field"><span>{k === 'link' ? 'Shoot or upload date (optional)' : 'Month it went out (optional)'}</span>
              <input className="input" type={k === 'link' ? 'date' : 'month'} value={d.date} onChange={set('date')} /></label>
          )}
          {k === 'creative' && (
            <label className="field"><span>Platform (optional)</span>
              <select className="input" value={d.platform} onChange={set('platform')}>
                <option value="">Not set</option>{['Instagram', 'Facebook', 'LinkedIn', 'YouTube', 'Print', 'Website', 'Other'].map((p) => <option key={p}>{p}</option>)}
              </select></label>
          )}
        </div>
        <label className="field"><span>{{ logo: 'When to use it (optional)', color: 'Where to use it (optional)', font: 'Used for (optional)', link: 'Note (optional)', creative: 'Why it worked (optional)' }[k]}</span>
          <input className="input" value={d.note} onChange={set('note')}
            placeholder={{ logo: 'On dark backgrounds', color: 'Headings and buttons', font: 'Headings', link: 'Edited cuts in the Final folder', creative: 'Most saves in November' }[k]} /></label>
        {k === 'color' && d.value.length > 1 && !hex && <span className="small" style={{ color: 'var(--warn-text)' }}>Enter a code like #00B8B5.</span>}
        {(k === 'link' || k === 'font') && d.value && !isWebAddress(normalUrl(d.value)) && <span className="small" style={{ color: 'var(--warn-text)' }}>That doesn't look like a web address yet.</span>}
        <div className="row"><button className="btn btn-primary" disabled={!!busy}>{busy === 'save' ? 'Saving…' : editing ? 'Save changes' : KINDS[k].add}</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
      </form>
      {editing && initial.asset && (
        <div className="danger-zone stack" style={{ gap: 8 }}>
          {confirmDel ? (
            <>
              <span className="small">This removes {initial.asset.label || `this ${KINDS[k].one}`} from the brand kit{initial.asset.file ? ', with its file' : ''}. It can't be undone.</span>
              <div className="row">
                <button className="btn btn-danger" disabled={!!busy} onClick={() => { setBusy('del'); deleteAsset(me, client, initial.asset!).then(onClose, (e: Error) => { setErr(e.message); setBusy(''); }); }}>{busy === 'del' ? 'Deleting…' : 'Delete'}</button>
                <button className="btn-link small" onClick={() => setConfirmDel(false)}>Cancel</button>
              </div>
            </>
          ) : <div><button className="btn-link small" style={{ color: 'var(--danger)' }} onClick={() => setConfirmDel(true)}>Delete this {KINDS[k].one}</button></div>}
        </div>
      )}
    </Modal>
  );
}

function GuidelinesForm({ client, me, notes, onClose }: { client: string; me: string; notes: BrandNotes | null; onClose: () => void }) {
  const [sections, setSections] = useState<Partial<Record<GuideKey, string>>>({ ...(notes?.sections ?? {}) });
  const [text, setText] = useState(notes?.text ?? '');
  const [fileUrl, setFileUrl] = useState(notes?.fileUrl ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setErr(''); setBusy(true);
    try { await saveGuidelines(me, client, { sections, text, fileUrl }); onClose(); } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <Modal title="Brand guidelines" wide onClose={onClose}
      footer={<><button className="btn btn-primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save guidelines'}</button><button className="btn" onClick={onClose}>Cancel</button><span className="small muted">Fill in only what you know. Empty headings stay hidden.</span></>}>
      <div className="stack" style={{ gap: 14 }}>
        {err && <div className="error" role="alert">{err}</div>}
        <label className="field"><span>Link to the full guidelines document (optional)</span>
          <input className="input" inputMode="url" value={fileUrl} onChange={(e) => setFileUrl(e.target.value)} placeholder="drive.google.com/…" /></label>
        <div className="kit-guide-form">
          {GUIDE_FIELDS.map((f, i) => (
            <label key={f.key} className="field"><span>{f.title}</span>
              <textarea className="input kit-guide-input" value={sections[f.key] ?? ''} autoFocus={i === 0}
                onChange={(e) => setSections((x) => ({ ...x, [f.key]: e.target.value }))} placeholder={f.hint} /></label>
          ))}
          <label className="field"><span>Other notes</span>
            <textarea className="input kit-guide-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Anything else the team should know" /></label>
        </div>
      </div>
    </Modal>
  );
}
