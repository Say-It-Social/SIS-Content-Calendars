import {
  collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch,
  type DocumentData, type Timestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import { logActivity } from './activity';
import { readSharedReport } from './reports';
import { deletePhotosOf, movePublishedPhotos, publishPhotos, unpublishPhotos } from './photos';

/** The five post statuses from the design brief, in order. */
export type Status = 'planning' | 'in-design' | 'waiting' | 'approved' | 'posted';
export const STATUSES: { value: Status; label: string; pill: string; color: string }[] = [
  { value: 'planning', label: 'Planning', pill: 'pill-planning', color: '#E6E6E6' },
  { value: 'in-design', label: 'In design', pill: 'pill-design', color: '#FFC107' },
  { value: 'waiting', label: 'Waiting for client', pill: 'pill-waiting', color: '#F15A40' },
  { value: 'approved', label: 'Approved', pill: 'pill-approved', color: '#00B8B5' },
  { value: 'posted', label: 'Posted', pill: 'pill-posted', color: 'var(--navy-fill)' },
];
export const statusInfo = (s: Status) => STATUSES.find((x) => x.value === s) ?? STATUSES[0]!;

export const FORMATS = ['post', 'static', 'carousel', 'reel', 'video', 'story', 'article'] as const;
export const formatLabel = (f: string) => ({ post: 'Post', static: 'Static', carousel: 'Carousel', reel: 'Reel', video: 'Video', story: 'Story', article: 'Article' } as Record<string, string>)[f] ?? f;
export const PLATFORMS = ['instagram', 'facebook', 'linkedin', 'youtube', 'x'] as const;
export const platformLabel = (p: string) => ({ instagram: 'Instagram', facebook: 'Facebook', linkedin: 'LinkedIn', youtube: 'YouTube', x: 'X' } as Record<string, string>)[p] ?? p;

export const CAMPAIGN_TYPES = [
  { value: 'monthly', label: 'Monthly' }, { value: 'launch', label: 'Launch' }, { value: 'phase', label: 'Phase' },
];

/** Status words the old pages saved, mapped onto the five statuses. Kept in step with scripts/migrate/run.mjs. */
export function mapLegacyStatus(raw: unknown, codes?: Record<string, Status> | null): Status | null {
  if (!raw) return null;
  const s = String(raw).trim().toLowerCase().replace(/^status-/, '').replace(/-sis$/, '');
  if (codes && codes[s]) return codes[s]!;
  if (/^s0$|not.?started|planned/.test(s)) return 'planning';
  if (/^s1$|in.?progress|designing/.test(s)) return 'in-design';
  if (/^s2$|ready|assets ready|scheduled/.test(s)) return 'approved';
  if (/^s3$|posted/.test(s)) return 'posted';
  return null;
}

export interface Block { heading?: string; label?: string; text?: string; items?: string[] }
export interface Link { label: string; url: string }

/** A day the agency team has to be at the client's place to shoot, with what to capture. */
export interface Shoot { date: string; title: string; what: string; priority: 'essential' | 'optional' }

export interface Campaign {
  id: string;
  client: string;
  person?: string | null;
  title: string;
  type: string;
  start?: string | null;
  end?: string | null;
  /** The old page this calendar came from, if any. */
  legacyUrl?: string | null;
  legacy?: boolean;
  statusCodes?: Record<string, Status> | null;
  groupNotes?: Record<string, string>;
  /** Which client link this calendar is published to, and when. */
  publishedTo?: string | null;
  publishedAt?: Timestamp | null;
  archived?: boolean;
  /** The plan's overview: goals, deliverables, key dates and guidelines. Shown above the calendar and to the client. */
  overview?: Block[];
  /** Days the team has to be there in person to shoot. Shown on the calendar. */
  shoots?: Shoot[];
  /** Whether the client link shows the shoot days too. */
  shootsOnClientLink?: boolean;
  /** The last time someone pressed Remind on WhatsApp for this calendar. */
  lastReminder?: ApprovalReminder | null;
}

/** A press of Remind on WhatsApp. The hub can't tell whether the message was sent, only that WhatsApp was opened with it. */
export interface ApprovalReminder { at: string; by: string; name: string; waiting: number }

export interface Item {
  id: string;
  order: number;
  kind: 'post' | 'story';
  date: string | null;
  when: string | null;
  group: string | null;
  title: string;
  format: string;
  platforms: string[];
  facts: string[];
  caption: string | null;
  hashtags: string[];
  blocks: Block[];
  /** Where the old page kept this post's status, such as posts/post-1. */
  legacyRef?: string | null;
  status?: Status | null;
  assignee?: string | null;
  links?: Link[];
  note?: string | null;
  updatedBy?: string;
  /** An extra post the team made outside the plan, like an unplanned school activity. */
  extra?: boolean;
  /** Kept off the client link. */
  hideFromClient?: boolean;
  /** How many photos the post has (the photos themselves are kept apart). */
  photos?: number;
}

/** An item with its status and links worked out, including what the old page saved. */
export interface ViewItem extends Item { effStatus: Status; allLinks: Link[] }

const campaignsCol = collection(db, 'campaigns');
const itemsCol = (cid: string) => collection(db, 'campaigns', cid, 'items');

const asCampaign = (id: string, d: DocumentData) => ({ ...(d as Campaign), id });

export function watchCampaigns(client: string | null, onChange: (c: Campaign[]) => void, onError: (e: Error) => void) {
  const q = client ? query(campaignsCol, where('client', '==', client)) : campaignsCol;
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => asCampaign(d.id, d.data())).sort(byNewest)), onError);
}

