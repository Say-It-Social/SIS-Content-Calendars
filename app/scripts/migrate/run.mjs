// Reads every old calendar page and writes src/data/migratedCalendars.json.
// Run from app/: node scripts/migrate/run.mjs   (add --report to print a summary per page)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPage, blocksOf, textOf, clean, platformsOf, formatOf, dateOf, hashtagsOf } from './extract.mjs';
import { PAGES } from './pages.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const out = path.resolve(here, '../../src/data/migratedCalendars.json');

const CARD_SEL = '.post-card, .story-card, article.card, .card, .post';
const TITLE_SEL = '.post-title, .pc-title, .card-title, .card-headline, .topic, .sc-title, .story-title, .title, h3';
const DATE_SEL = '.post-date, .pc-date, .post-day, .card-date, .datechip, .date-badge, .sc-num, .pc-day, .day-ghost';
const DAY_SEL = '.day-label, .day-tag, .card-day, .story-label';
const CHIP_SEL = '.chip, .fmt, .ftag, .ptag, .fmt-badge, .format-chip, .format-tag, .type-pill, .fmt-strip, .card-fmt-badge, .card-pname, .platform-badge, .chan, .fmt-name, .post-tags, .format-tags, .ftags, .fmts, .ptags, .card-chips, .pc-meta, .card-meta-left, .story-type-tag, .use-tag';
const KEEP_CHIP_AS_FACT = '.pill, .pillar, .pillar-tag, .wk-pill, .phase-tag, .spoc-tag, .ctype, .brand-tag-card, .tag, .launch-star, .card-theme-lbl';
const REMOVE_SEL = '.copy-btn, .card-status, .status-badge, .status-btn, .s-badge, .spill, .status-wrap, .card-status-row, .asset-row, .assets-row, .asset-links, .sc-assets, .asset-btn, .asset-pill, .asset-link, .expand-icon, .card-strip, .card-accent, .divider, .post-num, .post-index, .story-num, .sc-footer > .status-badge, .story-card-footer, .card-right, .expand-btn.arr, script, style, svg, select';
const GROUP_SEL = '.week-header, .week-head, .wk-head, .week-title, .phase-head, .phase-header, .week-label, .wk-label';

/** The status words every old page used, mapped onto the five statuses in the design brief. */
export function mapLegacyStatus(raw, codes) {
  if (!raw) return null;
  const s = String(raw).trim().toLowerCase().replace(/^status-/, '').replace(/-sis$/, '');
  if (codes && codes[s]) return codes[s];
  if (/^s0$|not.?started|planned/.test(s)) return 'planning';
  if (/^s1$|in.?progress|designing/.test(s)) return 'in-design';
  if (/^s2$|ready|assets ready|scheduled/.test(s)) return 'approved';
  if (/^s3$|posted/.test(s)) return 'posted';
  return null;
}

function legacyRefOf(card, page) {
  if (!page.legacy) return null;
  if (card.dataset.fbkey) return `statuses/${card.dataset.fbkey}`;
  const own = card.dataset.id;
  const inner = card.querySelector('[data-id]')?.dataset.id;
  const id = own || inner || (/^card\d+$/.test(card.id) ? card.id : null);
  if (!id) return null;
  // Most pages save every card in "posts". Two pages save anything whose id doesn't start with "post" in "stories".
  return (page.splitStories && !id.startsWith('post') ? 'stories/' : 'posts/') + id;
}

function groupOf(card) {
  const pill = card.querySelector('.wk-pill');
  if (pill) return { label: clean(pill.textContent), note: null };
  for (let el = card; el && el.parentElement; el = el.parentElement) {
    // Look for a heading among the earlier siblings of this branch.
    for (let sib = el.previousElementSibling; sib; sib = sib.previousElementSibling) {
      const head = sib.matches(GROUP_SEL) ? sib : sib.querySelector(GROUP_SEL);
      if (head && !head.closest(CARD_SEL)) return groupLabel(head);
      if (sib.matches(CARD_SEL)) continue;
    }
  }
  return null;
}

