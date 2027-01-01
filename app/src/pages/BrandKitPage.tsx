import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMember } from '../auth';
import { useClient } from '../data/useCalendar';
import {
  addAsset, deleteAsset, inkOn, isWebAddress, MAX_FILE_KB, normalHex, normalUrl, prepareImage, readAssetFile, saveNotes, updateAsset, addGuide, updateGuide, preparePdf, readGuide, MAX_PDF_MB,
  watchAssets, watchNotes, type Asset, type AssetInput, type AssetKind, type BrandNotes, type PreparedFile, type PreparedPdf,
} from '../data/brandKit';
import { COLOR_GROUPS } from '../data/brandKit';
import ClientMark from '../components/ClientMark';
import Modal from '../components/Modal';
import Icon from '../components/Icon';
import './calendar.css';
import './brandkit.css';

const KINDS: Record<AssetKind, { title: string; one: string; add: string; empty: string }> = {
  guide: { title: 'Brand guidelines', one: 'guidelines file', add: 'Upload guidelines', empty: 'No guidelines yet. Upload the brand guidelines PDF, or add a Drive link if it\'s very large.' },
  logo: { title: 'Logos', one: 'logo', add: 'Add a logo', empty: 'No logo files yet. Add the main logo and any white, dark or icon versions.' },
  color: { title: 'Brand colours', one: 'colour', add: 'Add a colour', empty: 'No colours yet. Add each brand colour with its code.' },
  font: { title: 'Fonts', one: 'font', add: 'Add a font', empty: 'No fonts yet. Add the font names and where to download them.' },
  link: { title: 'Raw footage and folders', one: 'link', add: 'Add a link', empty: 'No links yet. Add Drive folders with raw footage, shoot photos or originals.' },
  creative: { title: 'Past creatives', one: 'creative', add: 'Add a creative', empty: 'No past creatives yet. Add posts and designs that worked well, as a reference.' },
};
const blank = (kind: AssetKind): AssetInput => ({ kind, label: '', value: kind === 'color' ? '#' : '', note: '', date: '', platform: '', group: kind === 'color' ? 'primary' : '' });
const kb = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
const typeName = (mime: string) => ({ 'image/svg+xml': 'SVG', 'image/png': 'PNG', 'image/jpeg': 'JPG', 'image/webp': 'WebP', 'image/gif': 'GIF' }[mime] ?? 'File');
const fmtDate = (d: string) => {
  if (!d) return '';
  const day = d.length === 10;
  return new Date((day ? d : d + '-01') + 'T00:00:00').toLocaleDateString('en-IN', day ? { day: 'numeric', month: 'short', year: 'numeric' } : { month: 'long', year: 'numeric' });
};
const logoBg = (a: Asset, bg: string) => (bg === 'auto' ? (a.file?.light ? 'dark' : 'light') : bg);
/** Colours in their groups (primary, secondary, neutrals). Colours with no group come last, headed "Other colours" only when other groups are shown. */
function colorGroups(colors: Asset[]) {
  const out: { key: string; title: string; items: Asset[] }[] = COLOR_GROUPS.map((g) => ({ key: g.key as string, title: g.title as string, items: colors.filter((c) => c.group === g.key) })).filter((g) => g.items.length);
  const rest = colors.filter((c) => !COLOR_GROUPS.some((g) => g.key === c.group));
  if (rest.length) out.push({ key: 'other', title: out.length ? 'Other colours' : '', items: rest });
  return out;
}
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

async function download(client: string, a: Asset) {
  const data = await readAssetFile(client, a.id);
  if (!data) throw new Error('That file is no longer here.');
  const el = document.createElement('a');
  el.href = data; el.download = a.file?.name || `${a.label || a.kind}`;
  document.body.appendChild(el); el.click(); el.remove();
}

