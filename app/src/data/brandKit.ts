import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { logActivity } from './activity';

/**
 * A client's brand kit: logos, colours, fonts, links to raw footage and folders, past creatives and notes.
 * Team only. Each item is a small record in clients/{id}/assets (with a small preview picture), and an
 * uploaded file is kept whole in clients/{id}/asset_files/{same id}, so the list loads fast and a file is
 * only fetched when someone downloads or opens it. Files live in the database, like post photos, so the
 * hub needs no separate file storage. Big files (raw footage, font files, print originals) are links.
 */
export type AssetKind = 'logo' | 'color' | 'font' | 'link' | 'creative';

export interface AssetFile {
  name: string; mime: string; size: number; w: number; h: number;
  /** True for a white or very light logo, which is shown on a dark background so it can be seen. */
  light?: boolean;
}

export interface Asset {
  id: string;
  kind: AssetKind;
  /** What it is: "Main logo", "Primary teal", "Headings", "Shoot on 19 Dec". */
  label: string;
  /** A colour code (#00B8B5) for colours, a web address for fonts, links and linked creatives. */
  value: string;
  note: string;
  /** A day (2026-12-19) or month (2026-12), if it has one. */
  date: string;
  platform: string;
  /** The uploaded file, if there is one. Its contents are in asset_files. */
  file?: AssetFile | null;
  /** A small preview picture of the uploaded file. */
  thumb?: string | null;
  /** When it was added, as a number, so the list keeps its order. */
  order: number;
  by: string;
}

/** The headings of a client's brand guidelines, in the order they show. */
export const GUIDE_FIELDS = [
  { key: 'about', title: 'About the brand', hint: 'What they do, their story, what makes them different' },
  { key: 'audience', title: 'Who it\'s for', hint: 'Age, place, needs, what they care about' },
  { key: 'tone', title: 'Tone of voice', hint: 'Warm, simple, expert, playful…' },
  { key: 'words', title: 'Words to use and avoid', hint: 'Use: scan, report. Avoid: cheap, scary' },
  { key: 'dos', title: 'Always do', hint: 'Show real staff, add the WhatsApp number' },
  { key: 'donts', title: 'Never do', hint: 'Stock photos, red text, prices' },
  { key: 'logo', title: 'Logo rules', hint: 'Clear space, smallest size, which version on dark backgrounds' },
  { key: 'colours', title: 'How to use the colours', hint: 'Main colour, accent, background, text colour' },
  { key: 'type', title: 'Type rules', hint: 'Font for headings and body, sizes, bold or not' },
  { key: 'imagery', title: 'Photo and video style', hint: 'Bright and natural, faces, no filters, reel length' },
  { key: 'captions', title: 'Captions, hashtags and calls to action', hint: 'Caption length, emojis, hashtags, CTA wording' },
  { key: 'handles', title: 'Handles, website and contact details', hint: 'Instagram, Facebook, website, phone, address' },
  { key: 'approvals', title: 'Approvals and contacts', hint: 'Who approves posts on the client side, and how fast' },
] as const;
export type GuideKey = (typeof GUIDE_FIELDS)[number]['key'];

/** A client's brand guidelines. `text` is the free notes box (kept from the first version as "Other notes"). */
export interface BrandNotes { text: string; sections?: Partial<Record<GuideKey, string>>; fileUrl?: string; by: string }
export type GuidelinesInput = { text: string; sections: Partial<Record<GuideKey, string>>; fileUrl: string };

const assetsCol = (client: string) => collection(db, 'clients', client, 'assets');
const filesCol = (client: string) => collection(db, 'clients', client, 'asset_files');
const notesDoc = (client: string) => doc(db, 'clients', client, 'brand_kit', 'notes');

/** Largest file kept as it is. A record can hold about 1 MB, and the file is stored as text, which adds a third. */
const MAX_DATA = 850_000;
export const MAX_FILE_KB = 600;

export function watchAssets(client: string, cb: (a: Asset[]) => void, onError: (e: Error) => void) {
  return onSnapshot(assetsCol(client),
    (s) => cb(s.docs.map((d) => ({ ...(d.data() as Omit<Asset, 'id'>), id: d.id })).sort((a, b) => a.order - b.order)),
    onError);
}

export function watchNotes(client: string, cb: (n: BrandNotes | null) => void) {
  return onSnapshot(notesDoc(client), (s) => cb(s.exists() ? (s.data() as BrandNotes) : null), () => cb(null));
}

