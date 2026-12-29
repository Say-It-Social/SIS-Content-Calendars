// Reads a client's monthly numbers from Meta's Graph API and turns them into the boxes of the hub's
// Type numbers form. It only reads from Meta; it never posts, and it never writes to the hub.
// Uses only Node's own fetch and crypto (the repo installs no packages at its root).
const crypto = require('node:crypto');

const GRAPH = 'https://graph.facebook.com/v25.0';
const IST = 5.5 * 3600; // The hub's months are India time.

class MetaError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

function token() {
  const t = (process.env.META_TOKEN || '').trim();
  if (!t) throw new MetaError('The Meta token is not saved in Vercel yet (META_TOKEN).', 503);
  return t;
}

/** One Graph API call. The token never leaves this server. */
async function graph(path, params = {}, accessToken = token()) {
  const q = new URLSearchParams({ ...params, access_token: accessToken });
  const secret = (process.env.META_APP_SECRET || '').trim();
  if (secret) q.set('appsecret_proof', crypto.createHmac('sha256', secret).update(accessToken).digest('hex'));
  const url = path.startsWith('https://') ? path : `${GRAPH}${path}?${q}`;
  const res = await fetch(url);
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) {
    const e = j.error || {};
    throw new MetaError(`Meta said: ${e.message || `error ${res.status}`}`, res.status === 400 ? 400 : 502);
  }
  return j;
}

/** Follows Meta's "next page" links, stopping early when told to. */
async function pages(path, params, accessToken, stop = () => false, max = 20) {
  const out = [];
  let j = await graph(path, params, accessToken);
  for (let i = 0; i < max; i++) {
    const batch = j.data || [];
    out.push(...batch);
    if (!j.paging?.next || stop(batch)) break;
    const res = await fetch(j.paging.next);
    j = await res.json();
    if (j.error) throw new MetaError(`Meta said: ${j.error.message}`);
  }
  return out;
}

/** The month's first and last moment in India time, as Unix seconds, and the day strings Facebook takes. */
function monthRange(month, now = Date.now()) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new MetaError('Pick a month.', 400);
  const [y, m] = month.split('-').map(Number);
  const since = Date.UTC(y, m - 1, 1) / 1000 - IST;
  const end = Date.UTC(y, m, 1) / 1000 - IST;
  const until = Math.min(end, Math.floor(now / 1000));
  if (until <= since) throw new MetaError('That month has not started yet.', 400);
  const day = (s) => new Date((s + IST) * 1000).toISOString().slice(0, 10);
  return { since, until, end, fromDay: day(since), toDay: day(until - 1), untilDay: day(until), whole: until === end };
}

const AGE = { '13-17': '13_17', '18-24': '18_24', '25-34': '25_34', '35-44': '35_44', '45-54': '45_54', '55-64': '55_64', '65+': '65' };
const pct = (n, total) => (total > 0 ? Math.round((n / total) * 1000) / 10 : 0);
let regions = null;
function countryName(code) {
  try { regions ??= new Intl.DisplayNames(['en'], { type: 'region' }); return regions.of(code) || code; } catch { return code; }
}
/** "Ahmedabad, Gujarat" reads better as Ahmedabad. */
const cityName = (s) => String(s).split(',')[0].trim();

function totalValue(j) {
  const row = (j.data || [])[0];
  if (!row) return null;
  if (row.total_value && typeof row.total_value.value === 'number') return row.total_value.value;
  if (Array.isArray(row.values)) return row.values.reduce((s, v) => s + (typeof v.value === 'number' ? v.value : 0), 0);
  return null;
}
function breakdown(j) {
  const row = (j.data || [])[0];
  const res = row?.total_value?.breakdowns?.[0]?.results || [];
  return res.map((r) => [String(r.dimension_values?.[0] ?? ''), Number(r.value) || 0]);
}

/**
 * Followers and audience are a picture of today, so they only go into the month that has just ended
 * (or this month). For older months the box stays as it is.
 */
const isRecent = (r, now = Date.now()) => r.end * 1000 > now - 10 * 864e5;

