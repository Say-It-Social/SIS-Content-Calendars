import { useState } from 'react';
import Modal from './Modal';
import { PhotoPicker } from './Photos';
import { FORMATS, PLATFORMS, STATUSES, addItems, blankItem, formatLabel, platformLabel, type Status, type ViewItem } from '../data/calendars';
import { addPhotos } from '../data/photos';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Adds a post that wasn't in the plan, like an unplanned school activity, with the photos it's made from. */
export default function ExtraPostForm({ me, cid, items, onClose, onAdded, date: startDate }: {
  me: string; cid: string; items: ViewItem[]; onClose: () => void; onAdded: (id: string) => void; date?: string;
}) {
  // The calendar's usual platforms, so the new post starts with the same ones.
  const usual = PLATFORMS.filter((p) => items.filter((i) => i.platforms.includes(p)).length > items.length / 2);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(startDate ?? today());
  const [format, setFormat] = useState('carousel');
  const [platforms, setPlatforms] = useState<string[]>(usual.length ? usual : ['instagram']);
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [note, setNote] = useState('');
  const [onLink, setOnLink] = useState(true);
  const [status, setStatus] = useState<Status>('waiting');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  const save = async () => {
    if (!title.trim()) { setErr('Give the post a title, like the name of the activity.'); return; }
    setErr(''); setBusy('Saving the post…');
    try {
      // Put it with the planned posts nearest to its date, so it sits in the right week.
      const near = [...items].filter((i) => i.date && i.group && !i.extra)
        .sort((a, b) => Math.abs(+new Date(a.date!) - +new Date(date)) - Math.abs(+new Date(b.date!) - +new Date(date)))[0];
      const [id] = await addItems(me, cid, [blankItem(Math.max(0, ...items.map((i) => i.order)) + 1, {
        title: title.trim(), date: date || null, format, kind: format === 'story' ? 'story' : 'post', platforms,
        caption: caption.trim() || null, hashtags: [...new Set(hashtags.match(/#[\p{L}\p{N}_]+/gu) ?? [])],
        note: note.trim() || null, status, extra: true, hideFromClient: !onLink, photos: 0, group: near?.group ?? null,
      })]);
      if (files.length) { setBusy(`Saving ${files.length} photo${files.length === 1 ? '' : 's'}…`); await addPhotos(me, cid, id!, files); }
      onAdded(id!);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(''); }
  };

  return (
    <Modal title="Add an extra post" wide onClose={() => { if (!busy) onClose(); }}
      footer={<>
        <button className="btn btn-primary" disabled={!!busy} onClick={() => void save()}>{busy || 'Add the post'}</button>
        <button className="btn" disabled={!!busy} onClick={onClose}>Cancel</button>
      </>}>
      <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <p className="small muted" style={{ margin: 0 }}>For something outside the plan, like an activity the school held and sent photos of. It shows as Extra on the calendar.</p>
        <label className="field">Title<input className="input" placeholder="For example: Annual sports day" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus /></label>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <label className="field" style={{ flex: 1 }}>Date<input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field" style={{ flex: 1 }}>Format
            <select className="input" value={format} onChange={(e) => setFormat(e.target.value)}>{FORMATS.map((f) => <option key={f} value={f}>{formatLabel(f)}</option>)}</select>
          </label>
        </div>
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ marginBottom: 6 }}>Platforms</legend>
          <div className="check-row">{PLATFORMS.map((p) => (
            <label key={p}><input type="checkbox" checked={platforms.includes(p)} onChange={(e) => setPlatforms(e.target.checked ? [...platforms, p] : platforms.filter((x) => x !== p))} />{platformLabel(p)}</label>
          ))}</div>
        </fieldset>
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ marginBottom: 6 }}>Photos</legend>
          <PhotoPicker count={0} pending={files} busy={!!busy} onPick={(f) => setFiles([...files, ...f])} onRemovePending={(i) => setFiles(files.filter((_, j) => j !== i))} />
        </fieldset>
        <label className="field">Caption<textarea className="input" rows={5} value={caption} onChange={(e) => setCaption(e.target.value)} /></label>
        <label className="field">Hashtags<input className="input" value={hashtags} onChange={(e) => setHashtags(e.target.value)} /></label>
        <label className="field">Team note (never shown to the client)<textarea className="input" rows={2} placeholder="For example: photos sent by the school on WhatsApp" value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <label className="field" style={{ flex: 1 }}>Status
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value as Status)}>{STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
          </label>
          <label className="check-line" style={{ flex: 1, paddingTop: 26 }}><input type="checkbox" checked={onLink} onChange={(e) => setOnLink(e.target.checked)} />Show it on the client link for approval</label>
        </div>
        {err && <div className="error" role="alert">{err}</div>}
      </form>
    </Modal>
  );
}