// Text of every piece inside, spaced, so <span>1</span><span>Tue · Sep</span> reads "1 Tue · Sep".
const spaced = (el) => { const parts = []; const w = (n) => { if (n.nodeType === 3) parts.push(n.textContent); else if (n.nodeType === 1 && n.tagName !== 'SCRIPT' && n.tagName !== 'STYLE') n.childNodes.forEach(w); if (n.nodeType === 1) parts.push(' '); }; w(el); return clean(parts.join(' ').replace(/\s+/g, ' ')); };
const firstText = (card, sel) => { const el = card.querySelector(sel); return el ? spaced(el) : ''; };
/** A week heading becomes a short label ("Week 1 · Aug 1–7") and a note (the week's goal). */
function groupLabel(head) {
  const lines = [];
  const w = (n) => { if (n.nodeType === 3) { const t = clean(n.textContent); if (t) lines.push(t); } else if (n.nodeType === 1 && !/^(SCRIPT|STYLE|svg)$/i.test(n.tagName)) n.childNodes.forEach(w); };
  w(head);
  if (lines.length > 1 && /^\d+$/.test(lines[0])) {
    const n = +lines.shift();
    if (!/^(week|phase|wk)\b/i.test(lines[0])) lines[0] = `Week ${n} · ${lines[0]}`;
  }
  let label = lines.shift() || '';
  if (lines[0] && lines[0].length <= 40 && !/[.!?]$/.test(lines[0])) label += ' · ' + lines.shift();
  return { label, note: lines.join(' ') || null };
}