/** A Reel's cover, read here so the browser can shrink it without asking Meta's picture server itself. */
async function picture(url) {
  if (!url || !/^https:\/\//.test(url)) return '';
  try {
    const res = await fetch(url);
    if (!res.ok) return '';
    const type = (res.headers.get('content-type') || 'image/jpeg').split(';')[0];
    if (!type.startsWith('image/')) return '';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 1_500_000) return '';
    return `data:${type};base64,${buf.toString('base64')}`;
  } catch { return ''; }
}

/** The Facebook Pages the token can read, each with its linked Instagram account. */
async function accounts() {
  const list = await pages('/me/accounts', { fields: 'id,name,instagram_business_account{id,username}', limit: '100' }, token());
  return list.map((p) => ({ pageId: p.id, pageName: p.name, igId: p.instagram_business_account?.id || null, igUsername: p.instagram_business_account?.username || null }));
}

// What each Instagram metric fills. Meta may not give every one of these for every account.
const IG_METRICS = [
  ['reach', 'ig_reach'], ['views', 'ig_views'], ['total_interactions', 'ig_interactions'],
  ['likes', 'ig_likes'], ['comments', 'ig_comments'], ['shares', 'ig_shares'], ['saves', 'ig_saves'], ['reposts', 'ig_reposts'],
  ['profile_views', 'ig_profile_visits'], ['website_clicks', 'ig_link_clicks'],
];

const ADS_NOTE = 'Ads come from Ads Manager, which this button doesn\'t read yet, so they stay as they are.';
const noAds = (out) => { for (const k of ['ad_spend', 'ad_reach', 'ad_results', 'ad_cpr']) out.empty[k] = ADS_NOTE; };