export async function saveGuidelines(by: string, client: string, g: GuidelinesInput) {
  const sections: Partial<Record<GuideKey, string>> = {};
  for (const f of GUIDE_FIELDS) { const v = (g.sections[f.key] ?? '').trim(); if (v) sections[f.key] = v.slice(0, 8000); }
  const fileUrl = normalUrl(g.fileUrl);
  if (fileUrl && !isWebAddress(fileUrl)) throw new Error('The guidelines link doesn\'t look like a web address.');
  await setDoc(notesDoc(client), { text: g.text.trim().slice(0, 20_000), sections, fileUrl, by, at: serverTimestamp() });
  await logActivity(by, 'changed brand guidelines', client);
}
/** True when any part of the guidelines is filled in. */
export const hasGuidelines = (n: BrandNotes | null | undefined) => !!n && (!!n.text?.trim() || !!n.fileUrl || Object.values(n.sections ?? {}).some((v) => v?.trim()));

export type AssetInput = Pick<Asset, 'kind' | 'label' | 'value' | 'note' | 'date' | 'platform'>;

const clean = (a: AssetInput): AssetInput => ({
  kind: a.kind, label: a.label.trim().slice(0, 120), value: a.value.trim().slice(0, 2000),
  note: a.note.trim().slice(0, 2000), date: a.date.trim().slice(0, 10), platform: a.platform.trim().slice(0, 60),
});

export const HEX = /^#[0-9a-f]{6}$/i;
/** Turns "00b8b5", "#0bb" or "#00B8B5" into "#00B8B5". Returns '' when it isn't a colour code. */
export function normalHex(v: string) {
  let s = v.trim().replace(/^#*/, '#');
  if (/^#[0-9a-f]{3}$/i.test(s)) s = '#' + [...s.slice(1)].map((c) => c + c).join('');
  return HEX.test(s) ? s.toUpperCase() : '';
}
/** Adds https:// to an address typed without it. */
export function normalUrl(v: string) {
  const s = v.trim();
  if (!s) return '';
  return /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
}
export const isWebAddress = (v: string) => /^https?:\/\/[^\s]+\.[^\s]+/i.test(v);

function check(a: AssetInput, hasFile: boolean) {
  if (a.kind === 'color' && !HEX.test(a.value)) throw new Error('Enter a colour code like #00B8B5.');
  if ((a.kind === 'link' || a.kind === 'font') && a.value && !isWebAddress(a.value)) throw new Error('That link doesn\'t look like a web address.');
  if (a.kind === 'link' && !a.value) throw new Error('Paste the link.');
  if (a.kind === 'creative' && !hasFile && !isWebAddress(a.value)) throw new Error('Upload a picture or paste a link to the creative.');
  if (a.kind === 'logo' && !hasFile) throw new Error('Upload the logo file.');
  if (!a.label && a.kind !== 'creative') throw new Error('Give it a name.');
}

export async function addAsset(by: string, client: string, input: AssetInput, file?: PreparedFile | null) {
  const a = clean(input);
  check(a, !!file);
  const ref = doc(assetsCol(client));
  if (file) await setDoc(doc(filesCol(client), ref.id), { data: file.data });
  await setDoc(ref, { ...a, file: file?.meta ?? null, thumb: file?.thumb ?? null, order: Date.now(), by, at: serverTimestamp() });
  await logActivity(by, `added to the brand kit: ${a.label || a.kind}`, client);
  return ref.id;
}

/** Changes the words of an item. A new file, if given, replaces the old one. */
export async function updateAsset(by: string, client: string, id: string, input: AssetInput, file?: PreparedFile | null) {
  const a = clean(input);
  const had = (await getDoc(doc(assetsCol(client), id))).data()?.file;
  check(a, !!file || !!had);
  if (file) await setDoc(doc(filesCol(client), id), { data: file.data });
  await updateDoc(doc(assetsCol(client), id), { ...a, ...(file ? { file: file.meta, thumb: file.thumb } : {}), updatedBy: by, updatedAt: serverTimestamp() });
  await logActivity(by, `changed the brand kit: ${a.label || a.kind}`, client);
}

/** Removes an item and its file. */
export async function deleteAsset(by: string, client: string, a: Asset) {
  if (a.file) await deleteDoc(doc(filesCol(client), a.id));
  await deleteDoc(doc(assetsCol(client), a.id));
  await logActivity(by, `removed from the brand kit: ${a.label || a.kind}`, client);
}

/** Removes a client's whole brand kit (used when the client is deleted). */
export async function deleteBrandKit(client: string) {
  for (const col of [assetsCol(client), filesCol(client)]) {
    const s = await getDocs(col);
    for (let i = 0; i < s.docs.length; i += 400) {
      const b = writeBatch(db);
      s.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
      await b.commit();
    }
  }
  await deleteDoc(notesDoc(client));
}

/** The whole uploaded file, as a data address, for downloading or showing large. */
export async function readAssetFile(client: string, id: string): Promise<string | null> {
  const s = await getDoc(doc(filesCol(client), id));
  return s.exists() ? (s.data().data as string) : null;
}

export interface PreparedFile { data: string; thumb: string; meta: AssetFile }

const readAsDataUrl = (f: Blob) => new Promise<string>((ok, bad) => {
  const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => bad(new Error('That file couldn\'t be read.')); r.readAsDataURL(f);
});

async function loadImage(src: string) {
  const img = new Image();
  await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error('That picture couldn\'t be opened. Try a PNG, JPG or SVG.')); img.src = src; });
  return img;
}

