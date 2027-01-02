import { collection, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { logActivity } from './activity';
import { addItems, blankItem, type Campaign, type Link } from './calendars';
import { createBrief, type BriefFields } from './briefs';
import type { Client } from './clients';

/**
 * Trends: a round-up of what is going around on Instagram, with ideas and a creative brief for each client.
 * A round-up comes in as one .json file and is kept in campaigns/hub-trends/rounds/{date}. That place is already
 * covered by the database rules for the team (members read, admins and members write, no client access), so this
 * page needs no rule change. There is no campaign called hub-trends, so it never shows up as a calendar.
 *
 * { "hub": "sis-trends", "version": 1, "date": "YYYY-MM-DD", "trends": [Trend] }
 */
export interface TrendBrief { title: string; format: 'reel' | 'carousel' | 'static' | 'story'; hook: string; direction: string; visual: string; caption: string; hashtags: string; assets: string; notes: string }
export interface TrendIdea { id: string; industry: string; clients: string[]; angle: string; brief: TrendBrief }
export interface Trend {
  id: string; name: string; how: string;
  /** When a source listed it, and the last day it is likely to feel fresh. */
  listed: string; useBy: string;
  sound: string; soundUrl: string;
  /** True for a commercial song, which business accounts often can't use. */
  licensed: boolean;
  links: Link[]; ideas: TrendIdea[];
  skip: { clients: string[]; why: string }[];
}
export interface TrendChoice { what: 'added' | 'skipped'; by: string; cid?: string; postId?: string }
export interface TrendRound { id: string; date: string; trends: Trend[]; choices: Record<string, TrendChoice | null>; checked: Record<string, string> }

const roundsCol = collection(db, 'campaigns', 'hub-trends', 'rounds');
export const choiceKey = (idea: TrendIdea, client: string) => `${idea.id}_${client}`;

export function watchTrends(onChange: (r: TrendRound[]) => void, onError: (e: Error) => void) {
  return onSnapshot(roundsCol, (snap) => onChange(snap.docs.map((d) => {
    const x = d.data() as Partial<TrendRound>;
    return { id: d.id, date: x.date ?? d.id, trends: x.trends ?? [], choices: x.choices ?? {}, checked: x.checked ?? {} };
  }).sort((a, b) => b.date.localeCompare(a.date))), onError);
}

const str = (v: unknown, max = 3000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) ? v : '');
const web = (v: unknown) => (/^https:\/\/[^\s"'<>]+$/.test(str(v, 1000)) ? str(v, 1000) : '');
const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []) as Record<string, unknown>[];
const slugs = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => str(x, 60)).filter((x) => /^[a-z0-9-]+$/.test(x));
const key = (v: unknown) => (/^[a-z0-9-]{1,40}$/.test(str(v)) ? str(v) : '');

/** Reads a trends file's text. Throws a plain-words error when it isn't one; anything the page doesn't know is left out. */
export function readTrendsFile(text: string) {
  const wrong = "This file isn't a trends file. Pick the .json file made for this page.";
  let f: Record<string, unknown>;
  try { f = JSON.parse(text) as Record<string, unknown>; } catch { throw new Error(wrong); }
  if (!f || typeof f !== 'object' || f.hub !== 'sis-trends') throw new Error(wrong);
  if (f.version !== 1) throw new Error('This trends file was made for a newer version of the hub.');
  const date = day(f.date);
  if (!date) throw new Error('The trends file has no date.');
  const seen = new Set<string>();
  const once = (id: string, what: string) => { if (!id || seen.has(id)) throw new Error(`The trends file has ${what} with a missing or repeated id.`); seen.add(id); return id; };
  const trends = list(f.trends, 20).map((t): Trend => ({
    id: once(key(t.id), 'a trend'), name: str(t.name, 120), how: str(t.how), listed: day(t.listed), useBy: day(t.useBy),
    sound: str(t.sound, 200), soundUrl: web(t.soundUrl), licensed: t.licensed === true,
    links: list(t.links, 6).map((l) => ({ label: str(l.label, 80), url: web(l.url) })).filter((l) => l.label && l.url),
    ideas: list(t.ideas, 20).map((i): TrendIdea => {
      const b = (i.brief ?? {}) as Record<string, unknown>;
      return {
        id: once(key(i.id), 'an idea'), industry: str(i.industry, 80), clients: slugs(i.clients), angle: str(i.angle, 600),
        brief: {
          title: str(b.title, 200), format: (['reel', 'carousel', 'static', 'story'] as const).find((x) => x === b.format) ?? 'reel',
          hook: str(b.hook, 400), direction: str(b.direction), visual: str(b.visual), caption: str(b.caption), hashtags: str(b.hashtags, 400), assets: str(b.assets, 1000), notes: str(b.notes),
        },
      };
    }).filter((i) => i.angle && i.brief.title),
    skip: list(t.skip, 10).map((s) => ({ clients: slugs(s.clients), why: str(s.why, 400) })).filter((s) => s.clients.length && s.why),
  })).filter((t) => t.name);
  if (!trends.length) throw new Error('The trends file has no trends in it.');
  return { date, trends };
}

