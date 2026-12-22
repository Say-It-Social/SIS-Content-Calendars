import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, type Timestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { logActivity } from './activity';

/** One month of numbers, stored at reports/{client}/months/{YYYY-MM}, in the same fields the old Reports page uses. */
export type MonthData = Record<string, number | string | undefined> & { notes?: string; fmt_best?: string };
export interface AdsCampaign { name: string; leads: number; spend: number; reach: number }
export interface AdsData { period?: string; total: { leads: number; spend: number; reach: number }; campaigns: AdsCampaign[] }
export interface ReportData { months: Record<string, MonthData>; ads: AdsData | null }
export interface SharedReport extends ReportData { clientName: string; sharedBy?: string; sharedAt?: Timestamp | null }

export type Platform = 'all' | 'li' | 'yt' | 'tw';
export const PLATFORM_TABS: { value: Platform; label: string }[] = [
  { value: 'all', label: 'Instagram and Facebook' }, { value: 'li', label: 'LinkedIn' }, { value: 'yt', label: 'YouTube' }, { value: 'tw', label: 'X' },
];

/** The fields of the month form, in groups, with the same keys as the old page. */
export const FIELD_GROUPS: { title: string; fields: [string, string][] }[] = [
  { title: 'Instagram', fields: [['ig_views', 'Views'], ['ig_reach', 'Reach'], ['ig_interactions', 'Interactions'], ['ig_link_clicks', 'Link clicks'], ['ig_profile_visits', 'Profile visits'], ['ig_follows', 'New follows']] },
  { title: 'Facebook', fields: [['fb_views', 'Views'], ['fb_reach', 'Reach'], ['fb_interactions', 'Interactions'], ['fb_link_clicks', 'Link clicks'], ['fb_profile_visits', 'Profile visits'], ['fb_follows', 'New follows']] },
  { title: 'LinkedIn', fields: [['li_impressions', 'Impressions'], ['li_reactions', 'Reactions'], ['li_comments', 'Comments'], ['li_reposts', 'Reposts'], ['li_clicks', 'Clicks'], ['li_follows', 'New followers'], ['li_page_views', 'Page views'], ['li_unique_visitors', 'Unique visitors']] },
  { title: 'YouTube', fields: [['yt_views', 'Views'], ['yt_watch_hours', 'Watch time (hours)'], ['yt_subscribers', 'New subscribers'], ['yt_impressions', 'Impressions'], ['yt_ctr', 'Click-through rate (%)'], ['yt_likes', 'Likes'], ['yt_comments', 'Comments'], ['yt_shares', 'Shares'], ['yt_shorts_views', 'Shorts views']] },
  { title: 'X', fields: [['tw_impressions', 'Impressions'], ['tw_likes', 'Likes'], ['tw_retweets', 'Reposts'], ['tw_replies', 'Replies'], ['tw_clicks', 'Link clicks'], ['tw_follows', 'Followers gained']] },
  { title: 'Ads', fields: [['ad_spend', 'Spend (₹)'], ['ad_reach', 'Reach'], ['ad_results', 'Results'], ['ad_cpr', 'Cost per result (₹)']] },
  { title: 'Posts published', fields: [['posts_ig', 'Instagram'], ['posts_fb', 'Facebook'], ['posts_li', 'LinkedIn'], ['posts_yt', 'YouTube'], ['posts_tw', 'X']] },
  { title: 'Formats', fields: [['fmt_reels', 'Reels'], ['fmt_carousels', 'Carousels'], ['fmt_statics', 'Statics'], ['fmt_stories', 'Stories'], ['fmt_videos', 'Videos']] },
];
export const NUMBER_FIELDS = FIELD_GROUPS.flatMap((g) => g.fields.map(([k]) => k));