/** Opens a guidelines PDF in a new tab, or saves it. The tab is opened first so the browser doesn't block it. */
async function openPdf(client: string, a: Asset, how: 'open' | 'download') {
  const tab = how === 'open' ? window.open('', '_blank') : null;
  try {
    const url = URL.createObjectURL(await readGuide(client, a));
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
    if (tab) { tab.location.href = url; return; }
    const el = document.createElement('a');
    el.href = url; el.download = a.file?.name || `${a.label}.pdf`;
    document.body.appendChild(el); el.click(); el.remove();
  } catch (e) { tab?.close(); throw e; }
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
  const [editNotes, setEditNotes] = useState<string | null>(null);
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
  const open = (a: Asset) => setForm({ id: a.id, input: { kind: a.kind, label: a.label, value: a.value, note: a.note, date: a.date, platform: a.platform, group: a.group ?? '' }, asset: a });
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
        {head('guide')}
        {of('guide').length ? of('guide').map((a) => (
          <div key={a.id} className="kit-row">
            <div className="kit-pdf" aria-hidden="true">{a.file ? 'PDF' : <Icon name="external" size={20} />}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="row between" style={{ gap: 6 }}><strong>{a.label}</strong>{editBtn(a)}</div>
              <div className="small muted">{[a.file ? `PDF · ${kb(a.file.size)}` : `Link on ${host(a.value)}`, a.note].filter(Boolean).join(' · ')}</div>
              <div className="row" style={{ gap: 14 }}>
                {a.file ? <>
                  <button className="btn-link small" disabled={busy === 'open' + a.id} onClick={() => void run('open' + a.id, () => openPdf(slug, a, 'open'))}>{busy === 'open' + a.id ? 'Opening…' : 'Open'}</button>
                  <button className="btn-link small" disabled={busy === 'dl' + a.id} onClick={() => void run('dl' + a.id, () => openPdf(slug, a, 'download'))}>{busy === 'dl' + a.id ? 'Getting it…' : 'Download'}</button>
                </> : <a className="small" href={a.value} target="_blank" rel="noreferrer">Open on {host(a.value)} <Icon name="external" size={13} /></a>}
              </div>
            </div>
          </div>
        )) : empty('guide')}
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
        {of('color').length ? colorGroups(of('color')).map(({ key, title, items }) => (
          <div key={key} className="stack" style={{ gap: 8 }}>
          {title && <div className="sec-label">{title}</div>}
          <div className="kit-colors">
            {items.map((a) => (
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
          </div>
        )) : empty('color')}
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

      {(notes?.text || canEdit) && (
        <section className="card stack">
          <div className="row between kit-head">
            <h2 style={{ fontSize: 18 }}>Notes</h2>
            {canEdit && editNotes === null && <button className="btn btn-sm" onClick={() => setEditNotes(notes?.text ?? '')}>{notes?.text ? 'Edit notes' : 'Add notes'}</button>}
          </div>
          {editNotes !== null ? (
            <form className="stack" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); void run('notes', async () => { await saveNotes(me, slug, editNotes); setEditNotes(null); }); }}>
              <textarea className="input kit-notes-input" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} autoFocus aria-label="Notes" placeholder="Anything the team should know that isn't in the guidelines" />
              <div className="row"><button className="btn btn-primary" disabled={busy === 'notes'}>{busy === 'notes' ? 'Saving…' : 'Save notes'}</button><button type="button" className="btn" onClick={() => setEditNotes(null)}>Cancel</button></div>
            </form>
          ) : notes?.text ? <div className="kit-notes">{notes.text}</div>
            : <p className="small muted" style={{ margin: 0 }}>Anything the team should know that isn't in the guidelines.</p>}
        </section>
      )}

      {form && form.input.kind === 'guide' && <GuideForm client={slug} me={me} initial={form} onClose={() => { setForm(null); setErr(''); }} />}
      {form && form.input.kind !== 'guide' && <AssetForm client={slug} me={me} initial={form} onClose={() => { setForm(null); setErr(''); }} />}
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
  const k = d.kind as Exclude<AssetKind, 'guide'>;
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
          {k === 'color' && (
            <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend style={{ padding: 0, marginBottom: 6, fontWeight: 600, fontSize: 13 }}>Type</legend>
              <div className="seg kit-seg" role="radiogroup" aria-label="Colour type">
                {COLOR_GROUPS.map((g) => <button key={g.key} type="button" role="radio" aria-checked={d.group === g.key} aria-pressed={d.group === g.key} onClick={() => setD({ ...d, group: g.key })}>{g.one}</button>)}
              </div>
            </fieldset>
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


function GuideForm({ client, me, initial, onClose }: { client: string; me: string; initial: { id?: string; input: AssetInput; asset?: Asset }; onClose: () => void }) {
  const [d, setD] = useState<AssetInput>(initial.input);
  const [pdf, setPdf] = useState<PreparedPdf | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const old = initial.asset;
  const pick = async (f?: File) => {
    if (!f) return;
    setErr(''); setBusy('file');
    try { const p = await preparePdf(f); setPdf(p); if (!d.label) setD((x) => ({ ...x, label: f.name.replace(/\.pdf$/i, '') })); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  const save = async () => {
    setErr(''); setBusy('save');
    const onProgress = (done: number, all: number) => setProgress(all > 1 ? `Uploading part ${done} of ${all}…` : 'Uploading…');
    try {
      const input = { ...d, value: normalUrl(d.value) };
      if (old) await updateGuide(me, client, old, input, pdf, onProgress); else await addGuide(me, client, input, pdf, onProgress);
      onClose();
    } catch (e) { setErr((e as Error).message); setBusy(''); setProgress(''); }
  };
  const fileName = pdf?.meta.name ?? old?.file?.name;
  return (
    <Modal title={old ? 'Edit guidelines' : 'Upload brand guidelines'} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {err && <div className="error" role="alert">{err}</div>}
        <div className="field">
          <span>Guidelines PDF</span>
          <div className="row" style={{ gap: 12 }}>
            {fileName && <span className="kit-pdf-name"><span className="kit-pdf small-pdf" aria-hidden="true">PDF</span>{fileName} · {kb(pdf?.meta.size ?? old!.file!.size)}</span>}
            <label className="btn" style={{ cursor: 'pointer' }}>{busy === 'file' ? 'Reading…' : fileName ? 'Choose another PDF' : 'Choose the PDF'}
              <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          </div>
          <span className="small muted" style={{ fontWeight: 400 }}>PDFs up to {MAX_PDF_MB} MB. For a bigger file, keep it in Drive and paste the link below instead.</span>
        </div>
        <div className="grid-2">
          <label className="field"><span>Name</span><input className="input" value={d.label} onChange={(e) => setD({ ...d, label: e.target.value })} placeholder="Brand guidelines 2026" /></label>
          <label className="field"><span>{fileName ? 'Drive link too (optional)' : 'Or a link to it'}</span><input className="input" inputMode="url" value={d.value} onChange={(e) => setD({ ...d, value: e.target.value })} placeholder="drive.google.com/…" /></label>
        </div>
        <label className="field"><span>Note (optional)</span><input className="input" value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} placeholder="From the client, updated Nov 2026" /></label>
        <div className="row"><button className="btn btn-primary" disabled={!!busy}>{busy === 'save' ? (progress || 'Saving…') : old ? 'Save changes' : 'Upload guidelines'}</button><button type="button" className="btn" onClick={onClose} disabled={busy === 'save'}>Cancel</button></div>
      </form>
      {old && (
        <div className="danger-zone stack" style={{ gap: 8 }}>
          {confirmDel ? (
            <>
              <span className="small">This removes {old.label} from the brand kit{old.file ? ', with its PDF' : ''}. It can't be undone.</span>
              <div className="row">
                <button className="btn btn-danger" disabled={!!busy} onClick={() => { setBusy('del'); deleteAsset(me, client, old).then(onClose, (e: Error) => { setErr(e.message); setBusy(''); }); }}>{busy === 'del' ? 'Deleting…' : 'Delete'}</button>
                <button className="btn-link small" onClick={() => setConfirmDel(false)}>Cancel</button>
              </div>
            </>
          ) : <div><button className="btn-link small" style={{ color: 'var(--danger)' }} onClick={() => setConfirmDel(true)}>Delete these guidelines</button></div>}
        </div>
      )}
    </Modal>
  );
}
