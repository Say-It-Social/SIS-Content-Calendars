import { addDoc, collection, deleteDoc, deleteField, doc, onSnapshot, query, serverTimestamp, updateDoc, where, type Timestamp } from 'firebase/firestore';
import { db } from '../firebase';

// Briefs keep the fields that briefs.html reads and writes. The client's name stays in `client` for the old page;
// the new app also saves the client's slug and, when the brief is for a calendar post, which post.

export type BriefStatus = 'briefed' | 'in-production' | 'review' | 'approved' | 'posted';
export const BRIEF_STATUSES: { value: BriefStatus; label: string; color: string }[] = [
  { value: 'briefed', label: 'Briefed', color: '#E6E6E6' },
  { value: 'in-production', label: 'In production', color: '#FFC107' },
  { value: 'review', label: 'Awaiting review', color: '#F15A40' },
  { value: 'approved', label: 'Approved', color: '#00B8B5' },
  { value: 'posted', label: 'Posted', color: 'var(--navy-fill)' },
];
export const briefStatusLabel = (s: string) => BRIEF_STATUSES.find((x) => x.value === s)?.label ?? 'Briefed';
export const nextBriefStatus = (s: string): BriefStatus => {
  const i = BRIEF_STATUSES.findIndex((x) => x.value === s);
  return BRIEF_STATUSES[(i + 1) % BRIEF_STATUSES.length]!.value;
};

export const BRIEF_FORMATS = ['Static / Graphic', 'Reel / Video', 'Story', 'Carousel', 'LinkedIn Article'];
export const BRIEF_PLATFORMS = ['Instagram', 'Facebook', 'LinkedIn', 'YouTube', 'Twitter/X'];
export const BRIEF_PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'] as const;
export type BriefPriority = (typeof BRIEF_PRIORITIES)[number];

/** Calendar formats and platforms, matched to the brief's own words. */
export const formatFromPost = (f?: string) => ({ static: 'Static / Graphic', post: 'Static / Graphic', reel: 'Reel / Video', video: 'Reel / Video', story: 'Story', carousel: 'Carousel', article: 'LinkedIn Article' } as Record<string, string>)[f ?? ''] ?? '';
export const platformFromPost = (p: string) => ({ instagram: 'Instagram', facebook: 'Facebook', linkedin: 'LinkedIn', youtube: 'YouTube', x: 'Twitter/X' } as Record<string, string>)[p] ?? '';

export interface BriefFields {
  client: string;
  clientSlug: string;
  title: string;
  assignee: string;
  deadline: string;
  format: string;
  platforms: string[];
  priority: BriefPriority;
  hook: string;
  direction: string;
  visual: string;
  caption: string;
  hashtags: string;
  refs: string;
  assets: string;
  notes: string;
  /** Set when the brief is for a calendar post. */
  postCid?: string;
  postId?: string;
  postTitle?: string;
}
export interface Brief extends Partial<BriefFields> { id: string; client: string; title: string; status: BriefStatus; createdBy?: string; createdAt?: Timestamp | null }

export const BRIEF_TEXT_FIELDS: { key: keyof BriefFields; label: string; wa: string; long?: boolean; hint?: string }[] = [
  { key: 'hook', label: 'Hook', wa: 'Hook', hint: 'The opening line or first three seconds' },
  { key: 'direction', label: 'Content direction', wa: 'Direction', long: true },
  { key: 'visual', label: 'Visual brief', wa: 'Visual', long: true },
  { key: 'caption', label: 'Caption notes', wa: 'Caption notes', long: true },
  { key: 'hashtags', label: 'Hashtags', wa: 'Hashtags' },
  { key: 'assets', label: 'Assets needed', wa: 'Assets needed' },
  { key: 'refs', label: 'Reference links', wa: 'References' },
  { key: 'notes', label: 'Other notes', wa: 'Notes', long: true },
];

export const blankBrief = (): BriefFields => ({ client: '', clientSlug: '', title: '', assignee: '', deadline: '', format: '', platforms: [], priority: 'Normal', hook: '', direction: '', visual: '', caption: '', hashtags: '', refs: '', assets: '', notes: '' });

/** What's still missing before a brief can be saved. Same required fields as the old page. */
export function missingBriefFields(f: BriefFields) {
  const miss: string[] = [];
  if (!f.client) miss.push('client');
  if (!f.title.trim()) miss.push('title');
  if (!f.assignee) miss.push('who it is for');
  if (!f.deadline) miss.push('deadline');
  if (!f.format) miss.push('format');
  return miss;
}

const briefsCol = collection(db, 'briefs');

export function watchBriefs(onChange: (b: Brief[]) => void, onError: (e: Error) => void) {
  return onSnapshot(briefsCol, (snap) => onChange(snap.docs.map((d) => ({ ...(d.data() as Omit<Brief, 'id'>), id: d.id }))), onError);
}

/** Briefs written for posts in one calendar. */
export function watchBriefsForCalendar(cid: string, onChange: (b: Brief[]) => void) {
  return onSnapshot(query(briefsCol, where('postCid', '==', cid)), (snap) => onChange(snap.docs.map((d) => ({ ...(d.data() as Omit<Brief, 'id'>), id: d.id }))), () => onChange([]));
}

const clean = (f: BriefFields) => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined) continue;
    out[k] = typeof v === 'string' ? v.trim() : v;
  }
  return out;
};

export async function createBrief(by: string, f: BriefFields) {
  const miss = missingBriefFields(f);
  if (miss.length) throw new Error(`Add the ${miss.join(', ')}.`);
  await addDoc(briefsCol, { ...clean(f), status: 'briefed', createdBy: by, createdAt: serverTimestamp() });
}
export async function updateBrief(id: string, f: BriefFields) {
  const miss = missingBriefFields(f);
  if (miss.length) throw new Error(`Add the ${miss.join(', ')}.`);
  const data = clean(f);
  for (const k of ['postCid', 'postId', 'postTitle'] as const) if (f[k] === undefined) data[k] = deleteField();
  await updateDoc(doc(briefsCol, id), data);
}
export const setBriefStatus = (id: string, status: BriefStatus) => updateDoc(doc(briefsCol, id), { status });
export const deleteBrief = (id: string) => deleteDoc(doc(briefsCol, id));

/** The same WhatsApp message the old page copies. */
export function whatsappText(b: Brief, assigneeName: string) {
  const plats = (b.platforms ?? []).join(', ') || '—';
  return [
    `📋 *CONTENT BRIEF — ${b.client.toUpperCase()}*`,
    '',
    `*Title:* ${b.title}`,
    `*Format:* ${b.format ?? ''}`,
    `*Platform:* ${plats}`,
    `*Assigned to:* ${assigneeName}`,
    `*Deadline:* ${b.deadline || '—'}`,
    `*Priority:* ${b.priority ?? 'Normal'}`,
    '',
    b.hook ? `*Hook:* ${b.hook}` : null,
    b.direction ? `*Direction:*\n${b.direction}` : null,
    b.visual ? `*Visual:* ${b.visual}` : null,
    b.caption ? `*Caption notes:* ${b.caption}` : null,
    b.hashtags ? `*Hashtags:* ${b.hashtags}` : null,
    b.assets ? `*Assets needed:* ${b.assets}` : null,
    b.refs ? `*References:* ${b.refs}` : null,
    b.notes ? `*Notes:* ${b.notes}` : null,
    '',
    '_Say It Social — Brief Builder_',
  ].filter((l) => l !== null).join('\n');
}
