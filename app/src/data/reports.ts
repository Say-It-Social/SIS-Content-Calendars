import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, type Timestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { logActivity } from './activity';

/** One month of numbers, stored at reports/{client}/months/{YYYY-MM}, in the same fields the old Reports page uses. */
export type MonthData = Record<string, number | string | undefined> & { notes?: string; fmt_best?: string };
export interface AdsCampaign { name: string; leads: number; spend: number; reach: number }
export interface AdsData { period?: string; total: { leads: number; spend: number; reach: number }; campaigns: AdsCampaign[] }
/** Up to six top Reels for one month and platform, kept in reports/{client}/reels/{YYYY-MM}_{ig|fb}. */
export interface TopReel { pic: string; views: number; link?: string }
export interface ReelSet { month: string; platform: 'ig' | 'fb'; items: TopReel[] }
export interface ReportData { months: Record<string, MonthData>; ads: AdsData | null; reels?: Record<string, ReelSet> }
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

/** The month's report plus its top Reels (pass withReels false where only the numbers are needed, like the Dashboard). */
export async function loadReport(cid: string, withReels = true): Promise<ReportData> {
  const [snap, reels] = await Promise.all([getDocs(collection(db, 'reports', cid, 'months')), withReels ? loadReels(collection(db, 'reports', cid, 'reels')) : Promise.resolve(undefined)]);
  const months: Record<string, MonthData> = {};
  let ads: AdsData | null = null;
  snap.forEach((d) => {
    if (d.id === '_ads') ads = parseAds(d.data().adsData);
    else if (/^\d{4}-\d{2}$/.test(d.id)) months[d.id] = d.data() as MonthData;
  });
  return reels && Object.keys(reels).length ? { months, ads, reels } : { months, ads };
}

const REEL_ID = /^\d{4}-\d{2}_(ig|fb)$/;
async function loadReels(col: ReturnType<typeof collection>) {
  const out: Record<string, ReelSet> = {};
  (await getDocs(col)).forEach((d) => {
    const r = d.data() as ReelSet;
    if (REEL_ID.test(d.id) && Array.isArray(r.items) && r.items.length) out[d.id] = { month: r.month, platform: r.platform, items: r.items };
  });
  return out;
}
export const reelKey = (month: string, p: 'ig' | 'fb') => `${month}_${p}`;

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
  await Promise.all((['ig', 'fb'] as const).map((p) => deleteDoc(doc(db, 'reports', cid, 'reels', reelKey(month, p)))));
  await logActivity(by, 'removed a report month', `${cid} ${month}`);
}

const sharedRef = (linkId: string) => doc(db, 'client_links', linkId, 'reports', 'main');
// Top Reel pictures are copied one record per month and platform, so the shared report stays small.
const sharedReelsCol = (linkId: string) => collection(db, 'client_links', linkId, 'report_reels');

async function replaceSharedReels(linkId: string, reels: Record<string, ReelSet> | undefined) {
  const old = await getDocs(sharedReelsCol(linkId));
  const keep = new Set(Object.keys(reels ?? {}));
  await Promise.all(old.docs.filter((d) => !keep.has(d.id)).map((d) => deleteDoc(d.ref)));
  await Promise.all(Object.entries(reels ?? {}).map(([k, r]) => setDoc(doc(sharedReelsCol(linkId), k), r)));
}

/** Puts a copy of the report on the client's link. The client sees this copy, never the team's own data. */
export async function shareReport(by: string, linkId: string, clientName: string, r: ReportData) {
  await replaceSharedReels(linkId, r.reels);
  await setDoc(sharedRef(linkId), { clientName, months: r.months, ads: r.ads, sharedBy: by, sharedAt: serverTimestamp() });
  await logActivity(by, 'shared a report on the client link', clientName);
}

export async function unshareReport(by: string, linkId: string, clientName: string) {
  await deleteDoc(sharedRef(linkId));
  await replaceSharedReels(linkId, undefined);
  await logActivity(by, 'took a report off the client link', clientName);
}

