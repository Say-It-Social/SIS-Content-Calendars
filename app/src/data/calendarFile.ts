import { doc, serverTimestamp, setDoc, collection } from 'firebase/firestore';
import { db } from '../firebase';
import { logActivity } from './activity';
import { addItems, blankItem, FORMATS, PLATFORMS, slugify, STATUSES, type Block, type Item, type Shoot, type Status } from './calendars';

/**
 * A calendar file: a whole calendar (overview, posts, Stories, scripts and captions) in one .json file,
 * made from a client's plan PDF, so the team can bring it into the hub with one upload.
 *
 * { "hub": "sis-calendar", "version": 1, "client": "<client slug>",
 *   "calendar": { "title", "type", "start": "YYYY-MM-DD", "end", "overview": Block[], "groupNotes": {}, "shoots": Shoot[] },
 *   "items": [{ "date", "when", "group", "kind", "format", "title", "platforms", "facts", "caption", "hashtags", "blocks", "status" }] }
 *
 * Everything is checked and trimmed here; anything the hub doesn't know is left out.
 */
export interface CalendarFile {
  client: string;
  calendar: { title: string; type: string; start: string | null; end: string | null; overview: Block[]; groupNotes: Record<string, string>; shoots: Shoot[] };
  items: Omit<Item, 'id'>[];
}

const MAX_ITEMS = 300;
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'));
const str = (v: unknown, max = 5000) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const strs = (v: unknown, max = 60, len = 2000) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter((x): x is string => !!x).slice(0, max) : []);

function blocks(v: unknown): Block[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 40).flatMap((b) => {
    if (!b || typeof b !== 'object') return [];
    const o = b as Record<string, unknown>;
    const out: Block = {};
    const heading = str(o.heading, 200), label = str(o.label, 200), text = str(o.text, 8000), items = strs(o.items, 60, 2000);
    if (heading) out.heading = heading;
    if (label) out.label = label;
    if (text) out.text = text;
    if (items.length) out.items = items;
    return out.text || out.items || out.heading ? [out] : [];
  });
}

/** Reads a calendar file's text. Throws a plain-words error when it isn't one, or is for another client. */
export function readCalendarFile(text: string, clientSlug: string): CalendarFile {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error("This file isn't a calendar file. Pick the .json file made for this calendar."); }
  const f = raw as Record<string, unknown>;
  if (!f || typeof f !== 'object' || f.hub !== 'sis-calendar') throw new Error("This file isn't a calendar file. Pick the .json file made for this calendar.");
  if (f.version !== 1) throw new Error('This calendar file was made for a newer version of the hub.');
  if (f.client !== clientSlug) throw new Error(`This calendar file is for another client (${String(f.client).slice(0, 60)}). Open that client's page and import it there.`);
  const c = (f.calendar ?? {}) as Record<string, unknown>;
  const title = str(c.title, 160);
  if (!title) throw new Error('The calendar file has no calendar name.');
  const start = isDate(c.start) ? c.start : null;
  const end = isDate(c.end) ? c.end : null;
  if (start && end && end < start) throw new Error('The calendar file ends before it starts.');
  const groupNotes: Record<string, string> = {};
  if (c.groupNotes && typeof c.groupNotes === 'object') for (const [k, v] of Object.entries(c.groupNotes as Record<string, unknown>).slice(0, 20)) { const kk = str(k, 160), vv = str(v, 2000); if (kk && vv) groupNotes[kk] = vv; }
  const shoots: Shoot[] = (Array.isArray(c.shoots) ? c.shoots : []).slice(0, 40).flatMap((s) => {
    const o = (s ?? {}) as Record<string, unknown>;
    const t = str(o.title, 200);
    return isDate(o.date) && t ? [{ date: o.date, title: t, what: str(o.what, 2000) ?? '', priority: o.priority === 'essential' ? 'essential' as const : 'optional' as const }] : [];
  });
  if (!Array.isArray(f.items) || !f.items.length) throw new Error('The calendar file has no posts in it.');
  if (f.items.length > MAX_ITEMS) throw new Error(`The calendar file has ${f.items.length} posts; the hub takes up to ${MAX_ITEMS} at once.`);
  const statuses = STATUSES.map((s) => s.value) as string[];
  const items = f.items.map((x, i) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const format = (FORMATS as readonly string[]).includes(o.format as string) ? (o.format as string) : 'post';
    const date = isDate(o.date) ? o.date : null;
    return blankItem(i + 1, {
      date, when: date ? null : str(o.when, 80), group: str(o.group, 160),
      kind: o.kind === 'story' || format === 'story' ? 'story' : 'post', format,
      title: str(o.title, 200) ?? `${format === 'story' ? 'Story' : 'Post'} ${i + 1}`,
      platforms: (Array.isArray(o.platforms) ? o.platforms : []).filter((p): p is string => (PLATFORMS as readonly string[]).includes(p as string)).filter((p, j, a) => a.indexOf(p) === j),
      facts: strs(o.facts, 10, 200), caption: str(o.caption, 5000),
      hashtags: strs(o.hashtags, 40, 100).filter((h) => /^#[\p{L}\p{N}_]+$/u.test(h)),
      blocks: blocks(o.blocks),
      status: statuses.includes(o.status as string) ? (o.status as Status) : 'planning',
    });
  });
  return { client: clientSlug, calendar: { title, type: str(c.type, 40) ?? 'monthly', start, end, overview: blocks(c.overview), groupNotes, shoots }, items };
}

/** Makes a new calendar from a calendar file. It starts off the client link, like any new calendar. */
export async function importCalendarFile(by: string, file: CalendarFile) {
  const id = `${file.client}-${slugify(file.calendar.title) || 'calendar'}-${Date.now().toString(36).slice(-4)}`;
  await setDoc(doc(collection(db, 'campaigns'), id), {
    client: file.client, ...file.calendar, legacy: false, legacyUrl: null, publishedTo: null, archived: false,
    createdBy: by, createdAt: serverTimestamp(),
  });
  await addItems(by, id, file.items);
  await logActivity(by, `imported a calendar file (${file.items.length} posts)`, id);
  return id;
}
