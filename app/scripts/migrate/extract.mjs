// Pulls the posts out of an old calendar page into plain data.
// Each page has its own small config in pages.mjs; this file holds the shared parts.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'node:fs';

export async function loadPage(file) {
  const html = fs.readFileSync(file, 'utf8');
  // Classic scripts run so pages that draw their cards with JavaScript still produce them.
  // Module scripts (the Firebase parts) are not run by jsdom, and the page has no network.
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true,
    virtualConsole: new VirtualConsole(), url: 'https://calendar.invalid/' + file,
  });
  await new Promise((r) => setTimeout(r, 200));
  return dom;
}

const BLOCK = new Set(['DIV', 'P', 'UL', 'OL', 'TABLE', 'SECTION', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'LI', 'TR', 'ARTICLE', 'HEADER', 'FOOTER', 'DETAILS', 'SUMMARY', 'TBODY', 'THEAD', 'PRE']);
const LABELISH = /(^|[-_ ])(label|lbl|title|head|heading|k|key|tag-label|sec-label|section-title)($|[-_ ])/i;

export const clean = (s) => (s || '').replace(/ /g, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/** Text of an element, keeping <br> and block breaks as new lines. */
export function textOf(el) {
  if (!el) return '';
  const parts = [];
  const walk = (n) => {
    if (n.nodeType === 3) { parts.push(n.textContent.replace(/\s+/g, ' ')); return; }
    if (n.nodeType !== 1) return;
    const tag = n.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'svg' || tag === 'SVG') return;
    if (tag === 'BR') { parts.push('\n'); return; }
    const block = BLOCK.has(tag);
    if (block) parts.push('\n');
    n.childNodes.forEach(walk);
    // Separate neighbouring inline pieces too: <span>1</span>Cover, <span>#A</span><span>#B</span>.
    parts.push(block ? '\n' : ' ');
  };
  walk(el);
  return clean(parts.join(''));
}

const isLabelEl = (el) => el && el.nodeType === 1 && LABELISH.test(el.className || '') && textOf(el).length > 0 && textOf(el).length <= 48;
const stripDeco = (s) => clean(s.replace(/^[\s▶▼►+•·\-–—]+/, '').replace(/[▶▼►]+/g, ''));

/**
 * Turns the rest of a card into ordered blocks: {label, text} or {label, items}.
 * Nothing is dropped except controls (status buttons, asset buttons) the config removes first.
 */
export function blocksOf(root) {
  const out = [];
  let pending = null; // a label waiting for its text
  const push = (b) => {
    if (pending && b.label) out.push({ heading: pending });
    if (pending && !b.label) b.label = pending;
    if (b.src === '') delete b.src;
    pending = null;
    if ((b.text && b.text.length) || (b.items && b.items.length)) out.push(b);
  };
  const walk = (el) => {
    const tag = el.tagName;
    if (tag === 'UL' || tag === 'OL') {
      push({ items: [...el.children].map(textOf).filter(Boolean) });
      return;
    }
    if (tag === 'TABLE') {
      const rows = [...el.querySelectorAll('tr')].map((tr) => [...tr.children].map(textOf).filter(Boolean));
      push({ items: rows.filter((r) => r.length).map((r) => (r.length === 2 ? `${r[0]}: ${r[1]}` : r.join(' · '))) });
      return;
    }
    if (tag === 'BUTTON' || tag === 'SUMMARY') { const t = stripDeco(textOf(el)); if (t) { if (pending) out.push({ heading: pending }); pending = t; } return; }
    const kids = [...el.children];
    const hasBlockKid = kids.some((k) => BLOCK.has(k.tagName) || k.tagName === 'BUTTON');
    if (!hasBlockKid) {
      // A leaf. It may start with its own label element: <span class="caption-label">Caption</span>text
      let label = null;
      let text = textOf(el);
      const first = kids[0];
      if (first && isLabelEl(first) && el.firstElementChild === first && textOf(first).length < text.length) {
        label = stripDeco(textOf(first));
        text = clean(text.slice(textOf(first).length));
        if (kids.length === 2 && kids[1]) text = textOf(kids[1]) || text;
      } else if (first && kids.length === 2 && isLabelEl(first)) {
        label = stripDeco(textOf(first));
        text = textOf(kids[1]);
      }
      if (!label && isLabelEl(el)) { if (pending) out.push({ heading: pending }); pending = stripDeco(text); return; }
      push({ label: label || undefined, text, src: el.className || '' });
      return;
    }
    // A pair of label + value divs, like meta-k / meta-v.
    if (kids.length === 2 && isLabelEl(kids[0]) && !kids[1].children.length) {
      push({ label: stripDeco(textOf(kids[0])), text: textOf(kids[1]) });
      return;
    }
    // Text nodes mixed in with block children are kept as their own block.
    for (const n of [...el.childNodes]) {
      if (n.nodeType === 3) { const t = clean(n.textContent); if (t) push({ text: t }); }
      else if (n.nodeType === 1) walk(n);
    }
  };
  [...root.children].forEach(walk);
  if (pending) out.push({ text: pending });
  // Merge runs of label-less one-line facts into neighbours? Keep as is: order matters more.
  return out;
}

const PLATFORMS = [
  ['instagram', /\b(instagram|ig)\b/i], ['facebook', /\b(facebook|fb)\b/i],
  ['linkedin', /\b(linkedin|li)\b/i], ['youtube', /\b(youtube|yt)\b/i], ['x', /\b(twitter)\b/i],
];
export function platformsOf(text) {
  return PLATFORMS.filter(([, re]) => re.test(text)).map(([p]) => p);
}
const FORMATS = [
  ['reel', /\breels?\b/i], ['carousel', /\bcarousels?\b/i], ['story', /\bstor(y|ies)\b/i],
  ['video', /\bvideo\b/i], ['article', /\barticle\b/i], ['static', /\b(static|single image|image post|graphic)\b/i],
  ['post', /\b(text post|post)\b/i],
];
export function formatOf(text) {
  for (const [f, re] of FORMATS) if (re.test(text)) return f;
  return 'post';
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
/** Finds a date like "Jul 2", "2 Jul", "July 2nd" or "Sep" + day number, in the given year. */
export function dateOf(text, year, defaultMonth) {
  const t = text.replace(/\s+/g, ' ');
  let m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.? (\d{1,2})(st|nd|rd|th)?\b/i);
  let month, day;
  if (m) { month = MONTHS[m[1].toLowerCase()]; day = +m[2]; }
  else {
    m = t.match(/\b(\d{1,2})(st|nd|rd|th)? (jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\b/i);
    if (m) { day = +m[1]; month = MONTHS[m[3].toLowerCase()]; }
  }
  if (!month && defaultMonth) {
    const d = t.match(/^\s*(\d{1,2})\b/) || t.match(/\b(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.? ·? ?(\d{1,2})\b/i);
    if (d) { month = defaultMonth; day = +d[1]; }
  }
  if (!month || !day || day > 31) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export const hashtagsOf = (text) => [...new Set((text.match(/#[\p{L}\p{N}_]+/gu) || []))];