export async function readSharedReport(linkId: string): Promise<SharedReport | null> {
  const s = await getDoc(sharedRef(linkId));
  if (!s.exists()) return null;
  const reels = await loadReels(sharedReelsCol(linkId)).catch(() => ({}));
  const r = s.data() as SharedReport;
  return Object.keys(reels).length ? { ...r, reels } : r;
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
export const DECIMAL_FIELDS = new Set(['yt_watch_hours', 'yt_ctr', 'ad_spend', 'ad_cpr', 'ad_cpc']);
/** YouTube's uploads are typed as long videos and Shorts; their sum is the YouTube posts count the report uses. */
export const YT_UPLOADS: [string, string][] = [['yt_videos_published', 'Videos published'], ['yt_shorts_published', 'Shorts published']];
/** Likes to reposts, as Instagram and Facebook name them. Facebook has reactions instead of likes, and no saves or reposts. */
export const ENGAGEMENT: Record<'ig' | 'fb', [string, string][]> = {
  ig: [['ig_likes', 'Likes'], ['ig_comments', 'Comments'], ['ig_shares', 'Shares'], ['ig_saves', 'Saves'], ['ig_reposts', 'Reposts']],
  fb: [['fb_reactions', 'Reactions'], ['fb_comments', 'Comments'], ['fb_shares', 'Shares']],
};
export const AGE_BANDS: [string, string][] = [['13_17', '13-17'], ['18_24', '18-24'], ['25_34', '25-34'], ['35_44', '35-44'], ['45_54', '45-54'], ['55_64', '55-64'], ['65', '65+']];
export const ageKey = (p: 'ig' | 'fb', band: string) => `${p}_age_${band}`;
/** Audience numbers are percentages and keep one or two decimals, like 48.2. */
export const isPercent = (k: string) => /^(ig|fb)_(aud_|age_)/.test(k);
export const isDecimal = (k: string) => DECIMAL_FIELDS.has(k) || isPercent(k);
export const TOP_LISTS: [string, string, string][] = [['top_cities', 'Top cities', 'City'], ['top_countries', 'Top countries', 'Country']];
export type TopRow = [string, number];
/** A top-five list, saved as text like [["Ahmedabad",24.6],["Surat",11]] so it fits the month's record. */
export function topList(d: MonthData | undefined, key: string): TopRow[] {
  const raw = d?.[key];
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const rows = JSON.parse(raw) as unknown;
    return Array.isArray(rows) ? rows.filter((r): r is TopRow => Array.isArray(r) && typeof r[0] === 'string' && typeof r[1] === 'number' && !!r[0].trim()).slice(0, 5) : [];
  } catch { return []; }
}
/** The dates a month's numbers cover when they aren't the whole calendar month, like a 30-day window from Instagram. */
export function periodOf(d: MonthData | undefined): { from: string; to: string; days: number } | null {
  const from = d?.period_from, to = d?.period_to;
  if (typeof from !== 'string' || typeof to !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) return null;
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5);
  return { from, to, days };
}
export const fmtDay = (iso: string, year = false) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });
export const fmtPeriod = (p: { from: string; to: string; days: number }) => `${fmtDay(p.from, p.from.slice(0, 4) !== p.to.slice(0, 4))} to ${fmtDay(p.to, true)}`;
/** Followers shown on reports and the Dashboard: Instagram's only (the user's choice, 29 Dec). Facebook's total stays saved. */
export const followersTotal = (d: MonthData | undefined) => num(d, 'ig_followers_total');