/** Saves a round-up. Loading the same date again updates its trends and keeps what was added, skipped or checked. */
export async function saveTrends(by: string, r: { date: string; trends: Trend[] }) {
  await setDoc(doc(roundsCol, r.date), { ...r, addedBy: by, addedAt: serverTimestamp() }, { mergeFields: ['date', 'trends', 'addedBy', 'addedAt'] });
  await logActivity(by, `added ${r.trends.length} trends`, r.date);
}

export const setChecked = (round: string, trend: string, by: string) => updateDoc(doc(roundsCol, round), { [`checked.${trend}`]: by });
export const setChoice = (round: string, idea: TrendIdea, client: string, c: TrendChoice | null) => {
  // An empty choice means undecided; kept as null so Undo needs no special delete.
  return updateDoc(doc(roundsCol, round), { [`choices.${choiceKey(idea, client)}`]: c });
};

/** Turns an idea into a draft post on the client's calendar, then a creative brief for the designer, linked to it. */
export async function addIdea(by: string, x: { round: string; trend: Trend; idea: TrendIdea; client: Client; campaign: Campaign; order: number; date: string; assignee: string; deadline: string }) {
  const { trend, idea, client, campaign } = x;
  const b = idea.brief;
  const tags = [...new Set(b.hashtags.match(/#[\p{L}\p{N}_]+/gu) ?? [])];
  const links = [...trend.links, ...(trend.soundUrl ? [{ label: 'Sound', url: trend.soundUrl }] : [])];
  const [postId] = await addItems(by, campaign.id, [blankItem(x.order, {
    title: b.title, date: x.date, format: b.format, kind: b.format === 'story' ? 'story' : 'post', platforms: ['instagram'], caption: b.caption || null, hashtags: tags,
    blocks: [{ label: 'Idea', text: idea.angle }], links, note: `From the trend "${trend.name}". The brief is on the Briefs page.`, extra: true, photos: 0,
  })]);
  await setChoice(x.round, idea, client.id, { what: 'added', by, cid: campaign.id, postId: postId! });
  const fields: BriefFields = {
    client: client.name, clientSlug: client.id, title: b.title, assignee: x.assignee, deadline: x.deadline,
    format: { reel: 'Reel / Video', carousel: 'Carousel', static: 'Static / Graphic', story: 'Story' }[b.format], platforms: ['Instagram'], priority: 'High',
    hook: b.hook, direction: b.direction, visual: b.visual, caption: b.caption, hashtags: b.hashtags, assets: b.assets,
    refs: links.map((l) => `${l.label}: ${l.url}`).join('\n'),
    notes: [b.notes, trend.licensed && `Sound: "${trend.sound}" is a commercial song. Check the client's account can use it, or pick another from Instagram's library.`].filter(Boolean).join('\n'),
    postCid: campaign.id, postId, postTitle: b.title,
  };
  try { await createBrief(by, fields); } catch (e) { throw new Error(`The post is on the calendar, but the brief wasn't saved (${e instanceof Error ? e.message : String(e)}). Open the post and press Write a brief.`); }
}