async function pullInstagram(igId, month, now = Date.now()) {
  if (!/^\d+$/.test(String(igId || ''))) throw new MetaError('Choose this client\'s Instagram account first.', 400);
  const r = monthRange(month, now);
  const out = { fields: {}, text: {}, reels: [], empty: {}, notes: [] };
  let { since, until } = r;
  const ins = (metric, extra = {}) => graph(`/${igId}/insights`, { metric, period: 'day', metric_type: 'total_value', since: String(since), until: String(until), ...extra });

  // Meta keeps Instagram's daily numbers for about 3 months and may refuse a range over 30 days.
  let first;
  try { first = await ins('reach'); }
  catch (e) {
    if (!/30 days|range|since|until/i.test(e.message)) throw e;
    since = until - 30 * 86400;
    out.text.period_from = new Date((since + IST) * 1000).toISOString().slice(0, 10);
    out.text.period_to = r.toDay;
    out.notes.push('Meta gives Instagram numbers for 30 days at most, so these cover the month\'s last 30 days.');
    first = await ins('reach');
  }
  if (!out.text.period_from && !r.whole) { out.text.period_from = r.fromDay; out.text.period_to = r.toDay; }

  const results = await Promise.all(IG_METRICS.map(([m], i) => (i === 0 ? Promise.resolve(first) : ins(m)).then(totalValue, (e) => ({ error: e.message }))));
  IG_METRICS.forEach(([m, k], i) => {
    const v = results[i];
    if (typeof v === 'number') out.fields[k] = v;
    else out.empty[k] = m === 'profile_views' || m === 'website_clicks'
      ? 'Meta doesn\'t give this for Instagram any more, so it stays as it is.'
      : 'Meta gave no number for this.';
  });
  try {
    const f = breakdown(await ins('follows_and_unfollows', { breakdown: 'follow_type' }));
    const got = f.find(([d]) => d === 'FOLLOWER');
    if (got) out.fields.ig_follows = got[1]; else out.empty.ig_follows = 'Meta gave no number for this.';
  } catch { out.empty.ig_follows = 'Meta only gives this for accounts with 100 or more followers.'; }

  // Followers and audience: today's picture.
  if (isRecent(r, now)) {
    const acc = await graph(`/${igId}`, { fields: 'followers_count,username' }).catch(() => ({}));
    if (typeof acc.followers_count === 'number') out.fields.ig_followers_total = acc.followers_count;
    const demo = (b) => graph(`/${igId}/insights`, { metric: 'follower_demographics', period: 'lifetime', metric_type: 'total_value', timeframe: 'this_month', breakdown: b }).then(breakdown, () => []);
    const [gender, age, city, country] = await Promise.all(['gender', 'age', 'city', 'country'].map(demo));
    const gTotal = gender.reduce((s, [, v]) => s + v, 0);
    const known = gender.filter(([d]) => d === 'F' || d === 'M').reduce((s, [, v]) => s + v, 0);
    if (known) {
      out.fields.ig_aud_women = pct(gender.find(([d]) => d === 'F')?.[1] || 0, known);
      out.fields.ig_aud_men = pct(gender.find(([d]) => d === 'M')?.[1] || 0, known);
    } else { out.empty.ig_aud_women = out.empty.ig_aud_men = 'Meta only gives audience details for accounts with 100 or more followers.'; }
    const aTotal = age.reduce((s, [, v]) => s + v, 0);
    for (const [d, v] of age) if (AGE[d] && aTotal) out.fields[`ig_age_${AGE[d]}`] = pct(v, aTotal);
    const base = gTotal || out.fields.ig_followers_total || 0;
    const top = (rows, name) => JSON.stringify(rows.sort((a, b) => b[1] - a[1]).slice(0, 5).map(([d, v]) => [name(d), pct(v, base)]).filter(([n, v]) => n && v > 0));
    if (city.length && base) out.text.ig_top_cities = top(city, cityName);
    if (country.length && base) out.text.ig_top_countries = top(country, countryName);
  } else {
    out.notes.push('Followers and audience are today\'s numbers, so they only fill the month that has just ended. Older months keep what they have.');
  }

  // Posts in the month, by format, and the top Reels by views.
  const media = await pages(`/${igId}/media`, { fields: 'id,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url', limit: '50' }, token(),
    (batch) => batch.some((m) => Date.parse(m.timestamp) / 1000 < r.since));
  const inMonth = media.filter((m) => { const t = Date.parse(m.timestamp) / 1000; return t >= r.since && t < r.until; });
  const count = (fn) => inMonth.filter(fn).length;
  out.fields.posts_ig = inMonth.length;
  out.fields.fmt_reels_ig = count((m) => m.media_product_type === 'REELS');
  out.fields.fmt_carousels_ig = count((m) => m.media_type === 'CAROUSEL_ALBUM');
  out.fields.fmt_statics_ig = count((m) => m.media_product_type !== 'REELS' && m.media_type === 'IMAGE');
  out.fields.fmt_videos_ig = count((m) => m.media_product_type !== 'REELS' && m.media_type === 'VIDEO');
  out.empty.fmt_stories_ig = 'Meta only shows Stories for 24 hours, so the month\'s Stories have to be typed.';
  const reels = inMonth.filter((m) => m.media_product_type === 'REELS').slice(0, 60);
  const viewed = await Promise.all(reels.map((m) => graph(`/${m.id}/insights`, { metric: 'views' }).then((j) => ({ m, views: totalValue(j) || 0 }), () => ({ m, views: 0 }))));
  const best = viewed.filter((x) => x.views > 0).sort((a, b) => b.views - a.views).slice(0, 6);
  out.reels = await Promise.all(best.map(async ({ m, views }) => ({ pic: await picture(m.thumbnail_url || m.media_url), views, link: m.permalink || '' })));
  noAds(out);
  return out;
}