export const byNewest = (a: Campaign, b: Campaign) => (b.start ?? '').localeCompare(a.start ?? '') || a.title.localeCompare(b.title);

export function watchCampaign(cid: string, onChange: (c: Campaign | null) => void, onError: (e: Error) => void) {
  return onSnapshot(doc(campaignsCol, cid), (s) => onChange(s.exists() ? asCampaign(s.id, s.data()) : null), onError);
}

export function watchItems(cid: string, onChange: (items: Item[]) => void, onError: (e: Error) => void) {
  return onSnapshot(itemsCol(cid), (snap) => onChange(snap.docs.map((d) => ({ ...(d.data() as Item), id: d.id })).sort((a, b) => a.order - b.order)), onError);
}

export interface LegacyEntry { status?: string; links: Link[] }
const LINK_FIELDS: [string, string][] = [['gdrive', 'Google Drive'], ['asset_gdrive', 'Google Drive'], ['onedrive', 'OneDrive'], ['asset_onedrive', 'OneDrive']];

/** Reads what the old page saved (status and creative links) for each post, live. */
export function watchLegacy(cid: string, onChange: (m: Map<string, LegacyEntry>) => void) {
  const parts = new Map<string, Map<string, LegacyEntry>>();
  const emit = () => { const all = new Map<string, LegacyEntry>(); parts.forEach((m) => m.forEach((v, k) => all.set(k, v))); onChange(all); };
  const unsubs = ['posts', 'stories', 'statuses'].map((sub) => onSnapshot(collection(db, 'campaigns', cid, sub), (snap) => {
    const m = new Map<string, LegacyEntry>();
    snap.docs.forEach((d) => {
      const data = d.data();
      const links = LINK_FIELDS.filter(([f]) => typeof data[f] === 'string' && /^https:\/\//.test(data[f])).map(([f, label]) => ({ label, url: data[f] as string }));
      m.set(`${sub}/${d.id}`, { status: data.status, links });
    });
    parts.set(sub, m); emit();
  }, () => { parts.set(sub, new Map()); emit(); }));
  return () => unsubs.forEach((u) => u());
}

export function toView(items: Item[], legacy: Map<string, LegacyEntry>, campaign: Campaign | null): ViewItem[] {
  return items.map((it) => {
    const old = it.legacyRef ? legacy.get(it.legacyRef) : undefined;
    const effStatus = it.status ?? mapLegacyStatus(old?.status, campaign?.statusCodes) ?? 'planning';
    return { ...it, effStatus, allLinks: [...(it.links ?? []), ...(old?.links ?? [])] };
  });
}

export async function saveItem(by: string, cid: string, id: string, patch: Partial<Item>) {
  await updateDoc(doc(itemsCol(cid), id), { ...patch, updatedBy: by, updatedAt: serverTimestamp() });
  if (patch.status) await logActivity(by, `set a post to ${statusInfo(patch.status).label}`, `${cid}/${id}`);
}

const newId = (cid: string) => `${cid}-n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function blankItem(order: number, partial: Partial<Item> = {}): Omit<Item, 'id'> {
  return {
    order, kind: 'post', date: null, when: null, group: null, title: 'New post', format: 'post', platforms: [], facts: [],
    caption: null, hashtags: [], blocks: [], legacyRef: null, status: 'planning', links: [], note: null, ...partial,
  };
}

export async function addItems(by: string, cid: string, items: Omit<Item, 'id'>[]) {
  const ids: string[] = [];
  for (let i = 0; i < items.length; i += 400) {
    const batch = writeBatch(db);
    for (const it of items.slice(i, i + 400)) { const id = newId(cid); ids.push(id); batch.set(doc(itemsCol(cid), id), { ...it, createdBy: by, createdAt: serverTimestamp() }); }
    await batch.commit();
  }
  await logActivity(by, items.length === 1 ? 'added a post' : `added ${items.length} posts`, cid);
  return ids;
}

/** What a deleted post held, kept for a moment so the delete can be undone. */
export interface DeletedPost { id: string; item: DocumentData; photos: { id: string; data: DocumentData }[] }

/** Deletes a post and its photos, and hands back what it held so Undo can put it back. */
export async function deleteItem(by: string, cid: string, id: string): Promise<DeletedPost | null> {
  const snap = await getDoc(doc(itemsCol(cid), id));
  const photos = (await getDocs(query(collection(db, 'campaigns', cid, 'photos'), where('postId', '==', id)))).docs.map((d) => ({ id: d.id, data: d.data() }));
  await deletePhotosOf(cid, id);
  await deleteDoc(doc(itemsCol(cid), id));
  await logActivity(by, 'deleted a post', `${cid}/${id}`);
  return snap.exists() ? { id, item: snap.data(), photos } : null;
}

/** Puts a deleted post back, with its photos, exactly as it was. */
export async function restoreItem(by: string, cid: string, d: DeletedPost) {
  await setDoc(doc(itemsCol(cid), d.id), d.item);
  for (const p of d.photos) await setDoc(doc(db, 'campaigns', cid, 'photos', p.id), p.data);
  await logActivity(by, 'brought back a deleted post', `${cid}/${d.id}`);
}

export const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

/** A new calendar, blank or with last month's slots copied (formats, platforms, weeks and days; no words). */
export async function createCampaign(by: string, input: { client: string; title: string; type: string; month: string; copyFrom?: string | null }) {
  const id = `${input.client}-${slugify(input.title) || 'calendar'}-${Date.now().toString(36).slice(-4)}`;
  const [y, m] = input.month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const start = `${input.month}-01`;
  const end = `${input.month}-${String(last).padStart(2, '0')}`;
  await setDoc(doc(campaignsCol, id), {
    client: input.client, title: input.title.trim(), type: input.type, start, end, legacy: false, legacyUrl: null,
    groupNotes: {}, publishedTo: null, createdBy: by, createdAt: serverTimestamp(),
  });
  if (input.copyFrom) {
    const src = (await getDocs(itemsCol(input.copyFrom))).docs.map((d) => d.data() as Item).sort((a, b) => a.order - b.order);
    const copies = src.map((it, i) => blankItem(i + 1, {
      kind: it.kind, format: it.format, platforms: it.platforms, group: it.group, when: it.date ? null : it.when,
      date: it.date ? `${input.month}-${String(Math.min(+it.date.slice(8, 10), last)).padStart(2, '0')}` : null,
      title: `${formatLabel(it.format)} ${i + 1}`,
    }));
    if (copies.length) await addItems(by, id, copies);
  }
  await logActivity(by, 'created a calendar', id);
  return id;
}

export async function updateCampaign(by: string, cid: string, patch: Partial<Campaign>) {
  await updateDoc(doc(campaignsCol, cid), { ...patch, updatedBy: by, updatedAt: serverTimestamp() });
}

export const sameShoot = (a: Shoot, b: Shoot) => a.date === b.date && a.title === b.title;

function cleanShoot(s: Shoot): Shoot {
  const date = (s.date || '').trim();
  const title = (s.title || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Pick the date of the shoot.');
  if (!title) throw new Error('Say what the shoot is for, like "Attend Open House".');
  return { date, title, what: (s.what || '').trim(), priority: s.priority === 'essential' ? 'essential' : 'optional' };
}

/**
 * Changes a calendar's shoot days in one go: reads the list as it is now, so a shoot day someone else added
 * a moment ago isn't lost. `change` gets the current list and returns the new one.
 */
async function changeShoots(by: string, cid: string, change: (list: Shoot[], c: Campaign) => Shoot[], extra: Partial<Campaign> = {}) {
  await runTransaction(db, async (tx) => {
    const ref = doc(campaignsCol, cid);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('This calendar is no longer here.');
    const c = asCampaign(snap.id, snap.data());
    const shoots = change([...(c.shoots ?? [])], c);
    tx.update(ref, { ...extra, shoots, updatedBy: by, updatedAt: serverTimestamp() });
  });
}

/** Adds a shoot day. `onClientLink` sets whether this calendar's client link shows its shoot days. */
export async function addShoot(by: string, cid: string, input: Shoot, onClientLink: boolean) {
  const s = cleanShoot(input);
  await changeShoots(by, cid, (list) => {
    if (list.some((x) => sameShoot(x, s))) throw new Error('This calendar already has a shoot day with that date and name.');
    return [...list, s];
  }, { shootsOnClientLink: onClientLink });
  await logActivity(by, `added a shoot day (${s.date})`, cid);
  return s;
}

/** Saves changes to one shoot day, found by the date and name it had when it was opened. */
export async function updateShoot(by: string, cid: string, before: Shoot, input: Shoot, onClientLink: boolean) {
  const s = cleanShoot(input);
  await changeShoots(by, cid, (list) => {
    const i = list.findIndex((x) => sameShoot(x, before));
    if (i < 0) throw new Error('This shoot day was changed or deleted a moment ago. Close it and open it again.');
    if (list.some((x, j) => j !== i && sameShoot(x, s))) throw new Error('This calendar already has a shoot day with that date and name.');
    list[i] = s;
    return list;
  }, { shootsOnClientLink: onClientLink });
  await logActivity(by, `changed a shoot day (${s.date})`, cid);
  return s;
}

export interface DeletedShoot { shoot: Shoot; index: number }

/** Takes a shoot day off the calendar. Returns it with its place, so it can be put back. */
export async function deleteShoot(by: string, cid: string, s: Shoot): Promise<DeletedShoot> {
  let gone: DeletedShoot | null = null;
  await changeShoots(by, cid, (list) => {
    const i = list.findIndex((x) => sameShoot(x, s));
    if (i < 0) throw new Error('This shoot day was already deleted.');
    gone = { shoot: list[i]!, index: i };
    return list.filter((_, j) => j !== i);
  });
  await logActivity(by, `deleted a shoot day (${s.date})`, cid);
  return gone!;
}

/** Puts a deleted shoot day back where it was. */
export async function restoreShoot(by: string, cid: string, d: DeletedShoot) {
  await changeShoots(by, cid, (list) => {
    if (list.some((x) => sameShoot(x, d.shoot))) return list;
    const at = Math.min(d.index, list.length);
    return [...list.slice(0, at), d.shoot, ...list.slice(at)];
  });
  await logActivity(by, `put back a shoot day (${d.shoot.date})`, cid);
}

/** Changes a calendar's name, type or month, and keeps the client-link copy in step. Post dates don't move. */
export async function editCampaign(by: string, c: Campaign, d: { title: string; type: string; month: string }) {
  const title = d.title.trim();
  if (!title) throw new Error('Give the calendar a name.');
  const patch: Partial<Campaign> = { title, type: d.type };
  if (d.month && d.month !== (c.start ?? '').slice(0, 7)) Object.assign(patch, monthRange(d.month));
  await updateCampaign(by, c.id, patch);
  if (c.publishedTo) {
    await updateDoc(doc(collection(db, 'client_links'), c.publishedTo, 'calendars', c.id), {
      title, ...(patch.start ? { start: patch.start, end: patch.end } : {}),
    }).catch(() => undefined);
  }
  await logActivity(by, 'changed a calendar', c.id);
}

/** Removes a calendar and all its posts, and takes it off the client link. Can't be undone. */
export async function deleteCampaign(by: string, cid: string) {
  const c = await getDoc(doc(campaignsCol, cid));
  const published = c.data()?.publishedTo as string | null | undefined;
  if (published) await deleteDoc(doc(collection(db, 'client_links'), published, 'calendars', cid));
  const items = await getDocs(itemsCol(cid));
  for (let i = 0; i < items.docs.length; i += 400) {
    const batch = writeBatch(db);
    items.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  await deleteDoc(doc(campaignsCol, cid));
  await logActivity(by, 'deleted a calendar', cid);
}

/** Month range for a calendar, from YYYY-MM. */
export function monthRange(month: string) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
}

// ---------- Moving the old calendars in ----------

export interface MigratedCalendar extends Omit<Campaign, 'publishedTo' | 'publishedAt'> { posts: Item[] }

/** Calendars from the old pages that are not in the new app yet. */
export async function notYetMoved(all: MigratedCalendar[]) {
  const have = await Promise.all(all.map(async (c) => (await getDoc(doc(campaignsCol, c.id))).exists()));
  return all.filter((_, i) => !have[i]);
}

/**
 * Writes each calendar and its posts. Posts go in a new "items" list beside the old pages' own
 * status lists, so the old pages keep working exactly as they do until the switch-over.
 */
export async function loadMigrated(by: string, calendars: MigratedCalendar[], onProgress?: (done: number) => void) {
  let done = 0;
  for (const cal of calendars) {
    const { posts, ...meta } = cal;
    const batch = writeBatch(db);
    batch.set(doc(campaignsCol, cal.id), { ...meta, publishedTo: null, migratedAt: serverTimestamp(), migratedBy: by });
    for (const p of posts) { const { id, ...rest } = p; batch.set(doc(itemsCol(cal.id), id), rest); }
    await batch.commit();
    onProgress?.(++done);
  }
  await logActivity(by, 'moved the old calendars in', `${calendars.length} calendars`);
}

// ---------- Client links ----------

export interface ClientPost {
  id: string; date: string | null; when: string | null; group: string | null; title: string; kind: string;
  format: string; platforms: string[]; caption: string | null; hashtags: string[]; status: Status;
  /** Shown when a post has no caption yet, so the client sees the idea. */
  idea: { label: string | null; text: string } | null;
  /** The post's plan for the client to review, like the execution, on-screen text or slides. Leaves out team-only notes. */
  details?: Block[];
  extra?: boolean;
  photos?: number;
}
export interface PublishedCalendar { title: string; start: string | null; end: string | null; groupNotes: Record<string, string>; posts: ClientPost[]; overview?: Block[]; shoots?: Shoot[]; publishedAt?: Timestamp | null }
export interface ClientLinkDoc { client: string; clientName: string; color: string; logo?: string | null; createdAt?: Timestamp | null }

const linksCol = collection(db, 'client_links');

/** A long, random link ID: 128 bits, so it can't be guessed. */
export function newLinkId() {
  const b = new Uint8Array(16); crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export async function createClientLink(by: string, client: { id: string; name: string; color: string; logo?: string | null }) {
  const id = newLinkId();
  await setDoc(doc(linksCol, id), { client: client.id, clientName: client.name, color: client.color, logo: client.logo ?? null, createdBy: by, createdAt: serverTimestamp() });
  await updateDoc(doc(db, 'clients', client.id), { linkId: id, updatedBy: by, updatedAt: serverTimestamp() });
  await logActivity(by, 'created a client link', client.id);
  return id;
}

/** Makes a new link, moves what was published onto it, and deletes the old one, which then stops working. */
export async function resetClientLink(by: string, client: { id: string; name: string; color: string; logo?: string | null }, oldId: string) {
  const id = newLinkId();
  const old = await getDocs(collection(linksCol, oldId, 'calendars'));
  const batch = writeBatch(db);
  batch.set(doc(linksCol, id), { client: client.id, clientName: client.name, color: client.color, logo: client.logo ?? null, createdBy: by, createdAt: serverTimestamp() });
  old.docs.forEach((d) => { batch.set(doc(linksCol, id, 'calendars', d.id), d.data()); batch.delete(d.ref); });
  const oldReports = await getDocs(collection(linksCol, oldId, 'reports'));
  oldReports.docs.forEach((d) => { batch.set(doc(linksCol, id, 'reports', d.id), d.data()); batch.delete(d.ref); });
  // Top Reel pictures go in their own writes after the batch: six pictures can be close to a batch's size limit.
  const oldReels = await getDocs(collection(linksCol, oldId, 'report_reels'));
  const oldFeedback = await getDocs(collection(linksCol, oldId, 'feedback'));
  oldFeedback.docs.forEach((d) => { batch.set(doc(linksCol, id, 'feedback', d.id), d.data()); batch.delete(d.ref); });
  batch.delete(doc(linksCol, oldId));
  batch.update(doc(db, 'clients', client.id), { linkId: id, updatedBy: by, updatedAt: serverTimestamp() });
  await movePublishedPhotos(oldId, id);
  for (const d of oldReels.docs) { await setDoc(doc(linksCol, id, 'report_reels', d.id), d.data()); await deleteDoc(d.ref); }
  old.docs.forEach((d) => batch.update(doc(campaignsCol, d.id), { publishedTo: id }));
  await batch.commit();
  await logActivity(by, 'reset a client link', client.id);
  return id;
}

/** Labels of post notes that stay with the team: design and production details. */
const INTERNAL_LABEL = /brief|design|visual|size|dimension|palette|font|audio|asset|needs|spoc/i;

export function toClientPost(it: ViewItem): ClientPost {
  const first = it.caption ? null : it.blocks.find((b) => b.text && !INTERNAL_LABEL.test(b.label ?? ''));
  const details = it.blocks.filter((b) => !b.heading && (b.text || b.items?.length) && !INTERNAL_LABEL.test(b.label ?? ''));
  return {
    id: it.id, date: it.date, when: it.when, group: it.group, title: it.title, kind: it.kind, format: it.format,
    platforms: it.platforms, caption: it.caption, hashtags: it.hashtags, status: it.effStatus, extra: !!it.extra, photos: it.photos ?? 0,
    idea: first && first.text ? { label: first.label ?? null, text: first.text } : null,
    details: details.map((b) => ({ ...(b.label ? { label: b.label } : {}), ...(b.text ? { text: b.text } : {}), ...(b.items ? { items: b.items } : {}) })),
  };
}

/** Puts a read-only copy of the calendar on the client's link. Team notes, briefs and links stay internal. */
export async function publishCalendar(by: string, linkId: string, campaign: Campaign, items: ViewItem[]) {
  const copy: PublishedCalendar = {
    title: campaign.title, start: campaign.start ?? null, end: campaign.end ?? null, groupNotes: campaign.groupNotes ?? {},
    // Shoot days, and the overview's notes about them, reach the client only when the team chooses.
    overview: (campaign.overview ?? []).filter((b) => campaign.shootsOnClientLink || !/shoot/i.test(b.label ?? '')),
    shoots: campaign.shootsOnClientLink ? campaign.shoots ?? [] : [],
    posts: items.filter((it) => !it.hideFromClient).map(toClientPost),
  };
  await publishPhotos(linkId, campaign.id, copy.posts.filter((p) => p.photos).map((p) => p.id));
  await setDoc(doc(linksCol, linkId, 'calendars', campaign.id), { ...copy, publishedBy: by, publishedAt: serverTimestamp() });
  await updateCampaign(by, campaign.id, { publishedTo: linkId, publishedAt: serverTimestamp() as unknown as Timestamp });
  await logActivity(by, 'published a calendar to the client link', campaign.id);
}

export async function unpublishCalendar(by: string, linkId: string, cid: string) {
  await deleteDoc(doc(linksCol, linkId, 'calendars', cid));
  await unpublishPhotos(linkId, cid);
  await updateCampaign(by, cid, { publishedTo: null, publishedAt: null });
  await logActivity(by, 'took a calendar off the client link', cid);
}

export async function readClientLink(linkId: string) {
  const link = await getDoc(doc(linksCol, linkId));
  if (!link.exists()) return null;
  const cals = await getDocs(collection(linksCol, linkId, 'calendars'));
  const report = await readSharedReport(linkId);
  return {
    link: link.data() as ClientLinkDoc,
    report,
    calendars: cals.docs.map((d) => ({ id: d.id, ...(d.data() as PublishedCalendar) })).sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '')),
  };
}