export const typedFields = (p: TypedPlatform): { title: string; hint?: string; ages?: boolean; text?: [string, string]; fields: [string, string, string?][] }[] => p === 'yt' ? [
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
  { title: 'Followers', hint: 'The total on the last day. The report works out the change from the month before.', fields: [[`${p}_followers_total`, 'Total followers']] },
  { title: p === 'ig' ? 'Likes, comments, shares, saves and reposts' : 'Reactions, comments and shares',
    hint: p === 'ig' ? 'For the same dates. Edits rounds big numbers (9.7K), so type the exact number from Insights when you have it.' : 'From Business Suite, Content, for the same dates.',
    fields: ENGAGEMENT[p] },
  // Audience is typed for Instagram only: it's where most followers are, and one audience reads clearer in a report.
  // Facebook audience numbers saved earlier stay saved and still show on the report.
  ...(p === 'ig' ? [
    { title: 'Women and men', hint: 'Follower insights in Edits or Instagram, as percentages.', fields: [['ig_aud_women', 'Women', '%'], ['ig_aud_men', 'Men', '%']] as [string, string, string?][] },
    { title: 'Age', hint: 'Percentages of followers.', ages: true, fields: AGE_BANDS.map(([k, l]) => [ageKey('ig', k), l] as [string, string, string?]) },
  ] : []),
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

/**
 * Saves what was typed for one platform and month. Numbers as typedChanges says; text (the dates and the top
 * lists) only when given; top Reels replace that month's Reels for the platform, and an empty list removes them.
 */
export async function saveTyped(by: string, cid: string, month: string, p: TypedPlatform, typed: Record<string, number>, had: MonthData | undefined,
  extra: { text?: Record<string, string | number>; reels?: TopReel[] | null } = {}) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('Pick a month.');
  const fields: Record<string, number | string> = { ...typedChanges(p, typed, had), ...(extra.text ?? {}) };
  if (!Object.keys(fields).length && extra.reels == null) throw new Error('Type at least one number.');
  if (Object.keys(fields).length) await setDoc(doc(db, 'reports', cid, 'months', month), fields, { merge: true });
  if (extra.reels != null && p !== 'yt') {
    const ref = doc(db, 'reports', cid, 'reels', reelKey(month, p));
    if (extra.reels.length) await setDoc(ref, { month, platform: p, items: extra.reels.slice(0, MAX_REELS) });
    else await deleteDoc(ref);
  }
  await logActivity(by, `typed ${TYPED_NAME[p]} report numbers`, `${cid} ${month}`);
  return fields;
}

export const MAX_REELS = 6;

/**
 * Ads, typed in Type numbers as one row per campaign (the user's word, 29 Dec): name, spend, total reach,
 * cost per click and leads. Saved as ad_campaigns (JSON text) with the month's totals in ad_spend, ad_reach,
 * ad_leads and ad_cpc, so older parts of the report keep working. A month typed before that, with one set of
 * boxes, reads as its first campaign.
 */
export interface AdCampaign { name: string; spend: number; reach: number; cpc: number; leads: number }
export const MAX_CAMPAIGNS = 10;
export function campaignsOf(d: MonthData | undefined): AdCampaign[] {
  if (!d) return [];
  if (typeof d.ad_campaigns === 'string') {
    try {
      const a = JSON.parse(d.ad_campaigns || '[]') as unknown;
      if (Array.isArray(a)) return a.filter((c): c is AdCampaign => !!c && typeof c === 'object').map((c) => ({ name: String(c.name ?? ''), spend: +c.spend || 0, reach: +c.reach || 0, cpc: +c.cpc || 0, leads: +c.leads || 0 }));
    } catch { /* fall through to the single set */ }
  }
  const one = { name: typeof d.ad_campaign === 'string' ? d.ad_campaign : '', spend: num(d, 'ad_spend'), reach: num(d, 'ad_reach'), cpc: num(d, 'ad_cpc'), leads: num(d, 'ad_leads') };
  return one.name || one.spend || one.reach || one.cpc || one.leads ? [one] : [];
}
/** The month's totals. Cost per click for all campaigns is the spend on campaigns with a cost per click, divided by their clicks. */
export function adTotals(cs: AdCampaign[]) {
  const spend = cs.reduce((t, c) => t + c.spend, 0), reach = cs.reduce((t, c) => t + c.reach, 0), leads = cs.reduce((t, c) => t + c.leads, 0);
  const paid = cs.filter((c) => c.cpc > 0 && c.spend > 0);
  const clicks = paid.reduce((t, c) => t + c.spend / c.cpc, 0);
  const cpc = paid.length === 1 ? paid[0]!.cpc : clicks ? Math.round((paid.reduce((t, c) => t + c.spend, 0) / clicks) * 100) / 100 : (cs.find((c) => c.cpc > 0)?.cpc ?? 0);
  return { spend, reach, leads, cpc };
}
/** Makes a Reel's picture small enough that six of them fit in one record: 360 pixels tall, as a JPEG. */
export async function reelPicture(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name} isn't a picture.`);
  const bmp = await createImageBitmap(file).catch(() => { throw new Error(`${file.name} couldn't be read. Try a JPEG or PNG.`); });
  const scale = Math.min(1, 360 / bmp.height, 240 / bmp.width);
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  for (const q of [0.82, 0.72, 0.6]) { const d = c.toDataURL('image/jpeg', q); if (d.length <= 120_000) return d; }
  throw new Error(`${file.name} is too large to keep.`);
}
