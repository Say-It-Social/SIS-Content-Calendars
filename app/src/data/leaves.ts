import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc, type Timestamp } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../firebase';
import { logActivity } from './activity';
import { memberId } from './members';
import { addDays } from './tasks';
import { BANK_HOLIDAYS } from './bankHolidays';

// ── Team leave ──
// Anyone on the team asks for leave; the admin approves or declines it. Approved leave shows on the Leaves
// calendar, on the Today page, and as a warning on shoot days and tasks that fall on it. Office holidays are
// added once by the admin and count for everyone.

export type LeaveType = 'casual' | 'sick' | 'earned';
export const LEAVE_TYPES: { value: LeaveType; label: string }[] = [
  { value: 'casual', label: 'Casual leave' },
  { value: 'sick', label: 'Sick leave' },
  { value: 'earned', label: 'Earned leave' },
];
export const leaveTypeLabel = (t: string) => LEAVE_TYPES.find((x) => x.value === t)?.label ?? 'Leave';

export type LeaveStatus = 'pending' | 'approved' | 'declined' | 'cancelled';
export const leaveStatusLabel = (s: LeaveStatus) => ({ pending: 'Waiting for approval', approved: 'Approved', declined: 'Declined', cancelled: 'Cancelled' }[s]);

/** 'full' for whole days; a half day is one date only, in the morning or the afternoon. */
export type LeavePart = 'full' | 'morning' | 'afternoon';

export interface Leave {
  id: string;
  /** The person on leave, by lower-case email, as on the Team page. */
  email: string;
  /** Their name when asked, so the list reads well even if the Team page changes. */
  name: string;
  type: LeaveType;
  from: string;
  to: string;
  part: LeavePart;
  reason: string;
  status: LeaveStatus;
  createdBy: string;
  createdAt?: Timestamp | null;
  decidedBy?: string;
  decidedAt?: Timestamp | null;
  /** The admin's note when approving or declining. */
  decisionNote?: string;
}

/** builtIn: a bank holiday that comes with the hub (see bankHolidays.ts), not one saved in the database. */
export interface Holiday { id: string; date: string; name: string; addedBy: string; builtIn?: boolean }

const leavesCol = collection(db, 'leaves');
const holidaysCol = collection(db, 'holidays');
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function watchLeaves(onChange: (l: Leave[]) => void, onError: (e: Error) => void) {
  return onSnapshot(leavesCol, (snap) => onChange(snap.docs.map((d) => ({ ...(d.data() as Omit<Leave, 'id'>), id: d.id }))
    .sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name))), onError);
}

/** The bank holidays that come with the hub, for every year on file. */
export const BUILT_IN_HOLIDAYS: Holiday[] = Object.values(BANK_HOLIDAYS).flat()
  .map((h) => ({ id: `bank-${h.date}`, date: h.date, name: h.name, addedBy: '', builtIn: true }));

/** Saved office holidays plus the built-in bank holidays. A saved holiday on the same date wins. */
export function withBankHolidays(saved: Holiday[]) {
  const have = new Set(saved.map((h) => h.date));
  return [...saved, ...BUILT_IN_HOLIDAYS.filter((h) => !have.has(h.date))].sort((a, b) => a.date.localeCompare(b.date));
}

export function watchHolidays(onChange: (h: Holiday[]) => void, onError: (e: Error) => void) {
  return onSnapshot(holidaysCol, (snap) => onChange(withBankHolidays(snap.docs.map((d) => ({ ...(d.data() as Omit<Holiday, 'id'>), id: d.id })))), onError);
}

/** Leave and office holidays, kept up to date. Empty while loading or when they can't be read. */
export function useLeaves() {
  const [leaves, setLeaves] = useState<Leave[] | null>(null);
  const [holidays, setHolidays] = useState<Holiday[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => watchLeaves(setLeaves, (e) => { setErr(e.message); setLeaves([]); }), []);
  useEffect(() => watchHolidays(setHolidays, (e) => { setErr(e.message); setHolidays(withBankHolidays([])); }), []);
  return { leaves, holidays, err, loading: leaves === null || holidays === null };
}

export interface LeaveInput { email: string; name: string; type: LeaveType; from: string; to: string; part: LeavePart; reason: string }

/** Why the request can't be saved, or '' when it's fine. */
export function checkLeave(l: LeaveInput) {
  if (!l.email) return 'Pick who the leave is for.';
  if (!ISO.test(l.from)) return 'Pick the first day of leave.';
  if (!ISO.test(l.to)) return 'Pick the last day of leave.';
  if (l.to < l.from) return 'The last day is before the first day.';
  if (l.part !== 'full' && l.from !== l.to) return 'A half day is one date. Pick the same first and last day.';
  return '';
}

