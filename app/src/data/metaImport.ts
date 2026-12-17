/**
 * Reads the raw files that Meta lets you download (Meta Business Suite insights, per-post exports and Ads Manager reports)
 * and turns them into the monthly numbers the Reports page keeps. Nothing here writes anything.
 */
import type { Sheet } from './sheets';
import type { AdsCampaign, AdsData } from './reports';

export type Source = 'ig' | 'fb';
/** An account in a per-post export, so the team can leave out accounts that aren't the client's. */
export interface FileAccount { key: string; name: string; posts: number }
export interface FileResult { file: string; sheet: string; kind: 'metric' | 'table' | 'posts' | 'ads' | 'reach' | 'skipped'; summary: string; accounts?: FileAccount[] }
/** Formats are kept per platform as well (fmt_reels_ig, fmt_reels_fb), so importing one platform's posts doesn't wipe out the other's. */
export const FORMATS = ['fmt_reels', 'fmt_carousels', 'fmt_statics', 'fmt_stories', 'fmt_videos'];
/** A month's reach that the files can't give, because Meta's daily viewers can't be added up into a month. */
export interface ReachNeeded { month: string; field: string; file: string; dailySum: number; bestDay: number }
export interface ImportResult {
  months: Record<string, Record<string, number>>;
  /** Reach the team has to type in from the Viewers card in Meta's insights. */
  reach: ReachNeeded[];
  /** "month|field" numbers added up from single posts. They only fill a number the report doesn't have yet. */
  fromPosts: string[];
  ads: AdsData | null;
  files: FileResult[];
  /** Notes for the team about guesses we made, such as how dates were read. */
  notes: string[];
}

const IG: Record<string, string> = {
  views: 'ig_views', 'instagram views': 'ig_views', impressions: 'ig_views', 'instagram impressions': 'ig_views', plays: 'ig_views',
  reach: 'ig_reach', 'instagram reach': 'ig_reach', 'accounts reached': 'ig_reach',
  'content interactions': 'ig_interactions', interactions: 'ig_interactions', 'instagram interactions': 'ig_interactions', 'instagram content interactions': 'ig_interactions', engagement: 'ig_interactions', 'total interactions': 'ig_interactions',
  'instagram link clicks': 'ig_link_clicks', 'link clicks': 'ig_link_clicks', 'website clicks': 'ig_link_clicks', 'external link taps': 'ig_link_clicks',
  'instagram profile visits': 'ig_profile_visits', 'instagram profile visit': 'ig_profile_visits', 'profile visits': 'ig_profile_visits', visits: 'ig_profile_visits', 'profile activity': 'ig_profile_visits',
  viewers: 'ig_reach', 'instagram viewers': 'ig_reach',
  'instagram follows': 'ig_follows', follows: 'ig_follows', 'new followers': 'ig_follows', 'instagram followers': 'ig_follows',
};
const FB: Record<string, string> = {
  views: 'fb_views', 'facebook views': 'fb_views', impressions: 'fb_views', 'facebook impressions': 'fb_views', 'post impressions': 'fb_views',
  viewers: 'fb_reach', 'facebook viewers': 'fb_reach', 'facebook reach': 'fb_reach', reach: 'fb_reach', 'post reach': 'fb_reach',
  'content interactions': 'fb_interactions', interactions: 'fb_interactions', 'facebook interactions': 'fb_interactions', 'facebook content interactions': 'fb_interactions', engagement: 'fb_interactions', 'post engagement': 'fb_interactions', 'total interactions': 'fb_interactions',
  'facebook link clicks': 'fb_link_clicks', 'link clicks': 'fb_link_clicks',
  'facebook visits': 'fb_profile_visits', 'facebook page visits': 'fb_profile_visits', 'page visits': 'fb_profile_visits', 'profile visits': 'fb_profile_visits', visits: 'fb_profile_visits',
  'facebook follows': 'fb_follows', follows: 'fb_follows', 'new follows': 'fb_follows', 'page follows': 'fb_follows', 'new followers': 'fb_follows', 'facebook followers': 'fb_follows',
};
// Card and series names Business Suite uses in some languages and regions, such as "View", "Audience" and "Number of visits".
const EXTRA: [string, string][] = [
  ['view', 'views'], ['number of views', 'views'], ['audience', 'reach'], ['access', 'reach'], ['accounts reached', 'reach'],
  ['total content interaction', 'interactions'], ['total content interactions', 'interactions'], ['content interaction', 'interactions'],
  ['clicks made on the link', 'link_clicks'], ['clicks of links', 'link_clicks'], ['link click', 'link_clicks'],
  ['number of visits', 'profile_visits'], ['visit', 'profile_visits'],
  ['followers', 'follows'], ['follower', 'follows'],
];
for (const [k, f] of EXTRA) { IG[k] ??= `ig_${f}`; FB[k] ??= `fb_${f}`; }
IG['clicks of instagram links'] = 'ig_link_clicks'; FB['clicks of facebook links'] = 'fb_link_clicks';
IG['instagram visit'] = 'ig_profile_visits'; IG['number of visits to instagram profile'] = 'ig_profile_visits'; IG['instagram link click'] = 'ig_link_clicks';
FB['number of visits to facebook page'] = 'fb_profile_visits'; FB['facebook link click'] = 'fb_link_clicks'; FB['facebook visit'] = 'fb_profile_visits';