async function pullFacebook(pageId, month, now = Date.now()) {
  if (!/^\d+$/.test(String(pageId || ''))) throw new MetaError('Choose this client\'s Facebook Page first.', 400);
  const r = monthRange(month, now);
  const out = { fields: {}, text: {}, reels: [], empty: {}, notes: [] };
  if (!r.whole) { out.text.period_from = r.fromDay; out.text.period_to = r.toDay; }
  const page = await graph(`/${pageId}`, { fields: 'access_token,followers_count,name' });
  const pt = page.access_token;
  if (!pt) throw new MetaError('Meta did not give access to this Page. Check that it is assigned to the system user.', 403);

  // Page numbers per day, added up over the month.
  const DAY = [['page_media_view', 'fb_views'], ['page_post_engagements', 'fb_interactions'], ['page_views_total', 'fb_profile_visits'], ['page_daily_follows_unique', 'fb_follows']];
  await Promise.all(DAY.map(async ([m, k]) => {
    try {
      const v = totalValue(await graph(`/${pageId}/insights`, { metric: m, period: 'day', since: r.fromDay, until: r.untilDay }, pt));
      if (typeof v === 'number') out.fields[k] = v; else out.empty[k] = 'Meta gave no number for this.';
    } catch { out.empty[k] = 'Meta gave no number for this.'; }
  }));
  out.empty.fb_reach = 'Meta gives Facebook viewers per day or per 28 days only, so the month\'s Viewers card has to be typed.';
  out.empty.fb_link_clicks = 'Meta doesn\'t give a Page\'s link clicks for a month, so it stays as it is.';
  if (isRecent(r, now) && typeof page.followers_count === 'number') out.fields.fb_followers_total = page.followers_count;

  // Posts in the month: counts, formats, and their reactions, comments and shares.
  const posts = await pages(`/${pageId}/published_posts`, {
    fields: 'id,created_time,attachments{media_type},reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares',
    since: String(r.since), until: String(r.until), limit: '50',
  }, pt);
  const kind = (p) => p.attachments?.data?.[0]?.media_type || '';
  let videos = posts.filter((p) => kind(p) === 'video').length;
  out.fields.posts_fb = posts.length;
  out.fields.fmt_carousels_fb = posts.filter((p) => kind(p) === 'album').length;
  out.fields.fmt_statics_fb = posts.filter((p) => kind(p) === 'photo').length;
  out.fields.fb_reactions = posts.reduce((s, p) => s + (p.reactions?.summary?.total_count || 0), 0);
  out.fields.fb_comments = posts.reduce((s, p) => s + (p.comments?.summary?.total_count || 0), 0);
  out.fields.fb_shares = posts.reduce((s, p) => s + (p.shares?.count || 0), 0);
  out.empty.fmt_stories_fb = 'Meta only shows Stories for 24 hours, so the month\'s Stories have to be typed.';

  // Reels: counted apart from other videos, and the top ones by plays.
  try {
    const all = await pages(`/${pageId}/video_reels`, { fields: 'id,created_time,permalink_url,picture', limit: '50' }, pt,
      (batch) => batch.some((v) => Date.parse(v.created_time) / 1000 < r.since));
    const reels = all.filter((v) => { const t = Date.parse(v.created_time) / 1000; return t >= r.since && t < r.until; });
    out.fields.fmt_reels_fb = reels.length;
    videos = Math.max(0, videos - reels.length);
    const played = await Promise.all(reels.slice(0, 60).map((v) => graph(`/${v.id}/video_insights`, { metric: 'blue_reels_play_count' }, pt)
      .then((j) => ({ v, views: Number(j.data?.[0]?.values?.[0]?.value) || 0 }), () => ({ v, views: 0 }))));
    const best = played.filter((x) => x.views > 0).sort((a, b) => b.views - a.views).slice(0, 6);
    out.reels = await Promise.all(best.map(async ({ v, views }) => ({
      pic: await picture(v.picture), views,
      link: v.permalink_url ? (v.permalink_url.startsWith('http') ? v.permalink_url : `https://www.facebook.com${v.permalink_url}`) : '',
    })));
  } catch { out.empty.fmt_reels_fb = 'Meta gave no Reels list for this Page.'; }
  out.fields.fmt_videos_fb = videos;
  noAds(out);
  return out;
}

module.exports = { graph, accounts, pullInstagram, pullFacebook, monthRange, MetaError, totalValue, breakdown };