async function extract(page) {
  const dom = await loadPage(path.join(repo, page.file));
  const d = dom.window.document;
  const [year, month] = (page.month || '').split('-').map(Number);
  // Outermost card elements only.
  const cards = [...d.querySelectorAll(page.cardSel || CARD_SEL)].filter((c) => !c.parentElement.closest(page.cardSel || CARD_SEL));
  const groupNotes = {};
  const posts = cards.map((card, i) => {
    const legacyRef = legacyRefOf(card, page);
    const isStory = card.classList.contains('story-card');
    const titleEl = card.querySelector(TITLE_SEL);
    const title = titleEl ? clean(textOf(titleEl)) : '';
    const dateText = firstText(card, DATE_SEL);
    const day = firstText(card, DAY_SEL);
    const chipText = [...card.querySelectorAll(CHIP_SEL)].map(textOf).join(' ');
    const facts = [...card.querySelectorAll(KEEP_CHIP_AS_FACT)].map((e) => clean(textOf(e))).filter(Boolean);
    const g = groupOf(card) || (card.dataset.phase ? { label: card.dataset.phase.replace(/^p/, 'Phase '), note: null } : null);
    const group = g ? g.label : null;
    if (g && g.note) groupNotes[g.label] = g.note;
    // Work on a copy so the page's own markup stays as it is.
    const body = card.cloneNode(true);
    body.querySelectorAll(REMOVE_SEL).forEach((e) => e.remove());
    for (const sel of [TITLE_SEL, DATE_SEL, DAY_SEL, CHIP_SEL, KEEP_CHIP_AS_FACT]) body.querySelectorAll(sel).forEach((e) => { if (!e.querySelector('.caption, .card-caption, .caption-box, .pc-caption')) e.remove(); });
    // Headings inside a card are its title on some pages; drop only the first.
    const blocks = blocksOf(body).filter((b) => !(b.text && b.text === title));
    const all = clean(textOf(card));
    // Check: every word left on the card after removing controls should appear in what we kept.
    const checkCopy = card.cloneNode(true);
    checkCopy.querySelectorAll(REMOVE_SEL).forEach((e) => e.remove());
    // A block that is only hashtags becomes the post's hashtags.
    const tagOnly = (b) => b.text && /^(#[\p{L}\p{N}_]+[\s,]*)+$/u.test(b.text);
    const extraTags = blocks.filter(tagOnly).flatMap((b) => hashtagsOf(b.text));
    for (let k = blocks.length - 1; k >= 0; k--) if (tagOnly(blocks[k])) blocks.splice(k, 1);
    const kept = [title, dateText, day, chipText, ...facts, ...extraTags, ...blocks.flatMap((b) => [b.heading, b.label, b.text, ...(b.items || [])])].join(' ');
    const words = (t) => new Set((t.toLowerCase().match(/[\p{L}\p{N}#@]+/gu) || []));
    const want = words(spaced(checkCopy)); const have = words(kept);
    const missing = [...want].filter((w) => !have.has(w));
    const coverage = want.size ? 1 - missing.length / want.size : 1;
    const captionBlock = blocks.find((b) => b.label && /caption/i.test(b.label)) || blocks.find((b) => b.text && /caption/i.test(b.src || ''));
    blocks.forEach((b) => delete b.src);
    const date = year ? dateOf(dateText, year, month) : null;
    return {
      id: `${page.id}-${isStory ? 's' : 'p'}${String(i + 1).padStart(2, '0')}`,
      order: i + 1,
      kind: isStory ? 'story' : 'post',
      date,
      when: date ? null : clean([dateText, day].filter(Boolean).join(' · ')) || null,
      group,
      title: title || (blocks[0]?.text || '').slice(0, 120),
      format: isStory ? 'story' : formatOf(chipText + ' ' + (card.dataset.type || card.dataset.fmt || '')),
      platforms: (() => { const p = platformsOf(chipText + ' ' + (card.dataset.plat || card.dataset.p || '')); return p.length ? p : (page.platforms || (isStory ? ['instagram'] : [])); })(),
      facts,
      caption: captionBlock ? captionBlock.text : null,
      hashtags: [...new Set([...hashtagsOf(captionBlock ? captionBlock.text : ''), ...extraTags])],
      blocks: blocks.filter((b) => b !== captionBlock),
      legacyRef,
      _coverage: coverage, _missing: missing.slice(0, 12),
    };
  });
  dom.window.close();
  return { posts, groupNotes };
}

const report = process.argv.includes('--report');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const result = [];
for (const page of PAGES) {
  if (only && !page.file.includes(only)) continue;
  const { posts, groupNotes } = await extract(page);
  const dated = posts.filter((p) => p.date).map((p) => p.date).sort();
  result.push({
    id: page.id, client: page.client, person: page.person || null, title: page.title, type: page.type,
    start: dated[0] || null, end: dated.at(-1) || null,
    legacyUrl: '/' + page.file, legacy: !!page.legacy, statusCodes: page.codes || null, groupNotes, posts,
  });
  const worst = posts.reduce((a, p) => (p._coverage < a._coverage ? p : a), posts[0]);
  console.log(`${page.file}: ${posts.length} posts, lowest word match ${(worst._coverage * 100).toFixed(1)}% (${worst.id})${worst._coverage < 1 ? ' missing: ' + worst._missing.join(' ') : ''}`);
  posts.forEach((p) => { delete p._coverage; delete p._missing; });
  if (report) {
    console.log(`\n== ${page.file}: ${posts.length} (${posts.filter((p) => p.kind === 'story').length} stories), dated ${dated.length}, legacy ids ${posts.filter((p) => p.legacyRef).length}`);
    for (const p of posts.slice(0, +(process.env.N || 2))) console.log(JSON.stringify(p, null, 1).slice(0, +(process.env.L || 900)));
  }
}
if (!only) {
  fs.writeFileSync(out, JSON.stringify(result, null, 1) + '\n');
  console.log(`Wrote ${result.length} calendars, ${result.reduce((n, c) => n + c.posts.length, 0)} posts to ${path.relative(process.cwd(), out)}`);
}
