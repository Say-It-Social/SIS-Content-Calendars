import { addDoc, arrayRemove, arrayUnion, collection, deleteDoc, doc, onSnapshot, serverTimestamp, updateDoc, writeBatch, type Timestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { parseCsv, readSheets } from './sheets';
import { PRIORITIES, type Priority } from './tasks';

// Leads keep the fields that team.html reads and writes, so both pages work on the same list until switch-over.

export type LeadStatus = 'prospect' | 'contacted' | 'followup' | 'proposal' | 'won' | 'lost';
export const LEAD_STATUSES: { value: LeadStatus; label: string; color: string }[] = [
  { value: 'prospect', label: 'Prospect', color: '#E6E6E6' },
  { value: 'contacted', label: 'Contacted', color: '#BFE9E7' },
  { value: 'followup', label: 'Follow-up', color: '#FFC107' },
  { value: 'proposal', label: 'Proposal sent', color: '#FFD6CC' },
  { value: 'won', label: 'Won', color: '#00B8B5' },
  { value: 'lost', label: 'Lost', color: '#8A93A6' },
];
export const leadStatusLabel = (s: string) => LEAD_STATUSES.find((x) => x.value === s)?.label ?? 'Prospect';
export const nextLeadStatus = (s: string): LeadStatus => {
  const i = LEAD_STATUSES.findIndex((x) => x.value === s);
  return LEAD_STATUSES[(i + 1) % LEAD_STATUSES.length]!.value;
};
export const MODES = ['Email', 'Instagram DM', 'WhatsApp', 'LinkedIn', 'Call', 'In Person'];

export interface LeadFields {
  brand: string;
  sector: string;
  ig_reach: string;
  web_reach: string;
  social: string;
  website: string;
  mail: string;
  contact: string;
  poc: string;
  status: LeadStatus;
  mode: string;
  last_followup: string;
  remarks: string;
  comments: string;
  area: string;
  priority: string;
  research: string;
  next_followup: string;
  source: string;
  wa_message: string;
  email_subject: string;
  email_message: string;
  /** Longer research notes kept under their own column names from the imported sheet (pitch, caveat, opening angle…). */
  notes: LeadNote[];
}
export interface LeadNote { label: string; text: string }
/** One press of the WhatsApp or Email button. It records that the chat or mail was opened, not that it was sent. */
export interface ReachEntry { how: 'WhatsApp' | 'Email'; by: string; date: string; at: string }
export interface Lead extends Partial<LeadFields> { id: string; brand: string; status: LeadStatus; sr?: number; assignee?: string; createdAt?: Timestamp | null; reach_log?: ReachEntry[] }

type TextKey = Exclude<keyof LeadFields, 'notes' | 'status'>;
export const LEAD_FIELDS: { key: TextKey; label: string; long?: boolean; type?: string }[] = [
  { key: 'brand', label: 'Business name' },
  { key: 'sector', label: 'Sector' },
  { key: 'area', label: 'Area' },
  { key: 'poc', label: 'Contact person' },
  { key: 'contact', label: 'Phone' },
  { key: 'mail', label: 'Email', type: 'email' },
  { key: 'website', label: 'Website' },
  { key: 'social', label: 'Social media' },
  { key: 'priority', label: 'Priority' },
  { key: 'research', label: 'Research status' },
  { key: 'last_followup', label: 'Last follow-up', type: 'date' },
  { key: 'next_followup', label: 'Next follow-up', type: 'date' },
  { key: 'ig_reach', label: 'Instagram reach' },
  { key: 'web_reach', label: 'Website reach' },
  { key: 'source', label: 'Source' },
  { key: 'wa_message', label: 'WhatsApp message', long: true },
  { key: 'email_subject', label: 'Email subject' },
  { key: 'email_message', label: 'Email message', long: true },
  { key: 'remarks', label: 'Remarks', long: true },
  { key: 'comments', label: 'Comments', long: true },
];

export const blankLead = (): LeadFields => ({ brand: '', sector: '', ig_reach: '', web_reach: '', social: '', website: '', mail: '', contact: '', poc: '', status: 'prospect', mode: '', last_followup: '', remarks: '', comments: '', area: '', priority: '', research: '', next_followup: '', source: '', wa_message: '', email_subject: '', email_message: '', notes: [] });

const leadsCol = collection(db, 'leads');

export function watchLeads(onChange: (l: Lead[]) => void, onError: (e: Error) => void) {
  return onSnapshot(leadsCol, (snap) => {
    const leads = snap.docs.map((d) => ({ ...(d.data() as Omit<Lead, 'id'>), id: d.id }));
    leads.sort((a, b) => (a.sr || 999) - (b.sr || 999));
    onChange(leads);
  }, onError);
}

const trimAll = (f: LeadFields) => ({
  ...(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as unknown as LeadFields),
  notes: (f.notes ?? []).map((n) => ({ label: n.label.trim(), text: n.text.trim() })).filter((n) => n.text),
});

export async function addLead(fields: LeadFields, count: number) {
  if (!fields.brand.trim()) throw new Error('Enter the brand.');
  await addDoc(leadsCol, { ...trimAll(fields), sr: count + 1, createdAt: serverTimestamp() });
}
export async function updateLead(id: string, patch: Partial<LeadFields> & { assignee?: string }) {
  if (patch.brand !== undefined && !patch.brand.trim()) throw new Error('Enter the brand.');
  await updateDoc(doc(leadsCol, id), patch.notes ? { ...patch, notes: patch.notes.map((n) => ({ label: n.label.trim(), text: n.text.trim() })).filter((n) => n.text) } : patch);
}
export const deleteLead = (id: string) => deleteDoc(doc(leadsCol, id));

// ── One priority scale for every lead: the hub's Urgent, High, Medium and Low, as on Tasks ──

export const LEAD_PRIORITIES = PRIORITIES;
export const leadPriorityLabel = (p?: string) => LEAD_PRIORITIES.find((x) => x.value === p)?.label ?? '';
/**
 * Turns a sheet's priority into the hub's scale: A, High and Medium–High are High; B, Medium and Low–Medium are
 * Medium; C and Low are Low; Urgent only when the sheet says so. Wording beyond the level, such as "verify first"
 * or "Medium–High", comes back as a note so it isn't lost. Anything else is left blank and kept as a note.
 */
export function toLeadPriority(raw?: string): { value: Priority | ''; note?: string } {
  const t = (raw ?? '').trim();
  if (!t) return { value: '' };
  if (LEAD_PRIORITIES.some((x) => x.value === t)) return { value: t as Priority };
  const n = t.toLowerCase().replace(/[–—-]/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const words = n.split(' ');
  let value: Priority | '' = '';
  if (words.includes('urgent')) value = 'urgent';
  else if (n === 'a' || n === 'p1' || n === '1') value = 'high';
  else if (n === 'b' || n === 'p2' || n === '2') value = 'medium';
  else if (n === 'c' || n === 'p3' || n === '3') value = 'low';
  else if (words.includes('high')) value = 'high';
  else if (words.includes('medium') || words.includes('med')) value = 'medium';
  else if (words.includes('low')) value = 'low';
  const plain = value && (n === value || /^[abc123]$|^p[123]$/.test(n));
  return { value, note: plain ? undefined : t };
}

// ── A short, fixed list of sectors. The detailed wording from a sheet ("Dental / Implants") is kept as a note. ──

export const LEAD_SECTORS = ['Healthcare', 'Real Estate Developers', 'Other'] as const;
export type LeadSector = (typeof LEAD_SECTORS)[number];
const HEALTH = /hospital|clinic|health|medic|care|dental|ortho|physio|rehab|derma|skin|hair|eye|gastro|liver|hepat|nephro|urolog|dialysis|vascular|cardi|ivf|maternity|nicu|paediatric|pediatric|diabetes|diagnostic|endoscop|surgery|icu|multispeciality|multispecialty|speciality|specialty|pharma|\blab\b|ayur|wellness|nutrition|doctor/;
const REALTY = /real ?estate|realty|property|properties|developer|builder|construction|infrastructure|housing|plot|township|buildcon/;
/** Turns a sheet's sector into one of the short list. Wording beyond the list's own names comes back as a note. */
export function toLeadSector(raw?: string): { value: LeadSector | ''; note?: string } {
  const t = (raw ?? '').trim();
  if (!t) return { value: '' };
  const exact = LEAD_SECTORS.find((x) => x.toLowerCase() === t.toLowerCase());
  if (exact) return { value: exact };
  const n = t.toLowerCase();
  const value: LeadSector = REALTY.test(n) ? 'Real Estate Developers' : HEALTH.test(n) ? 'Healthcare' : 'Other';
  return { value, note: t };
}

// ── Import from a CSV or Excel sheet ──
// Column names are matched loosely (case, spaces and punctuation don't matter), so the old leads sheet and the
// newer prospect trackers both work. A column that isn't a field is kept as a research note under its own name,
// so nothing in the sheet is dropped.

const norm = (h: string) => h.toLowerCase().replace(/[–—]/g, '-').replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
type Target = TextKey | 'status' | 'sr';
const COLS: [Target, string[]][] = [
  ['sr', ['sr no', 'sr', 's no', 'no', 'sl no', 'serial no']],
  ['brand', ['brand name', 'brand', 'business name', 'business', 'hospital centre', 'hospital', 'clinic', 'clinic name', 'centre', 'center', 'company', 'company name', 'name']],
  ['sector', ['sector', 'specialty', 'speciality', 'specialities', 'specialties', 'category', 'industry']],
  ['area', ['area', 'location', 'locality', 'city']],
  ['poc', ['poc', 'doctor contact person', 'decision maker contact', 'decision maker', 'contact person', 'doctor', 'owner name']],
  ['contact', ['contact no', 'public phone', 'phone', 'phone no', 'mobile', 'mobile no', 'contact number', 'whatsapp', 'contact']],
  ['mail', ['mail id', 'public email', 'email', 'email id', 'mail']],
  ['website', ['website', 'web', 'site']],
  ['social', ['social media', 'social', 'instagram']],
  ['ig_reach', ['ig reach', 'ig', 'instagram reach']],
  ['web_reach', ['website reach', 'web reach']],
  ['priority', ['priority']],
  ['research', ['research status', 'next research action']],
  ['status', ['outreach status', 'status', 'stage', 'pipeline stage']],
  ['mode', ['mode', 'how', 'channel']],
  ['last_followup', ['last follow up date', 'last follow up da', 'last follow up', 'last followup', 'last contacted']],
  ['next_followup', ['next follow up', 'next follow up date', 'next followup']],
  ['source', ['source url', 'source']],
  ['wa_message', ['whatsapp message', 'curated whatsapp message', 'curated message', 'whatsapp curated message', 'whatsapp pitch', 'whatsapp text', 'wa message', 'whatsapp curated pitch', 'curated whatsapp pitch']],
  ['email_subject', ['email subject', 'mail subject', 'subject']],
  ['email_message', ['email message', 'email body', 'email pitch', 'mail message', 'mail body', 'email text']],
  ['remarks', ['remarks', 'remark']],
  ['comments', ['comments', 'comment', 'internal notes']],
];
const COL_MAP = new Map<string, Target>(COLS.flatMap(([t, names]) => names.map((n) => [n, t] as [string, Target])));

const STATUS_NORM: Record<string, LeadStatus> = {
  prospect: 'prospect', '': 'prospect', new: 'prospect', 'not contacted': 'prospect', 'to contact': 'prospect', 'not started': 'prospect',
  contacted: 'contacted', contact: 'contacted', 'reached out': 'contacted', 'message sent': 'contacted', replied: 'contacted',
  'follow up': 'followup', followup: 'followup', follow: 'followup', 'follow up due': 'followup', 'meeting booked': 'followup', 'meeting scheduled': 'followup',
  'proposal sent': 'proposal', proposal: 'proposal', won: 'won', 'closed won': 'won', client: 'won', lost: 'lost', 'closed lost': 'lost', no: 'lost', 'not interested': 'lost',
};

export type CsvLead = Partial<LeadFields> & { brand: string; status: LeadStatus; sr?: number };
/** A row that looks out of line with its headers (cells moved one column over, a phone where a name should be…). */
export interface OddRow { row: number; brand: string; why: string[]; lead: CsvLead }
export interface ParsedLeads { rows: CsvLead[]; odd: OddRow[]; fields: string[]; asNotes: string[]; unknownStatus: string[]; sheets: string[]; merged: { sheet: string; count: number }[] }

const looksUrl = (v: string) => /^(https?:\/\/|www\.)\S+$/i.test(v) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(v);
const looksPhone = (v: string) => (v.match(/\d/g) ?? []).length >= 7 && !/[a-z]{3,}/i.test(v.replace(/ext|extn|or/gi, ''));

function oddness(r: Record<string, string>, rawStatus: string): string[] {
  const why: string[] = [];
  if (r.website && !looksUrl(r.website.split(/\s*[,|]\s*|\s+\/\s+|\s+/)[0]!.trim())) why.push('the website cell is not a web address');
  if (r.mail && !/@/.test(r.mail)) why.push('the email cell has no @');
  if (r.contact && !looksPhone(r.contact)) why.push('the phone cell has no phone number');
  if (r.poc && looksPhone(r.poc) && !/[a-z]{3,}/i.test(r.poc)) why.push('the contact person cell holds a phone number');
  if (rawStatus && (looksUrl(rawStatus) || rawStatus.length > 40)) why.push('the status cell holds a link or long text');
  if (r.priority && r.priority.length > 30) why.push('the priority cell holds long text');
  return why;
}

const isHeader = (row: string[]) => row.some((h) => COL_MAP.get(norm(h)) === 'brand');

/** Reads rows with a header row (the first of the top ten rows that has a business or brand name column). Rows without a name are skipped. */
export function parseLeadRows(table: string[][]): Omit<ParsedLeads, 'sheets' | 'merged'> {
  const empty = { rows: [], odd: [], fields: [], asNotes: [], unknownStatus: [] };
  const at = table.slice(0, 10).findIndex(isHeader);
  if (at < 0) return empty;
  const headers = table[at]!.map((h) => String(h ?? '').trim());
  const used = new Set<Target>();
  const targets = headers.map((h) => {
    const t = h ? COL_MAP.get(norm(h)) : undefined;
    if (!t || used.has(t)) return null; // a second column for the same field becomes a note
    used.add(t); return t;
  });
  const rows: CsvLead[] = []; const odd: OddRow[] = []; const unknownStatus = new Set<string>();
  table.slice(at + 1).forEach((vals, i) => {
    if (vals.every((v) => !String(v ?? '').trim())) return;
    const r: Record<string, string> = {}; const notes: LeadNote[] = [];
    headers.forEach((h, idx) => {
      const v = String(vals[idx] ?? '').trim(); if (!v) return;
      const t = targets[idx];
      if (t) r[t] = v; else if (h) notes.push({ label: h, text: v });
    });
    if (!r.brand) return;
    const rawStatus = r.status ?? '';
    const status = STATUS_NORM[norm(rawStatus)];
    if (rawStatus && !status && !looksUrl(rawStatus) && rawStatus.length <= 40) unknownStatus.add(rawStatus);
    if (rawStatus && !status) notes.unshift({ label: 'Status in the sheet', text: rawStatus });
    // Sheets saved without line breaks show paragraphs as double spaces; turn those back into blank lines.
    for (const k of ['wa_message', 'email_message']) if (r[k] && !r[k].includes('\n')) r[k] = r[k].replace(/ {2,}/g, '\n\n');
    if (r.sector) { const se = toLeadSector(r.sector); if (se.note) notes.push({ label: 'Sector in the sheet', text: se.note }); r.sector = se.value; }
    if (r.priority) { const pr = toLeadPriority(r.priority); if (pr.note) notes.push({ label: 'Priority in the sheet', text: pr.note }); r.priority = pr.value; if (!r.priority) delete r.priority; }
    const lead: CsvLead = { ...(r as Partial<LeadFields>), brand: r.brand, status: status ?? 'prospect', notes };
    const sr = parseInt(r.sr ?? '', 10);
    if (sr) lead.sr = sr; else delete lead.sr;
    const why = oddness(r, rawStatus);
    if (why.length) odd.push({ row: at + i + 2, brand: r.brand, why, lead }); else rows.push(lead);
  });
  const fieldLabel = (t: Target) => t === 'status' ? 'Stage' : t === 'sr' ? 'Number' : LEAD_FIELDS.find((x) => x.key === t)?.label ?? t;
  return {
    rows, odd, unknownStatus: [...unknownStatus],
    fields: headers.flatMap((h, i) => targets[i] ? [`${h} → ${fieldLabel(targets[i]!)}`] : []),
    asNotes: headers.filter((h, i) => h && !targets[i]),
  };
}

/** A CSV as text. */
export const parseLeadsCsv = (text: string) => parseLeadRows(parseCsv(text));

/** A CSV or Excel (.xlsx) file. Every sheet with a name column is read, one after another. */
export async function readLeadsFile(file: File): Promise<ParsedLeads> {
  let sheets = await readSheets(file);
  // A sheet saved as text can hold several tabs, each starting with a "## Sheet: Name" line.
  if (sheets.length === 1 && sheets[0]!.rows.some((r) => /^## sheet:/i.test(r[0] ?? ''))) {
    const split: typeof sheets = [];
    for (const r of sheets[0]!.rows) {
      const m = /^## sheet:\s*(.*)$/i.exec(r[0] ?? '');
      if (m) split.push({ name: m[1]!.trim() || `Sheet ${split.length + 1}`, rows: [] });
      else (split[split.length - 1] ?? (split.push({ name: sheets[0]!.name, rows: [] }), split[0]!)).rows.push(r);
    }
    sheets = split;
  }
  const out: ParsedLeads = { rows: [], odd: [], fields: [], asNotes: [], unknownStatus: [], sheets: [], merged: [] };
  const add = (into: string[], from: string[]) => from.forEach((c) => { if (!into.includes(c)) into.push(c); });
  const key = (n: string) => n.toLowerCase().replace(/[–—-]/g, ' ').replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim();
  // A later sheet that lists the same businesses (call briefs, a call log) adds to those leads instead of repeating them.
  const findLead = (name: string) => {
    const k = key(name);
    const all = [...out.rows, ...out.odd.map((o) => o.lead)];
    const exact = all.filter((l) => key(l.brand) === k);
    if (exact.length === 1) return exact[0];
    const near = all.filter((l) => { const lk = key(l.brand); return lk.startsWith(`${k} `) || k.startsWith(`${lk} `); });
    return near.length === 1 ? near[0] : undefined;
  };
  for (const sh of sheets) {
    const p = parseLeadRows(sh.rows);
    if (!p.rows.length && !p.odd.length) continue;
    const label = (r: string) => (sheets.length > 1 ? `${sh.name}, row ${r}` : `row ${r}`);
    if (!out.sheets.length) {
      out.rows.push(...p.rows);
      out.odd.push(...p.odd.map((o) => ({ ...o, brand: `${o.brand} (${label(String(o.row))})` })));
    } else {
      let merged = 0;
      for (const [lead, odd] of [...p.rows.map((l) => [l, null] as const), ...p.odd.map((o) => [o.lead, o] as const)]) {
        const into = findLead(lead.brand);
        if (!into) { if (odd) out.odd.push({ ...odd, brand: `${odd.brand} (${label(String(odd.row))})` }); else out.rows.push(lead); continue; }
        merged++;
        const notes = (into.notes ??= []);
        for (const [k, v] of Object.entries(lead)) {
          if (['brand', 'status', 'notes', 'sr'].includes(k) || !v) continue;
          const cur = (into as Record<string, unknown>)[k];
          if (!cur) (into as Record<string, unknown>)[k] = v;
          else if (cur !== v) notes.push({ label: `${sh.name}: ${LEAD_FIELDS.find((x) => x.key === k)?.label ?? k}`, text: String(v) });
        }
        for (const n of lead.notes ?? []) notes.push({ label: `${sh.name}: ${n.label}`, text: n.text });
      }
      if (merged) out.merged.push({ sheet: sh.name, count: merged });
    }
    out.sheets.push(sh.name);
    add(out.fields, p.fields); add(out.asNotes, p.asNotes); add(out.unknownStatus, p.unknownStatus);
  }
  return out;
}

export async function importLeads(rows: CsvLead[], count: number, onProgress?: (done: number) => void) {
  for (let start = 0; start < rows.length; start += 400) {
    const batch = writeBatch(db);
    rows.slice(start, start + 400).forEach((r, i) => {
      batch.set(doc(leadsCol), { ...r, sr: r.sr ?? count + start + i + 1, createdAt: serverTimestamp() });
    });
    await batch.commit();
    onProgress?.(Math.min(rows.length, start + 400));
  }
}

// ── Repeats: a row that is already in the hub, or appears twice in the file ──

export const nameKey = (n?: string) => (n ?? '').toLowerCase().replace(/[–—-]/g, ' ').replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim();
type Matchable = Partial<LeadFields> & { brand: string };
/** Why two leads look like the same business: same name, a shared phone number or a shared email. */
export function sameBusiness(a: Matchable, b: Matchable): string | null {
  if (nameKey(a.brand) && nameKey(a.brand) === nameKey(b.brand)) return 'same name';
  const pa = leadPhones(a.contact).map((p) => p.digits), pb = new Set(leadPhones(b.contact).map((p) => p.digits));
  if (pa.some((d) => pb.has(d))) return 'same phone number';
  const ea = leadEmails(a.mail).map((e) => e.toLowerCase()), eb = new Set(leadEmails(b.mail).map((e) => e.toLowerCase()));
  if (ea.some((e) => eb.has(e))) return 'same email';
  return null;
}

const MESSAGE_KEYS = ['wa_message', 'email_subject', 'email_message'] as const;
/**
 * What an imported row adds to a lead already in the hub. Messages from the sheet replace the old ones; other
 * boxes are filled only where the lead has nothing yet. The stage, owner and anything typed in the hub stay.
 * New research notes are added; notes the lead already has are not repeated.
 */
export function updateFromRow(lead: Partial<LeadFields> & { notes?: LeadNote[] }, row: CsvLead): Partial<LeadFields> {
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (['brand', 'status', 'notes', 'sr'].includes(k) || typeof v !== 'string' || !v.trim()) continue;
    const cur = (lead as Record<string, unknown>)[k];
    if ((MESSAGE_KEYS as readonly string[]).includes(k) ? cur !== v : !cur) patch[k] = v;
  }
  const have = new Set((lead.notes ?? []).map((n) => `${n.label}\u0000${n.text}`));
  const extra = (row.notes ?? []).filter((n) => !have.has(`${n.label}\u0000${n.text}`));
  if (extra.length) patch.notes = [...(lead.notes ?? []), ...extra];
  return patch as Partial<LeadFields>;
}

/** Adds new leads and updates matched ones, in batches. */
export async function applyImport(add: CsvLead[], update: { id: string; patch: Partial<LeadFields> }[], count: number, onProgress?: (done: number) => void) {
  const jobs: ((b: ReturnType<typeof writeBatch>) => void)[] = [
    ...add.map((r, i) => (b: ReturnType<typeof writeBatch>) => b.set(doc(leadsCol), { ...r, sr: count + i + 1, createdAt: serverTimestamp() })),
    ...update.filter((u) => Object.keys(u.patch).length).map((u) => (b: ReturnType<typeof writeBatch>) => b.update(doc(leadsCol, u.id), u.patch)),
  ];
  for (let start = 0; start < jobs.length; start += 400) {
    const batch = writeBatch(db);
    jobs.slice(start, start + 400).forEach((j) => j(batch));
    await batch.commit();
    onProgress?.(Math.min(jobs.length, start + 400));
  }
}

// ── WhatsApp and email links. Nothing is sent from the hub: the link opens WhatsApp or the mail app with the
// message filled in, and the person presses Send there. ──

/** Phone numbers in a cell such as "+91 98765 43210 / 079 2345 6789", as digits with the country code (91 for 10-digit Indian numbers). */
export function leadPhones(cell?: string): { label: string; digits: string }[] {
  if (!cell) return [];
  const out: { label: string; digits: string }[] = [];
  for (const part of cell.split(/\s*(?:[/,;|]|\bor\b|\n)\s*/i)) {
    const label = part.trim();
    let d = label.replace(/\D/g, '');
    if (d.length < 8) continue;
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    if (d.length === 10) d = `91${d}`;
    else if (d.length === 12 && d.startsWith('0091')) d = d.slice(2);
    else if (d.startsWith('00')) d = d.slice(2);
    if (d.length < 10 || d.length > 15) continue;
    if (!out.some((p) => p.digits === d)) out.push({ label, digits: d });
  }
  return out;
}
export const leadEmails = (cell?: string) => (cell ?? '').split(/[\s,;/]+/).map((e) => e.trim()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
export const waLink = (digits: string, text?: string) => `https://wa.me/${digits}${text?.trim() ? `?text=${encodeURIComponent(text.trim())}` : ''}`;
export const mailLink = (to: string, subject?: string, body?: string) => {
  const q = [subject?.trim() && `subject=${encodeURIComponent(subject.trim())}`, body?.trim() && `body=${encodeURIComponent(body.trim())}`].filter(Boolean).join('&');
  return `mailto:${to}${q ? `?${q}` : ''}`;
};

/** Fills "[Your Name]" in a message with the name picked under Working as. Other [placeholders] are left as they are. */
export const fillName = (text: string | undefined, name: string) => (text && name ? text.replace(/\[\s*your name\s*\]/gi, name) : text ?? '');
export const placeholders = (text?: string) => [...new Set((text ?? '').match(/\[[^\]\n]{2,30}\]/g) ?? [])];

// ── Follow-up dates that fill themselves in ──
// Pressing WhatsApp or Email sets the lead's Last follow-up to today and How you reached them to that way, and keeps
// a short record of the press. The hub can't see whether the message was sent, so the change can be undone at once,
// and the date can still be changed under Edit lead.

/** Today on this computer's calendar, as YYYY-MM-DD. */
export const localToday = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface ReachUndo { id: string; entries: ReachEntry[]; last_followup: string; mode: string }

export async function recordReach(lead: Lead, how: ReachEntry['how'], by: string): Promise<ReachUndo> {
  const date = localToday();
  const prev = lead.reach_log?.[lead.reach_log.length - 1];
  // The same person pressing the same button again on the same day keeps one record.
  const repeat = !!prev && prev.how === how && prev.by === by && prev.date === date;
  const entry: ReachEntry = { how, by, date, at: new Date().toISOString() };
  const patch: Record<string, unknown> = { last_followup: date, mode: how };
  if (!repeat) patch.reach_log = arrayUnion(entry);
  await updateDoc(doc(leadsCol, lead.id), patch);
  return { id: lead.id, entries: repeat ? [] : [entry], last_followup: lead.last_followup ?? '', mode: lead.mode ?? '' };
}

/** Puts Last follow-up and How you reached them back as they were before the press, and takes the record off. */
export async function undoReach(u: ReachUndo) {
  const patch: Record<string, unknown> = { last_followup: u.last_followup, mode: u.mode };
  if (u.entries.length) patch.reach_log = arrayRemove(...u.entries);
  await updateDoc(doc(leadsCol, u.id), patch);
}
