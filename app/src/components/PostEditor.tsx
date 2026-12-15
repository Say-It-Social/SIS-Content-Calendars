import { useEffect, useState } from 'react';
import { PhotoPicker } from './Photos';
import { addPhotos, deletePhoto, watchPhotos, type Photo } from '../data/photos';
import { FORMATS, PLATFORMS, STATUSES, formatLabel, platformLabel, type Block, type Item, type Link, type Status, type ViewItem } from '../data/calendars';
import type { Member } from '../data/members';

type Draft = Pick<Item, 'title' | 'date' | 'when' | 'group' | 'format' | 'platforms' | 'caption' | 'note' | 'assignee' | 'kind'> & {
  extra: boolean; hideFromClient: boolean;
  status: Status; hashtags: string; links: Link[]; blocks: Block[];
};

export default function PostEditor({ it, members, onSave, onCancel, onDelete, cid, me }: {
  it: ViewItem; members: Member[]; cid: string; me: string;
  onSave: (patch: Partial<Item>) => Promise<void>; onCancel: () => void; onDelete: () => Promise<void>;
}) {
  const [d, setD] = useState<Draft>({
    title: it.title, date: it.date, when: it.when, group: it.group, format: it.format, platforms: it.platforms, kind: it.kind,
    caption: it.caption, note: it.note ?? null, assignee: it.assignee ?? null, status: it.effStatus,
    hashtags: it.hashtags.join(' '), links: it.links ?? [], blocks: it.blocks, extra: !!it.extra, hideFromClient: !!it.hideFromClient,
  });
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoBusy, setPhotoBusy] = useState('');
  useEffect(() => watchPhotos(cid, it.id, setPhotos), [cid, it.id]);
  const upload = async (files: File[]) => {
    setPhotoBusy(`Saving ${files.length} photo${files.length === 1 ? '' : 's'}…`); setErr('');
    try { await addPhotos(me, cid, it.id, files, photos.length ? Math.max(...photos.map((p) => p.order)) + 1 : 0); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setPhotoBusy(''); }
  };
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const save = async () => {
    if (!d.title.trim()) { setErr('Give the post a title.'); return; }
    const bad = d.links.find((l) => l.url && !/^https:\/\//.test(l.url.trim()));
    if (bad) { setErr('Creative links need to start with https://'); return; }
    setBusy(true); setErr('');
    try {
      await onSave({
        title: d.title.trim(), date: d.date || null, when: d.when?.trim() || null, group: d.group?.trim() || null,
        format: d.format, kind: d.format === 'story' ? 'story' : 'post', platforms: d.platforms,
        caption: d.caption?.trim() || null, note: d.note?.trim() || null, assignee: d.assignee || null, status: d.status,
        hashtags: [...new Set((d.hashtags.match(/#[\p{L}\p{N}_]+/gu) ?? []))],
        links: d.links.filter((l) => l.url.trim()).map((l) => ({ label: l.label.trim() || 'Link', url: l.url.trim() })),
        blocks: d.blocks.filter((b) => b.heading || b.text?.trim() || b.items?.length),
        extra: d.extra, hideFromClient: d.hideFromClient,
      });
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };

  return (
    <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label className="field">Title<input className="input" value={d.title} onChange={(e) => set('title', e.target.value)} /></label>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <label className="field" style={{ flex: 1 }}>Status
          <select className="input" value={d.status} onChange={(e) => set('status', e.target.value as Status)}>
            {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        <label className="field" style={{ flex: 1 }}>Assigned to
          <select className="input" value={d.assignee ?? ''} onChange={(e) => set('assignee', e.target.value || null)}>
            <option value="">Nobody yet</option>
            {members.map((m) => <option key={m.email} value={m.email}>{m.name || m.email}</option>)}
          </select>
        </label>
      </div>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <label className="field" style={{ flex: 1 }}>Date<input className="input" type="date" value={d.date ?? ''} onChange={(e) => set('date', e.target.value || null)} /></label>
        <label className="field" style={{ flex: 1 }}>Format
          <select className="input" value={d.format} onChange={(e) => set('format', e.target.value)}>
            {FORMATS.map((f) => <option key={f} value={f}>{formatLabel(f)}</option>)}
          </select>
        </label>
      </div>
      {!d.date && <label className="field">When, if there's no date yet<input className="input" placeholder="For example: Monday, week 2" value={d.when ?? ''} onChange={(e) => set('when', e.target.value)} /></label>}
      <label className="field">Week or phase<input className="input" value={d.group ?? ''} onChange={(e) => set('group', e.target.value)} /></label>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ marginBottom: 6 }}>Platforms</legend>
        <div className="check-row">
          {PLATFORMS.map((p) => (
            <label key={p}><input type="checkbox" checked={d.platforms.includes(p)} onChange={(e) => set('platforms', e.target.checked ? [...d.platforms, p] : d.platforms.filter((x) => x !== p))} />{platformLabel(p)}</label>
          ))}
        </div>
      </fieldset>
      <div className="check-row">
        <label><input type="checkbox" checked={d.extra} onChange={(e) => set('extra', e.target.checked)} />Extra post, outside the plan</label>
        <label><input type="checkbox" checked={d.hideFromClient} onChange={(e) => set('hideFromClient', e.target.checked)} />Keep it off the client link</label>
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
        <legend style={{ marginBottom: 6 }}>Photos</legend>
        {photos.length > 0 && (
          <div className="photo-grid">
            {photos.map((p) => (
              <div key={p.id} className="photo-thumb pending">
                <img src={p.data} alt={p.name} />
                <button type="button" className="photo-x" aria-label="Remove this photo" disabled={!!photoBusy}
                  onClick={() => { setPhotoBusy('Removing…'); void deletePhoto(me, cid, it.id, p.id).finally(() => setPhotoBusy('')); }}>×</button>
              </div>
            ))}
          </div>
        )}
        <PhotoPicker count={photos.length} pending={[]} busy={!!photoBusy} onPick={(f) => void upload(f)} onRemovePending={() => undefined} />
        {photoBusy && <span className="small muted" role="status">{photoBusy}</span>}
        <span className="small muted">Photos save as soon as you add or remove them.</span>
      </fieldset>
      <label className="field">Caption<textarea className="input" rows={6} value={d.caption ?? ''} onChange={(e) => set('caption', e.target.value)} /></label>
      <label className="field">Hashtags<input className="input" value={d.hashtags} onChange={(e) => set('hashtags', e.target.value)} /></label>
      <label className="field">Team note (never shown to the client)<textarea className="input" rows={2} value={d.note ?? ''} onChange={(e) => set('note', e.target.value)} /></label>

      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
        <legend style={{ marginBottom: 6 }}>Brief and details</legend>
        {d.blocks.map((b, i) => (
          <div key={i} className="stack" style={{ gap: 6, padding: 10, borderRadius: 12, background: 'var(--cloud)' }}>
            {b.heading !== undefined ? (
              <input className="input" aria-label="Section heading" value={b.heading} onChange={(e) => set('blocks', d.blocks.map((x, j) => (j === i ? { heading: e.target.value } : x)))} />
            ) : (
              <>
                <input className="input" aria-label="Label" placeholder="Label, for example Visual direction" value={b.label ?? ''} onChange={(e) => set('blocks', d.blocks.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <textarea className="input" aria-label="Text" rows={3}
                  value={b.items ? b.items.join('\n') : (b.text ?? '')}
                  onChange={(e) => set('blocks', d.blocks.map((x, j) => (j === i ? (x.items ? { label: x.label, items: e.target.value.split('\n') } : { label: x.label, text: e.target.value }) : x)))} />
                {b.items && <span className="small muted">One point per line</span>}
              </>
            )}
            <div><button type="button" className="btn-link small" onClick={() => set('blocks', d.blocks.filter((_, j) => j !== i))}>Remove this section</button></div>
          </div>
        ))}
        <div><button type="button" className="btn" onClick={() => set('blocks', [...d.blocks, { label: '', text: '' }])}>Add a section</button></div>
      </fieldset>

      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
        <legend style={{ marginBottom: 6 }}>Creative links (Drive, Canva, OneDrive)</legend>
        {d.links.map((l, i) => (
          <div key={i} className="row" style={{ gap: 8 }}>
            <input className="input" style={{ flex: '1 1 110px', minWidth: 0 }} aria-label="Link name" placeholder="Name" value={l.label} onChange={(e) => set('links', d.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <input className="input" style={{ flex: 1, minWidth: 0 }} aria-label="Link address" placeholder="https://" value={l.url} onChange={(e) => set('links', d.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
            <button type="button" className="btn-link small" onClick={() => set('links', d.links.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <div><button type="button" className="btn" onClick={() => set('links', [...d.links, { label: '', url: '' }])}>Add a link</button></div>
        {it.allLinks.length > (it.links?.length ?? 0) && <span className="small muted">Links saved on the old page also show here and stay as they are.</span>}
      </fieldset>

      {err && <div className="error" role="alert">{err}</div>}
      <div className="row">
        <button className="btn btn-primary" disabled={busy} type="submit">Save</button>
        <button className="btn" type="button" onClick={onCancel}>Cancel</button>
        {confirmDelete ? (
          <span className="row" style={{ gap: 8 }}><span className="small">Delete this post?</span>
            <button type="button" className="btn btn-danger" disabled={busy} onClick={() => { setBusy(true); void onDelete().catch((e: Error) => { setErr(e.message); setBusy(false); }); }}>Delete</button>
            <button type="button" className="btn-link small" onClick={() => setConfirmDelete(false)}>Keep it</button></span>
        ) : <button type="button" className="btn-link small" style={{ marginLeft: 'auto' }} onClick={() => setConfirmDelete(true)}>Delete post</button>}
      </div>
    </form>
  );
}
