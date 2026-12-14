import { addDoc, collection, onSnapshot, query, serverTimestamp, where, type Timestamp } from 'firebase/firestore';
import { db } from '../firebase';

/**
 * What a client can send from their private link: an approval of a post, taking an approval back, or a remark.
 * The link can only add these notes. It can't change or delete anything, including its own notes.
 */
export type FeedbackKind = 'approve' | 'withdraw' | 'comment';
export interface Feedback { id: string; cid: string; postId: string; kind: FeedbackKind; text: string; name: string; at: Timestamp | null }

export const REMARK_MAX = 2000;
export const NAME_MAX = 80;

const feedbackCol = (linkId: string) => collection(db, 'client_links', linkId, 'feedback');

export async function sendFeedback(linkId: string, f: { cid: string; postId: string; kind: FeedbackKind; text?: string; name?: string }) {
  const text = (f.text ?? '').trim().slice(0, REMARK_MAX);
  if (f.kind === 'comment' && !text) throw new Error('Write a remark first.');
  await addDoc(feedbackCol(linkId), { cid: f.cid, postId: f.postId, kind: f.kind, text, name: (f.name ?? '').trim().slice(0, NAME_MAX), at: serverTimestamp() });
}

const millis = (f: Feedback) => f.at?.toMillis() ?? Date.now();

/** Feedback on one link, oldest first. Pass a calendar id to get only that calendar's. */
export function watchFeedback(linkId: string, cid: string | null, onChange: (f: Feedback[]) => void, onError?: (e: Error) => void) {
  const q = cid ? query(feedbackCol(linkId), where('cid', '==', cid)) : feedbackCol(linkId);
  return onSnapshot(q, (snap) => onChange(snap.docs.map((d) => ({ ...(d.data() as Omit<Feedback, 'id'>), id: d.id })).sort((a, b) => millis(a) - millis(b))),
    (e) => onError?.(e));
}

/** The posts the client has approved, by post id, with the approval that still stands. */
export function approvals(list: Feedback[]) {
  const out = new Map<string, Feedback>();
  for (const f of list) {
    if (f.kind === 'approve') out.set(f.postId, f);
    if (f.kind === 'withdraw') out.delete(f.postId);
  }
  return out;
}

export function feedbackTime(f: Feedback) {
  return (f.at?.toDate() ?? new Date()).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}