const clean = (l: LeaveInput) => ({
  email: memberId(l.email), name: l.name.trim(), type: l.type, from: l.from, to: l.to,
  part: l.from === l.to ? l.part : 'full' as LeavePart, reason: l.reason.trim().slice(0, 500),
});

/** Someone asks for their own leave. It waits for the admin. */
export async function requestLeave(by: string, l: LeaveInput) {
  const bad = checkLeave(l);
  if (bad) throw new Error(bad);
  const ref = await addDoc(leavesCol, { ...clean(l), status: 'pending', createdBy: memberId(by), createdAt: serverTimestamp() });
  await logActivity(by, 'asked for leave', ref.id);
}

/** The admin adds leave for anyone, already approved (for example sick leave someone phoned in). */
export async function addApprovedLeave(by: string, l: LeaveInput) {
  const bad = checkLeave(l);
  if (bad) throw new Error(bad);
  const ref = await addDoc(leavesCol, {
    ...clean(l), status: 'approved', createdBy: memberId(by), createdAt: serverTimestamp(), decidedBy: memberId(by), decidedAt: serverTimestamp(), decisionNote: '',
  });
  await logActivity(by, 'added approved leave', ref.id);
}

/** The admin approves or declines a request, with an optional note. */
export async function decideLeave(by: string, id: string, status: 'approved' | 'declined', note = '') {
  await updateDoc(doc(leavesCol, id), { status, decidedBy: memberId(by), decidedAt: serverTimestamp(), decisionNote: note.trim().slice(0, 500) });
  await logActivity(by, status === 'approved' ? 'approved leave' : 'declined leave', id);
}

/** The person (or the admin) cancels leave that hasn't happened yet. It stays in the list as cancelled. */
export async function cancelLeave(by: string, id: string) {
  await updateDoc(doc(leavesCol, id), { status: 'cancelled', cancelledBy: memberId(by), cancelledAt: serverTimestamp() });
  await logActivity(by, 'cancelled leave', id);
}

/** The admin removes a leave record for good, for one added by mistake. */
export async function deleteLeave(by: string, id: string) {
  await deleteDoc(doc(leavesCol, id));
  await logActivity(by, 'deleted a leave record', id);
}

/** An office holiday is stored under its date, so a day can't be added twice. */
export async function addHoliday(by: string, date: string, name: string) {
  if (!ISO.test(date)) throw new Error('Pick the date of the holiday.');
  if (!name.trim()) throw new Error('Give the holiday a name, like "Republic Day".');
  await setDoc(doc(holidaysCol, date), { date, name: name.trim().slice(0, 80), addedBy: memberId(by), addedAt: serverTimestamp() });
  await logActivity(by, 'added an office holiday', date);
}

export async function removeHoliday(by: string, date: string) {
  await deleteDoc(doc(holidaysCol, date));
  await logActivity(by, 'removed an office holiday', date);
}

// ── Working out days ──

export const isSunday = (d: string) => new Date(`${d}T00:00:00`).getDay() === 0;

/** Every date from one day to another, both included. */
export function datesBetween(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * How many days of leave this is: Sundays and office holidays don't count, and a half day counts as 0.5.
 * Only days inside the given year count, so leave across New Year splits between the two years.
 */
export function leaveDays(l: Pick<Leave, 'from' | 'to' | 'part'>, holidays: Holiday[], year?: number) {
  const off = new Set(holidays.map((h) => h.date));
  const days = datesBetween(l.from, l.to).filter((d) => !isSunday(d) && !off.has(d) && (year === undefined || d.startsWith(`${year}-`)));
  return l.part === 'full' ? days.length : days.length ? 0.5 : 0;
}

export const fmtDays = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} day${n === 1 ? '' : 's'}`;

/** Leave that is approved (or, with pending, also waiting) and covers the day. */
export function onLeave(leaves: Leave[], day: string, withPending = false) {
  return leaves.filter((l) => (l.status === 'approved' || (withPending && l.status === 'pending')) && l.from <= day && l.to >= day);
}

/** Approved leave of any of these people on the day. */
export function clashes(leaves: Leave[], day: string, emails: string[]) {
  const want = new Set(emails.map(memberId));
  return onLeave(leaves, day).filter((l) => want.has(l.email));
}

export const partLabel = (p: LeavePart) => (p === 'morning' ? 'Half day, morning' : p === 'afternoon' ? 'Half day, afternoon' : '');

/** Days taken in a year per person and type, from approved leave only. */
export function daysTaken(leaves: Leave[], holidays: Holiday[], year: number) {
  const out = new Map<string, Record<LeaveType | 'total', number>>();
  for (const l of leaves) {
    if (l.status !== 'approved') continue;
    const n = leaveDays(l, holidays, year);
    if (!n) continue;
    const row = out.get(l.email) ?? { casual: 0, sick: 0, earned: 0, total: 0 };
    row[l.type] += n;
    row.total += n;
    out.set(l.email, row);
  }
  return out;
}