export const num = (d: MonthData | undefined, k: string) => +(d?.[k] ?? 0) || 0;
export const fmtNum = (n: number | undefined | null) => {
  if (n == null || Number.isNaN(n) || n === 0) return '—';
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return Math.round(n).toLocaleString('en-IN');
};
export const change = (cur: number, prev: number | null) => (prev && cur ? Math.round(((cur - prev) / prev) * 100) : null);
export const fmtMonth = (k: string) => new Date(`${k}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
export const both = (d: MonthData | undefined, f: string) => num(d, `ig_${f}`) + num(d, `fb_${f}`);
export const postsTotal = (d: MonthData | undefined) => ['ig', 'fb', 'li', 'yt', 'tw'].reduce((s, p) => s + num(d, `posts_${p}`), 0);
export const engagementRate = (d: MonthData | undefined, pre?: 'ig' | 'fb') => {
  const reach = pre ? num(d, `${pre}_reach`) : both(d, 'reach');
  const inter = pre ? num(d, `${pre}_interactions`) : both(d, 'interactions');
  return reach > 0 ? (inter / reach) * 100 : null;
};

function parseAds(raw: unknown): AdsData | null {
  if (typeof raw !== 'string') return null;
  try {
    const a = JSON.parse(raw) as AdsData;
    return a && a.total && Array.isArray(a.campaigns) ? a : null;
  } catch { return null; }
}

export async function loadReport(cid: string): Promise<ReportData> {
  const snap = await getDocs(collection(db, 'reports', cid, 'months'));
  const months: Record<string, MonthData> = {};
  let ads: AdsData | null = null;
  snap.forEach((d) => {
    if (d.id === '_ads') ads = parseAds(d.data().adsData);
    else if (/^\d{4}-\d{2}$/.test(d.id)) months[d.id] = d.data() as MonthData;
  });
  return { months, ads };
}

/** Saves a month the same way the old page does: every number field, plus notes and best format when given. */
export async function saveMonth(by: string, cid: string, month: string, values: Record<string, string>) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('Pick a month.');
  const data: MonthData = {};
  NUMBER_FIELDS.forEach((f) => { data[f] = +(values[f] ?? '') || 0; });
  if (values.notes?.trim()) data.notes = values.notes.trim();
  if (values.fmt_best?.trim()) data.fmt_best = values.fmt_best.trim();
  await setDoc(doc(db, 'reports', cid, 'months', month), data, { merge: true });
  await logActivity(by, 'saved report numbers', `${cid} ${month}`);
}

export async function deleteMonth(by: string, cid: string, month: string) {
  await deleteDoc(doc(db, 'reports', cid, 'months', month));
  await logActivity(by, 'removed a report month', `${cid} ${month}`);
}

const sharedRef = (linkId: string) => doc(db, 'client_links', linkId, 'reports', 'main');

/** Puts a copy of the report on the client's link. The client sees this copy, never the team's own data. */
export async function shareReport(by: string, linkId: string, clientName: string, r: ReportData) {
  await setDoc(sharedRef(linkId), { clientName, months: r.months, ads: r.ads, sharedBy: by, sharedAt: serverTimestamp() });
  await logActivity(by, 'shared a report on the client link', clientName);
}

export async function unshareReport(by: string, linkId: string, clientName: string) {
  await deleteDoc(sharedRef(linkId));
  await logActivity(by, 'took a report off the client link', clientName);
}

export async function readSharedReport(linkId: string) {
  const s = await getDoc(sharedRef(linkId));
  return s.exists() ? (s.data() as SharedReport) : null;
}

/** Saves numbers read from Meta's files. Only the fields that were found change; every other number stays as it is. */
export async function saveImported(by: string, cid: string, months: Record<string, Record<string, number>>, ads: AdsData | null) {
  for (const [m, fields] of Object.entries(months)) {
    if (!/^\d{4}-\d{2}$/.test(m)) continue;
    await setDoc(doc(db, 'reports', cid, 'months', m), fields, { merge: true });
  }
  if (ads) await setDoc(doc(db, 'reports', cid, 'months', '_ads'), { adsData: JSON.stringify(ads) }, { merge: true });
  await logActivity(by, 'imported Meta numbers into a report', `${cid} ${Object.keys(months).sort().join(', ')}${ads ? ' and ads' : ''}`);
}

/** The numbers the team types for one platform: Business Suite's or YouTube Studio's monthly numbers, posts and formats. */
export type TypedPlatform = 'ig' | 'fb' | 'yt';
export const TYPED_NAME: Record<TypedPlatform, string> = { ig: 'Instagram', fb: 'Facebook', yt: 'YouTube' };
export const TYPED_FORMATS: [string, string][] = [['fmt_reels', 'Reels'], ['fmt_carousels', 'Carousels'], ['fmt_statics', 'Statics'], ['fmt_stories', 'Stories'], ['fmt_videos', 'Videos']];
/** Numbers that keep their decimals: YouTube shows watch time in hours and click-through rate as a percentage. */
export const DECIMAL_FIELDS = new Set(['yt_watch_hours', 'yt_ctr']);
/** YouTube's uploads are typed as long videos and Shorts; their sum is the YouTube posts count the report uses. */
export const YT_UPLOADS: [string, string][] = [['yt_videos_published', 'Videos published'], ['yt_shorts_published', 'Shorts published']];
export const typedFields = (p: TypedPlatform): { title: string; hint?: string; fields: [string, string, string?][] }[] => p === 'yt' ? [
  { title: 'From YouTube Studio', hint: 'Open Analytics in YouTube Studio, pick the whole month and copy each number.', fields: [
    ['yt_views', 'Views'], ['yt_watch_hours', 'Watch time', 'hours'], ['yt_subscribers', 'New subscribers'],
    ['yt_impressions', 'Impressions'], ['yt_ctr', 'Impressions click-through rate', '%'], ['yt_shorts_views', 'Shorts views'],
  ] },
  { title: 'Likes, comments and shares', hint: 'Advanced mode in Analytics shows these for the month.', fields: [['yt_likes', 'Likes'], ['yt_comments', 'Comments'], ['yt_shares', 'Shares']] },
  { title: 'Uploads', fields: YT_UPLOADS },
] : [
  { title: 'From the Insights cards', hint: 'Pick the whole month in Meta Business Suite Insights and copy each card’s number.', fields: [
    [`${p}_reach`, 'Reach', 'Viewers card'], [`${p}_views`, 'Views'], [`${p}_interactions`, 'Interactions'],
    [`${p}_link_clicks`, 'Link clicks'], [`${p}_profile_visits`, p === 'ig' ? 'Profile visits' : 'Page visits'], [`${p}_follows`, 'New follows'],
  ] },
  { title: 'Posts', fields: [[`posts_${p}`, 'Posts published'], ...TYPED_FORMATS.map(([k, l]) => [`${k}_${p}`, l] as [string, string])] },
];

/**
 * Saves numbers typed for one platform and month. Only the numbers given change: a box left empty keeps
 * what is there now, and 0 clears a number. Each format's total is Instagram's plus Facebook's, the same
 * rule the Meta import uses, so the other platform keeps its share. For YouTube, the posts count is
 * videos plus Shorts, so typing one of them keeps the other.
 */
export function typedChanges(p: TypedPlatform, typed: Record<string, number>, had: MonthData | undefined) {
  const out: Record<string, number> = { ...typed };
  if (p === 'yt') {
    if (YT_UPLOADS.some(([k]) => typed[k] != null)) out.posts_yt = YT_UPLOADS.reduce((s, [k]) => s + (typed[k] ?? num(had, k)), 0);
    return out;
  }
  for (const [fmt] of TYPED_FORMATS) {
    if (typed[`${fmt}_${p}`] == null) continue;
    const other = p === 'ig' ? 'fb' : 'ig';
    out[fmt] = typed[`${fmt}_${p}`]! + num(had, `${fmt}_${other}`);
  }
  return out;
}

export async function saveTyped(by: string, cid: string, month: string, p: TypedPlatform, typed: Record<string, number>, had: MonthData | undefined) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('Pick a month.');
  const fields = typedChanges(p, typed, had);
  if (!Object.keys(fields).length) throw new Error('Type at least one number.');
  await setDoc(doc(db, 'reports', cid, 'months', month), fields, { merge: true });
  await logActivity(by, `typed ${TYPED_NAME[p]} report numbers`, `${cid} ${month}`);
  return fields;
}
