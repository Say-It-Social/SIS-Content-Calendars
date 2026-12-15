import { addDoc, collection, deleteDoc, doc, getDocs, increment, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';

/** A photo on a post, kept in the database as a resized JPEG so it needs no separate file storage. */
export interface Photo { id: string; postId: string; data: string; w: number; h: number; name: string; order: number }

export const MAX_PHOTOS = 10;
const MAX_SIDE = 1600;
const MAX_BYTES = 850_000; // well under the database's 1 MB limit for one record

const photosCol = (cid: string) => collection(db, 'campaigns', cid, 'photos');
const publishedCol = (linkId: string) => collection(db, 'client_links', linkId, 'photos');

/** Shrinks a picture to at most 1600 pixels on its long side, as a JPEG small enough to save. */
export async function resizeImage(file: File): Promise<{ data: string; w: number; h: number }> {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name} isn't a picture.`);
  const bmp = await createImageBitmap(file).catch(() => { throw new Error(`${file.name} couldn't be read. Try a JPEG or PNG.`); });
  let side = MAX_SIDE;
  for (let tries = 0; tries < 6; tries++) {
    const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h);
    for (const q of [0.85, 0.75, 0.65]) {
      const data = c.toDataURL('image/jpeg', q);
      if (data.length <= MAX_BYTES) { bmp.close(); return { data, w, h }; }
    }
    side = Math.round(side * 0.8);
  }
  bmp.close();
  throw new Error(`${file.name} is too large to save.`);
}

/** The photos of one post, in order, live. */
export function watchPhotos(cid: string, postId: string, cb: (p: Photo[]) => void) {
  return onSnapshot(query(photosCol(cid), where('postId', '==', postId)),
    (s) => cb(s.docs.map((d) => ({ ...(d.data() as Photo), id: d.id })).sort((a, b) => a.order - b.order)), () => cb([]));
}

export async function addPhotos(by: string, cid: string, postId: string, files: File[], startAt = 0) {
  const ready = [];
  for (const f of files) ready.push({ ...(await resizeImage(f)), name: f.name.slice(0, 120) });
  for (const [i, p] of ready.entries()) {
    await addDoc(photosCol(cid), { ...p, postId, order: startAt + i, by, at: serverTimestamp() });
  }
  await updateDoc(doc(db, 'campaigns', cid, 'items', postId), { photos: increment(ready.length), updatedBy: by, updatedAt: serverTimestamp() });
}

export async function deletePhoto(by: string, cid: string, postId: string, photoId: string) {
  await deleteDoc(doc(photosCol(cid), photoId));
  await updateDoc(doc(db, 'campaigns', cid, 'items', postId), { photos: increment(-1), updatedBy: by, updatedAt: serverTimestamp() });
}

export async function deletePhotosOf(cid: string, postId: string) {
  const s = await getDocs(query(photosCol(cid), where('postId', '==', postId)));
  await Promise.all(s.docs.map((d) => deleteDoc(d.ref)));
}

/** Removes a calendar's photos from a client link. */
export async function unpublishPhotos(linkId: string, cid: string) {
  const old = await getDocs(query(publishedCol(linkId), where('cid', '==', cid)));
  await Promise.all(old.docs.map((d) => deleteDoc(d.ref)));
}

/** Copies the photos of the posts the client sees onto their link, replacing what was there for this calendar. */
export async function publishPhotos(linkId: string, cid: string, postIds: string[]) {
  const shown = new Set(postIds);
  const all = (await getDocs(photosCol(cid))).docs.filter((d) => shown.has(d.data().postId as string));
  await unpublishPhotos(linkId, cid);
  for (let i = 0; i < all.length; i += 4) {
    await Promise.all(all.slice(i, i + 4).map((d) => {
      const p = d.data();
      return setDoc(doc(publishedCol(linkId), `${cid}__${d.id}`), { cid, postId: p.postId, data: p.data, w: p.w, h: p.h, order: p.order });
    }));
  }
}

/** Moves a link's published photos to a new link id (used when a link is reset). */
export async function movePublishedPhotos(oldId: string, newId: string) {
  const s = await getDocs(publishedCol(oldId));
  for (const d of s.docs) {
    const b = writeBatch(db); b.set(doc(publishedCol(newId), d.id), d.data()); b.delete(d.ref); await b.commit();
  }
}

/** The photos of one post as the client sees them on their link. */
export function watchPublishedPhotos(linkId: string, cid: string, postId: string, cb: (p: Photo[]) => void) {
  return onSnapshot(query(publishedCol(linkId), where('cid', '==', cid), where('postId', '==', postId)),
    (s) => cb(s.docs.map((d) => ({ ...(d.data() as Photo), id: d.id, name: '' })).sort((a, b) => a.order - b.order)), () => cb([]));
}
