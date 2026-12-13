import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, updateDoc, writeBatch, type Timestamp } from 'firebase/firestore';
import { db } from '../firebase';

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
}
export interface Lead extends Partial<LeadFields> { id: string; brand: string; status: LeadStatus; sr?: number; assignee?: string; createdAt?: Timestamp | null }

export const LEAD_FIELDS: { key: keyof LeadFields; label: string; long?: boolean; type?: string }[] = [
  { key: 'brand', label: 'Brand' },
  { key: 'sector', label: 'Sector' },
  { key: 'poc', label: 'Contact person' },
  { key: 'mail', label: 'Email', type: 'email' },
  { key: 'contact', label: 'Phone' },
  { key: 'website', label: 'Website' },
  { key: 'social', label: 'Social media' },
  { key: 'ig_reach', label: 'Instagram reach' },
  { key: 'web_reach', label: 'Website reach' },
  { key: 'last_followup', label: 'Last follow-up', type: 'date' },
  { key: 'remarks', label: 'Remarks', long: true },
  { key: 'comments', label: 'Comments', long: true },
];

export const blankLead = (): LeadFields => ({ brand: '', sector: '', ig_reach: '', web_reach: '', social: '', website: '', mail: '', contact: '', poc: '', status: 'prospect', mode: '', last_followup: '', remarks: '', comments: '' });

const leadsCol = collection(db, 'leads');

export function watchLeads(onChange: (l: Lead[]) => void, onError: (e: Error) => void) {
  return onSnapshot(leadsCol, (snap) => {
    const leads = snap.docs.map((d) => ({ ...(d.data() as Omit<Lead, 'id'>), id: d.id }));
    leads.sort((a, b) => (a.sr || 999) - (b.sr || 999));
    onChange(leads);
  }, onError);
}

const trimAll = (f: LeadFields) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as unknown as LeadFields;

export async function addLead(fields: LeadFields, count: number) {
  if (!fields.brand.trim()) throw new Error('Enter the brand.');
  await addDoc(leadsCol, { ...trimAll(fields), sr: count + 1, createdAt: serverTimestamp() });
}
export async function updateLead(id: string, patch: Partial<LeadFields> & { assignee?: string }) {
  if (patch.brand !== undefined && !patch.brand.trim()) throw new Error('Enter the brand.');
  await updateDoc(doc(leadsCol, id), patch);
}
export const deleteLead = (id: string) => deleteDoc(doc(leadsCol, id));

// ── CSV import, with the same column names and status words as the old page ──

const COL_MAP: Record<string, keyof LeadFields | 'sr'> = {
  'sr. no': 'sr', 'sr.no': 'sr', 'sr no': 'sr', 'brand name': 'brand', brand: 'brand', sector: 'sector', 'social media': 'social', social: 'social',
  website: 'website', 'website reach': 'web_reach', 'web reach': 'web_reach', 'ig reach': 'ig_reach', ig: 'ig_reach', remarks: 'remarks', status: 'status',
  'last follow up date': 'last_followup', 'last follow up da': 'last_followup', 'last follow-up': 'last_followup', 'last followup': 'last_followup',
  mode: 'mode', comments: 'comments', 'mail id': 'mail', mail: 'mail', email: 'mail', 'contact  no': 'contact', 'contact no': 'contact', contact: 'contact', poc: 'poc',
};
const STATUS_NORM: Record<string, LeadStatus> = {
  prospect: 'prospect', '': 'prospect', contacted: 'contacted', contact: 'contacted', 'follow-up': 'followup', 'follow up': 'followup', followup: 'followup', follow: 'followup',
  'proposal sent': 'proposal', proposal: 'proposal', won: 'won', 'closed won': 'won', client: 'won', lost: 'lost', 'closed lost': 'lost', no: 'lost',
};

function parseLine(line: string) {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted;
    } else if (ch === ',' && !quoted) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

export type CsvLead = Partial<LeadFields> & { brand: string; status: LeadStatus; sr?: number };

/** Reads a CSV with a header row. Rows without a brand are skipped, as on the old page. */
export function parseLeadsCsv(text: string): { rows: CsvLead[]; unknownColumns: string[] } {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());
  if (lines.length < 2) return { rows: [], unknownColumns: [] };
  const headers = parseLine(lines[0]!).map((h) => h.trim().toLowerCase());
  const fields = headers.map((h) => COL_MAP[h] ?? null);
  const rows: CsvLead[] = [];
  lines.slice(1).forEach((line, i) => {
    const vals = parseLine(line);
    if (vals.every((v) => !v.trim())) return;
    const row: Record<string, unknown> = {};
    fields.forEach((f, idx) => { if (f) row[f] = (vals[idx] ?? '').trim(); });
    row.status = STATUS_NORM[String(row.status ?? '').toLowerCase().trim()] ?? 'prospect';
    if (row.sr) row.sr = parseInt(String(row.sr), 10) || i + 1;
    else delete row.sr;
    if (row.brand) rows.push(row as CsvLead);
  });
  return { rows, unknownColumns: headers.filter((h, i) => h && !fields[i]) };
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
