import { useRef, useState } from 'react';
import Modal from './Modal';
import { MAX_PHOTOS, type Photo } from '../data/photos';

/** A post's photos as a grid of thumbnails. Tapping one shows it large. */
export function PhotoGrid({ photos, label = 'Photos' }: { photos: Photo[]; label?: string }) {
  const [big, setBig] = useState<Photo | null>(null);
  if (!photos.length) return null;
  return (
    <div>
      <div className="sec-label">{label} ({photos.length})</div>
      <div className="photo-grid">
        {photos.map((p, i) => (
          <button key={p.id} type="button" className="photo-thumb" onClick={() => setBig(p)} aria-label={`Open photo ${i + 1} of ${photos.length}`}>
            <img src={p.data} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      {big && (
        <Modal title={`Photo ${photos.indexOf(big) + 1} of ${photos.length}`} wide onClose={() => setBig(null)}
          footer={photos.length > 1 ? (
            <>
              <button className="btn" onClick={() => setBig(photos[(photos.indexOf(big) - 1 + photos.length) % photos.length]!)}>Previous</button>
              <button className="btn" onClick={() => setBig(photos[(photos.indexOf(big) + 1) % photos.length]!)}>Next</button>
              <a className="btn-link small" href={big.data} download={big.name || `photo-${photos.indexOf(big) + 1}.jpg`} style={{ marginLeft: 'auto' }}>Download</a>
            </>
          ) : <a className="btn-link small" href={big.data} download={big.name || 'photo.jpg'}>Download</a>}>
          <img className="photo-big" src={big.data} alt="" />
        </Modal>
      )}
    </div>
  );
}

/** Picks photos from the phone or computer. New ones show as previews before they're saved. */
export function PhotoPicker({ count, pending, onPick, onRemovePending, busy }: {
  count: number; pending: File[]; onPick: (f: File[]) => void; onRemovePending: (i: number) => void; busy?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const left = MAX_PHOTOS - count - pending.length;
  return (
    <div className="stack" style={{ gap: 8 }}>
      {pending.length > 0 && (
        <div className="photo-grid">
          {pending.map((f, i) => (
            <div key={i} className="photo-thumb pending">
              <img src={URL.createObjectURL(f)} alt={f.name} />
              <button type="button" className="photo-x" aria-label={`Remove ${f.name}`} onClick={() => onRemovePending(i)}>×</button>
            </div>
          ))}
        </div>
      )}
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn" disabled={busy || left <= 0} onClick={() => input.current?.click()}>{count + pending.length ? 'Add more photos' : 'Add photos'}</button>
        <span className="small muted">{left > 0 ? `Up to ${MAX_PHOTOS} photos per post. Big photos are made smaller to save.` : `That's the most for one post (${MAX_PHOTOS}).`}</span>
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => {
        const files = [...(e.target.files ?? [])].filter((f) => f.type.startsWith('image/')).slice(0, Math.max(left, 0));
        if (files.length) onPick(files);
        e.target.value = '';
      }} />
    </div>
  );
}
