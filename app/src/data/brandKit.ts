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
export type AssetKind = 'guide' | 'logo' | 'color' | 'font' | 'link' | 'creative';

export interface AssetFile {
  name: string; mime: string; size: number; w: number; h: number;
  /** True for a white or very light logo, which is shown on a dark background so it can be seen. */
  light?: boolean;
  /** A PDF is kept in this many parts (asset_files/{id}_p0, _p1 …), since one record holds at most 1 MB. */
  parts?: number;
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
  /** For a colour: primary, secondary or neutral ('' for older colours added before groups). */
  group?: string;
  /** The uploaded file, if there is one. Its contents are in asset_files. */
  file?: AssetFile | null;
  /** A small preview picture of the uploaded file. */
  thumb?: string | null;
  /** When it was added, as a number, so the list keeps its order. */
  order: number;
  by: string;
}

/** Free notes kept with the brand kit. */
export interface BrandNotes { text: string; by: string }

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

export async function saveNotes(by: string, client: string, text: string) {
  await setDoc(notesDoc(client), { text: text.trim().slice(0, 20_000), by, at: serverTimestamp() });
  await logActivity(by, 'changed brand notes', client);
}

export type AssetInput = Pick<Asset, 'kind' | 'label' | 'value' | 'note' | 'date' | 'platform'> & { group?: string };

/** The colour groups, in the order the brand kit shows them. */
export const COLOR_GROUPS = [
  { key: 'primary', one: 'Primary', title: 'Primary colours' },
  { key: 'secondary', one: 'Secondary', title: 'Secondary colours' },
  { key: 'neutral', one: 'Neutral', title: 'Neutrals' },
] as const;
export const groupRank = (g?: string) => { const i = COLOR_GROUPS.findIndex((x) => x.key === g); return i < 0 ? COLOR_GROUPS.length : i; };

const clean = (a: AssetInput): AssetInput => ({
  kind: a.kind, label: a.label.trim().slice(0, 120), value: a.value.trim().slice(0, 2000),
  note: a.note.trim().slice(0, 2000), date: a.date.trim().slice(0, 10), platform: a.platform.trim().slice(0, 60),
  group: a.kind === 'color' && COLOR_GROUPS.some((g) => g.key === a.group) ? a.group : '',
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
  if (a.kind === 'guide' && !hasFile && !isWebAddress(a.value)) throw new Error('Upload the guidelines PDF or paste a link to it.');
  if (!a.label && a.kind !== 'creative' && a.kind !== 'guide') throw new Error('Give it a name.');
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
  if (a.file?.parts) await deleteParts(client, a.id, 0, a.file.parts);
  else if (a.file) await deleteDoc(doc(filesCol(client), a.id));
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

/* Guidelines PDFs. A PDF can be far bigger than one record, so it is cut into parts of about 640 KB. */
export const MAX_PDF_MB = 25;
const PART_BYTES = 640_000;
const partDoc = (client: string, id: string, i: number) => doc(filesCol(client), `${id}_p${i}`);

export interface PreparedPdf { parts: string[]; meta: AssetFile }

export async function preparePdf(file: File): Promise<PreparedPdf> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf) throw new Error(`${file.name} isn't a PDF.`);
  if (file.size > MAX_PDF_MB * 1_000_000) throw new Error(`${file.name} is ${(file.size / 1_000_000).toFixed(0)} MB. PDFs up to ${MAX_PDF_MB} MB can be kept here, so keep this one in Drive and add the link instead.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += PART_BYTES) {
    const slice = bytes.subarray(i, i + PART_BYTES);
    let bin = '';
    for (let j = 0; j < slice.length; j += 0x8000) bin += String.fromCharCode(...slice.subarray(j, j + 0x8000));
    parts.push(btoa(bin));
  }
  return { parts, meta: { name: file.name.slice(0, 160), mime: 'application/pdf', size: file.size, w: 0, h: 0, parts: parts.length } };
}

async function writeParts(client: string, id: string, parts: string[], onProgress?: (done: number, all: number) => void) {
  for (let i = 0; i < parts.length; i++) {
    await setDoc(partDoc(client, id, i), { i, data: parts[i] });
    onProgress?.(i + 1, parts.length);
  }
}
async function deleteParts(client: string, id: string, from: number, to: number) {
  for (let i = from; i < to; i += 20) {
    const b = writeBatch(db);
    for (let j = i; j < Math.min(to, i + 20); j++) b.delete(partDoc(client, id, j));
    await b.commit();
  }
}

/** Adds a guidelines PDF (or a link to one). */
export async function addGuide(by: string, client: string, input: AssetInput, pdf: PreparedPdf | null, onProgress?: (done: number, all: number) => void) {
  const a = clean({ ...input, kind: 'guide' });
  check(a, !!pdf);
  if (!a.label && pdf) a.label = pdf.meta.name.replace(/\.pdf$/i, '');
  if (!a.label) a.label = 'Brand guidelines';
  const ref = doc(assetsCol(client));
  if (pdf) await writeParts(client, ref.id, pdf.parts, onProgress);
  await setDoc(ref, { ...a, file: pdf?.meta ?? null, thumb: null, order: Date.now(), by, at: serverTimestamp() });
  await logActivity(by, `added brand guidelines: ${a.label}`, client);
}

/** Changes a guidelines item. A new PDF, if given, replaces the old one. */
export async function updateGuide(by: string, client: string, old: Asset, input: AssetInput, pdf: PreparedPdf | null, onProgress?: (done: number, all: number) => void) {
  const a = clean({ ...input, kind: 'guide' });
  check(a, !!pdf || !!old.file);
  if (!a.label) a.label = (pdf?.meta.name ?? old.file?.name ?? 'Brand guidelines').replace(/\.pdf$/i, '');
  if (pdf) {
    await writeParts(client, old.id, pdf.parts, onProgress);
    const had = old.file?.parts ?? 0;
    if (had > pdf.parts.length) await deleteParts(client, old.id, pdf.parts.length, had);
  }
  await updateDoc(doc(assetsCol(client), old.id), { ...a, ...(pdf ? { file: pdf.meta } : {}), updatedBy: by, updatedAt: serverTimestamp() });
  await logActivity(by, `changed brand guidelines: ${a.label}`, client);
}

/** Puts a guidelines PDF back together, for opening or downloading. */
export async function readGuide(client: string, a: Asset): Promise<Blob> {
  const n = a.file?.parts ?? 0;
  const snaps = await Promise.all(Array.from({ length: n }, (_, i) => getDoc(partDoc(client, a.id, i))));
  const chunks = snaps.map((s) => {
    if (!s.exists()) throw new Error('Part of this PDF is missing. Upload it again.');
    const bin = atob(s.data().data as string);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  });
  return new Blob(chunks, { type: 'application/pdf' });
}