/** Parts of interactions that per-post exports give as separate columns. */
const PARTS = ['likes', 'reactions', 'comments', 'shares', 'saves'];

/** Turns Hindi digits into 0 to 9, so numbers and dates written in Hindi read the same. */
const digits = (s: string) => s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));
const HINDI_MONTHS: [RegExp, number][] = [
  [/जनवरी/, 1], [/फ़?फरवरी|फ़रवरी/, 2], [/मार्च/, 3], [/अप्रैल/, 4], [/मई/, 5], [/जून/, 6], [/जुलाई/, 7], [/अगस्त/, 8],
  [/सितं?म?बर|सितम्बर|सितंबर/, 9], [/अक्[टत]ूबर/, 10], [/नवं?म?बर|नवम्बर|नवंबर/, 11], [/दिसं?म?बर|दिसम्बर|दिसंबर/, 12],
];
const norm = (s: string) => s.toLowerCase().replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
/** Reads a number as Meta writes it: 1,28,349 or 1,234.5, and also short forms like "1.3 lakhs", "87.3 thousand" or "2 लाख". */
export const toNum = (s: string | undefined) => {
  const t = digits(String(s ?? '')).toLowerCase();
  const mult = /lakh|लाख/.test(t) ? 1e5 : /crore|करोड़/.test(t) ? 1e7 : /thousand|हज़ार|हजार|\bk\b/.test(t) ? 1e3 : /million|\bm\b/.test(t) ? 1e6 : 1;
  const n = parseFloat(t.replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? Math.round(n * mult * 100) / 100 : 0;
};

function namedSource(text: string): Source | null {
  const t = norm(text);
  if (/instagram|\big\b/.test(t)) return 'ig';
  if (/facebook|\bfb\b/.test(t)) return 'fb';
  return null;
}
const SRC_NAME = (s: Source) => (s === 'ig' ? 'Instagram' : 'Facebook');
const fieldFor = (name: string, src: Source) => {
  const map = src === 'ig' ? IG : FB; const n = norm(name);
  if (map[n]) return map[n];
  const stripped = n.replace(/^(instagram|facebook|ig|fb) /, '').replace(/ \(.*\)$/, '');
  return map[stripped] ?? null;
};

/** Reads dates in one column: works out whether 03/04/2026 means 3 April or March 4 from the other dates in it. */
function dateReader(values: string[]) {
  let dayFirst: boolean | null = null;
  for (const raw of values) {
    const v = digits(raw);
    const m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
    if (!m) continue;
    if (+m[1]! > 12) { dayFirst = true; break; }
    if (+m[2]! > 12) { dayFirst = false; break; }
  }
  const guessed = dayFirst === null && values.some((v) => /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(digits(v)));
  const read = (raw: string): string | null => {
    const v = digits(raw).trim(); if (!v) return null;
    // Dates with Hindi month names, like "1 नवंबर 2026".
    const hm = HINDI_MONTHS.find(([re]) => re.test(v));
    if (hm) { const y = v.match(/\d{4}/); if (y) return `${y[0]}-${String(hm[1]).padStart(2, '0')}`; }
    let m = v.match(/^(\d{4})-(\d{2})/); if (m) return `${m[1]}-${m[2]}`;
    m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
    if (m) { const mo = dayFirst ? +m[2]! : +m[1]!; let y = +m[3]!; if (y < 100) y += 2000; return mo >= 1 && mo <= 12 ? `${y}-${String(mo).padStart(2, '0')}` : null; }
    const t = Date.parse(v); if (!Number.isNaN(t)) { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
    return null;
  };
  return { read, guessed };
}

const DATE_HEADS = ['date', 'day', 'publish time', 'published', 'date published', 'created', 'reporting starts', 'month'];
const isDateHead = (h: string) => DATE_HEADS.includes(norm(h)) || /^date\b/.test(norm(h));

/** Adds values into the result. Account-wide numbers beat numbers added up from single posts. */
class Collector {
  months: Record<string, Record<string, number>> = {};
  private from: Record<string, number> = {};
  /** Numbers that came only from single posts (rank 1), apart from post and format counts. */
  fromPosts() { return Object.entries(this.from).filter(([k, r]) => r === 1 && !/\|(posts_|fmt_)/.test(k)).map(([k]) => k); }
  add(sum: Record<string, Record<string, number>>, rank: number) {
    for (const [m, fields] of Object.entries(sum)) for (const [f, v] of Object.entries(fields)) {
      const key = `${m}|${f}`;
      if ((this.from[key] ?? -1) > rank) continue;
      (this.months[m] ??= {})[f] = Math.round(v * 100) / 100; this.from[key] = rank;
    }
  }
}

export function readMeta(files: { name: string; sheets: Sheet[] }[], fallback: Source, leaveOut: Set<string> = new Set()): ImportResult {
  const out = new Collector(); const results: FileResult[] = []; const notes = new Set<string>();
  const reach: ReachNeeded[] = [];
  let ads: AdsData | null = null;
  // Business Suite names some files only "Views" or "Viewers". When the other files in the same batch all say
  // Facebook (or all say Instagram), those go with them instead of with the choice in the pop-up.
  const named = new Set<Source>();
  for (const f of files) for (const sh of f.sheets) { const s = namedSource(`${f.name} ${sh.name} ${(sh.rows[0] ?? []).join(' ')} ${(sh.rows[1] ?? []).join(' ')}`); if (s) named.add(s); }
  const batch: Source | null = named.size === 1 ? [...named][0]! : null;
  const unnamed: string[] = [];
  const pick = (text: string, label: string): Source => {
    const s = namedSource(text); if (s) return s;
    unnamed.push(label); return batch ?? fallback;
  };
  for (const f of files) for (const sh of f.sheets) {
    const label = f.sheets.length > 1 ? `${f.name} · ${sh.name}` : f.name;
    const r = sh.rows; const res = (kind: FileResult['kind'], summary: string) => results.push({ file: label, sheet: sh.name, kind, summary });
    if (!r.length) { res('skipped', 'Empty'); continue; }

    // 1. Meta Business Suite insights: first line is the metric, then Date,Primary.
    if (r.length > 2 && r[0]!.filter(Boolean).length === 1 && r[1]!.length >= 2 && norm(r[1]![0]!) === 'date') {
      const metric = r[0]![0]!; const src = pick(`${metric} ${f.name} ${sh.name}`, label);
      const field = fieldFor(metric, src);
      if (!field) { res('skipped', `“${metric}” isn't a number the report keeps`); continue; }
      const rows = r.slice(2); const dr = dateReader(rows.map((x) => x[0] ?? ''));
      if (dr.guessed) notes.add(`${label}: dates like 03/04 were read as month first, the way Meta writes them.`);
      const sum: Record<string, Record<string, number>> = {}; const days: Record<string, number[]> = {};
      rows.forEach((x) => { const m = dr.read(x[0] ?? ''); if (m) { (sum[m] ??= {})[field] = (sum[m]![field] ?? 0) + toNum(x[1]); (days[m] ??= []).push(toNum(x[1])); } });
      const nm = Object.keys(sum).length;
      // Daily viewers can't be added up into a month's reach: the same people are counted again on each day they come back.
      if (field.endsWith('_reach') && Object.values(days).some((d) => d.length > 1)) {
        for (const [m, d] of Object.entries(days)) reach.push({ month: m, field, file: label, dailySum: d.reduce((a, b) => a + b, 0), bestDay: Math.max(...d) });
        res('reach', `${metric} (${SRC_NAME(src)}), one number per day. Days can't be added up into a month's reach, so type the month's number below.`);
        continue;
      }
      out.add(sum, 2);
      res('metric', `${metric} (${SRC_NAME(src)}), ${nm} month${nm === 1 ? '' : 's'}`);
      continue;
    }

    // Find the header row: the first row with a date-like or campaign column and at least two cells.
    const hi = r.slice(0, 10).findIndex((row) => row.filter(Boolean).length >= 2 && row.some((h) => isDateHead(h) || norm(h) === 'campaign name'));
    if (hi < 0) { res('skipped', "Couldn't find a date column or a campaign column"); continue; }
    const head = r[hi]!.map(norm); const body = r.slice(hi + 1).filter((row) => row.some(Boolean));
    const col = (...names: string[]) => head.findIndex((h) => names.includes(h));

    // 2. Ads Manager.
    if (head.includes('campaign name')) {
      const cName = col('campaign name'), cLeads = col('leads', 'results', 'on-facebook leads', 'meta leads'), cSpend = head.findIndex((h) => h.startsWith('amount spent') || h === 'spend');
      const cReach = col('reach'), cStart = col('reporting starts'), cEnd = col('reporting ends');
      const camps: AdsCampaign[] = []; let total: AdsCampaign | null = null; let start = '', end = '';
      for (const row of body) {
        const c = { name: row[cName] ?? '', leads: toNum(row[cLeads]), spend: toNum(row[cSpend]), reach: toNum(row[cReach]) };
        if (cStart >= 0 && row[cStart]) start = start && start < row[cStart]! ? start : row[cStart]!;
        if (cEnd >= 0 && row[cEnd]) end = end > row[cEnd]! ? end : row[cEnd]!;
        if (!c.name) { if (c.spend || c.leads || c.reach) total = c; } else camps.push(c);
      }
      if (!camps.length) { res('skipped', 'No campaigns in it'); continue; }
      const sum = total ?? camps.reduce((a, c) => ({ name: '', leads: a.leads + c.leads, spend: a.spend + c.spend, reach: a.reach + c.reach }), { name: '', leads: 0, spend: 0, reach: 0 });
      const nice = (d: string) => { const m = d.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1]!, +m[2]! - 1, +m[3]!).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : d; };
      const period = start && end ? `${nice(start)} to ${nice(end)}` : start || end ? nice(start || end) : undefined;
      ads = { ...(period ? { period } : {}), total: { leads: sum.leads, spend: Math.round(sum.spend * 100) / 100, reach: sum.reach }, campaigns: camps };
      // When the whole report is one month, put the totals on that month too.
      const dr = dateReader([start, end]); const ms = dr.read(start), me = dr.read(end);
      if (ms && ms === (me ?? ms)) out.add({ [ms]: { ad_spend: sum.spend, ad_reach: sum.reach, ad_results: sum.leads, ...(sum.leads ? { ad_cpr: Math.round((sum.spend / sum.leads) * 100) / 100 } : {}) } }, 2);
      res('ads', `Meta ads, ${camps.length} campaign${camps.length === 1 ? '' : 's'}${period ? `, ${period}` : ''}`);
      continue;
    }

    // 3. A table with a date column: either one row per day (account totals) or one row per post.
    const perPostHead = head.some((h) => ['post id', 'permalink', 'post type', 'media id', 'post link'].includes(h));
    // In a per-post export the month a post counts in is when it was published, even when the file also has a Date column for each day.
    const cPub = perPostHead ? head.findIndex((h) => ['publish time', 'published', 'date published', 'created'].includes(h)) : -1;
    const cDate = cPub >= 0 ? cPub : head.findIndex(isDateHead);
    const dr = dateReader(body.map((x) => x[cDate] ?? ''));
    if (dr.guessed) notes.add(`${label}: dates like 03/04 were read as month first, the way Meta writes them.`);
    const perPost = perPostHead;
    const cDay = perPost ? head.findIndex((h, i) => i !== cDate && isDateHead(h)) : -1;
    const cId = col('post id', 'media id', 'permalink', 'post link'), cLink = col('permalink', 'post link'), cShare = col('is share');
    const counted = new Set<string>(); let shares = 0;
    const cAcct = col('account username', 'page name', 'account name'), cAcctName = col('account name', 'page name');
    const accounts = new Map<string, FileAccount>();
    const src = pick(`${f.name} ${sh.name} ${head.join(' ')} ${cLink >= 0 ? body.slice(0, 3).map((x) => (x[cLink] ?? '').replace(/^https?:\/\/(www\.)?([^/]+).*$/, '$2')).join(' ') : ''}`, label);
    const sum: Record<string, Record<string, number>> = {};
    // Rows per month: with more than one (daily rows), reach can't be added up.
    const perMonth: Record<string, number> = {};
    for (const row of body) { const m = dr.read(row[cDate] ?? ''); if (m) perMonth[m] = (perMonth[m] ?? 0) + 1; }
    const daily = !perPost && Object.values(perMonth).some((n) => n > 1);
    let reachLeft = false;
    const found = new Set<string>();
    const addTo = (m: string, k: string, v: number) => { (sum[m] ??= {})[k] = (sum[m]![k] ?? 0) + v; found.add(k); };
    const cType = col('post type', 'media type', 'type');
    const hasInter = head.some((h) => fieldFor(h, src)?.endsWith('_interactions'));
    for (const row of body) {
      const m = dr.read(row[cDate] ?? ''); if (!m) continue;
      const acct = perPost && cAcct >= 0 ? row[cAcct] ?? '' : '';
      if (acct) {
        const a = accounts.get(acct) ?? { key: acct, name: cAcctName >= 0 && cAcctName !== cAcct ? row[cAcctName] ?? acct : acct, posts: 0 };
        const pid = cId >= 0 ? row[cId] ?? '' : '';
        if (!pid || !counted.has(pid)) a.posts++;
        accounts.set(acct, a);
        if (leaveOut.has(acct)) { if (pid) counted.add(pid); continue; }
      }
      let parts = 0;
      head.forEach((h, i) => {
        if (i === cDate || i === cDay) return;
        const k = fieldFor(h, src);
        if (k) { if ((perPost || daily) && k.endsWith('_reach')) { if (daily) reachLeft = true; return; } addTo(m, k, toNum(row[i])); }
        else if (perPost && !hasInter && PARTS.includes(h)) parts += toNum(row[i]);
      });
      if (perPost && !hasInter && parts) addTo(m, `${src}_interactions`, parts);
      // Some per-post exports have one row per post per day: count each post once.
      const id = cId >= 0 ? row[cId] ?? '' : '';
      if (perPost && (!id || !counted.has(id))) {
        if (id) counted.add(id);
        // Shares of other posts aren't posts the page made, so they don't count as published.
        if (cShare >= 0 && toNum(row[cShare]) === 1) { shares++; continue; }
        addTo(m, `posts_${src}`, 1);
        const t = `${norm(row[cType] ?? '')} ${cLink >= 0 && /\/reels?\//.test(row[cLink] ?? '') ? 'reel' : ''}`;
        const fmt = /reel/.test(t) ? 'fmt_reels' : /carousel|album/.test(t) ? 'fmt_carousels' : /stor/.test(t) ? 'fmt_stories' : /video/.test(t) ? 'fmt_videos' : /image|photo|static/.test(t) ? 'fmt_statics' : null;
        if (fmt) addTo(m, `${fmt}_${src}`, 1);
      }
    }
    if (reachLeft) for (const m of Object.keys(perMonth)) if (!reach.some((x) => x.month === m && x.field === `${src}_reach`)) {
      const vals = body.filter((row) => dr.read(row[cDate] ?? '') === m).map((row) => { const i = head.findIndex((h) => fieldFor(h, src) === `${src}_reach`); return toNum(row[i]); });
      reach.push({ month: m, field: `${src}_reach`, file: label, dailySum: vals.reduce((a, b) => a + b, 0), bestDay: Math.max(0, ...vals) });
    }
    const accts = [...accounts.values()];
    const withAccounts = () => { if (accts.length > 1) results[results.length - 1]!.accounts = accts; };
    if (!found.size && accts.length > 1) { res('posts', 'Every account in it is left out'); withAccounts(); continue; }
    if (!found.size) { res(reachLeft ? 'reach' : 'skipped', reachLeft ? "Daily reach only. Days can't be added up into a month's reach, so type the month's number below." : "None of its columns are numbers the report keeps"); continue; }
    out.add(sum, perPost ? 1 : 2);
    const n = Object.keys(sum).length;
    if (shares) notes.add(`${label}: ${shares} share${shares === 1 ? '' : 's'} of other posts ${shares === 1 ? "wasn't" : "weren't"} counted as published.`);
    res(perPost ? 'posts' : 'table', `${perPost ? `${Object.values(sum).reduce((t, x) => t + (x[`posts_${src}`] ?? 0), 0)} posts` : 'Daily numbers'} (${SRC_NAME(src)}), ${n} month${n === 1 ? '' : 's'}${perPost && head.includes('reach') ? '. Reach was left out, because post reach can’t be added up.' : reachLeft ? ". Reach was left out, because days can't be added up into a month." : ''}`);
    withAccounts();
  }
  if (unnamed.length) notes.add(batch
    ? `${unnamed.join(', ')} ${unnamed.length === 1 ? "doesn't" : "don't"} say Instagram or Facebook, so ${unnamed.length === 1 ? 'it was' : 'they were'} read as ${SRC_NAME(batch)}, like the other files.`
    : `${unnamed.join(', ')} ${unnamed.length === 1 ? "doesn't" : "don't"} say Instagram or Facebook, so ${unnamed.length === 1 ? 'it was' : 'they were'} read as ${SRC_NAME(fallback)}, the choice above.`);
  return { months: out.months, reach, fromPosts: out.fromPosts(), ads, files: results, notes: [...notes] };
}