function draw(img: HTMLImageElement, maxSide: number, fill?: string) {
  const w0 = img.naturalWidth || 600, h0 = img.naturalHeight || 600;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * scale)); c.height = Math.max(1, Math.round(h0 * scale));
  const g = c.getContext('2d')!;
  if (fill) { g.fillStyle = fill; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/**
 * Gets a picture ready to save. A file under the size limit is kept exactly as it is, so a logo keeps its
 * quality and see-through background. A bigger one is made smaller (logos stay PNG, creatives become JPEG).
 */
export async function prepareImage(file: File, kind: 'logo' | 'creative'): Promise<PreparedFile> {
  if (!/^image\/(png|jpeg|webp|svg\+xml|gif)$/.test(file.type)) throw new Error(`${file.name} isn't a picture we can keep. Use PNG, JPG, WebP or SVG, or add a link to it instead.`);
  const original = await readAsDataUrl(file);
  const img = await loadImage(original);
  const isSvg = file.type === 'image/svg+xml';
  const thumbCanvas = draw(img, kind === 'logo' ? 360 : 480, kind === 'logo' ? undefined : '#fff');
  let thumb = kind === 'logo' ? thumbCanvas.toDataURL('image/png') : thumbCanvas.toDataURL('image/jpeg', 0.8);
  if (thumb.length > 150_000) thumb = thumbCanvas.toDataURL('image/webp', 0.8);
  const w = img.naturalWidth, h = img.naturalHeight;
  const light = kind === 'logo' && isLight(thumbCanvas);
  if (original.length <= MAX_DATA) {
    return { data: original, thumb, meta: { name: file.name.slice(0, 160), mime: file.type, size: file.size, w, h, light } };
  }
  if (isSvg) throw new Error(`${file.name} is over ${MAX_FILE_KB} KB. Keep it in Drive and add the link instead.`);
  for (const side of [2400, 2000, 1600, 1280, 1000]) {
    const c = draw(img, side, kind === 'logo' ? undefined : '#fff');
    const tries = kind === 'logo' ? [() => c.toDataURL('image/png'), () => c.toDataURL('image/webp', 0.92)] : [0.88, 0.8, 0.7].map((q) => () => c.toDataURL('image/jpeg', q));
    for (const t of tries) {
      const data = t();
      if (data.length <= MAX_DATA) {
        const mime = data.slice(5, data.indexOf(';'));
        const ext = mime.split('/')[1]!.replace('jpeg', 'jpg');
        return { data, thumb, meta: { name: file.name.replace(/\.[a-z0-9]+$/i, '') + '.' + ext, mime, size: Math.round(data.length * 0.75), w: c.width, h: c.height, light } };
      }
    }
  }
  throw new Error(`${file.name} is too large to keep here. Keep it in Drive and add the link instead.`);
}

/** True when the visible part of a picture is nearly all white or very light. */
function isLight(c: HTMLCanvasElement) {
  const px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let sum = 0, n = 0;
  for (let i = 0; i < px.length; i += 16) {
    if (px[i + 3]! < 128) continue;
    sum += (0.2126 * px[i]! + 0.7152 * px[i + 1]! + 0.0722 * px[i + 2]!) / 255; n++;
  }
  return n > 0 && n < (px.length / 16) * 0.97 && sum / n > 0.85;
}

/** Black or white, whichever reads better on a colour. */
export function inkOn(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const lum = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return lum > 0.4 ? '#0D1B3D' : '#FFFFFF';
}
