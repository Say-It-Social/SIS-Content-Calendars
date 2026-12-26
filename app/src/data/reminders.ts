import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { updateCampaign, type ApprovalReminder, type PublishedCalendar, type ViewItem } from './calendars';
import type { Feedback } from './feedback';
import { leadPhones } from './leads';
import { fmtDay } from './people';

// ── Approval reminders ──
// "Remind on WhatsApp" on a published calendar opens WhatsApp with a reminder already written: how many posts on
// the client link still wait for the client's approval, the soonest date, and the link. The hub sends nothing:
// a team member presses Send in WhatsApp.

/** The ids of the posts on the client link as the client sees them now (the copy made at the last publish). */
export function watchPublishedPostIds(linkId: string, cid: string, cb: (ids: string[] | null) => void) {
  return onSnapshot(doc(db, 'client_links', linkId, 'calendars', cid),
    (snap) => cb(snap.exists() ? ((snap.data() as PublishedCalendar).posts ?? []).map((p) => p.id) : null),
    () => cb(null));
}

export interface Waiting { items: ViewItem[]; onLink: ViewItem[]; soonest: string | null }

/**
 * Posts and Stories on the client link that the client hasn't approved yet. A post the team already marked
 * approved or posted doesn't count, and nor does one taken off the calendar since the last publish.
 */
export function waitingForApproval(items: ViewItem[], publishedIds: string[], approved: Map<string, Feedback>, today: string): Waiting {
  const byId = new Map(items.map((i) => [i.id, i]));
  const onLink = publishedIds.map((id) => byId.get(id)).filter((i): i is ViewItem => !!i);
  const waiting = onLink.filter((i) => !approved.has(i.id) && i.effStatus !== 'approved' && i.effStatus !== 'posted');
  const soonest = waiting.map((i) => i.date).filter((d): d is string => !!d && d >= today).sort()[0] ?? null;
  return { items: waiting, onLink, soonest };
}

/** The client's WhatsApp number as digits with the country code, or null when none is saved. */
export const clientWhatsApp = (typed?: string | null) => leadPhones(typed ?? undefined)[0] ?? null;

/** "posts", "Stories" or "posts and Stories", for what's in the list. */
export const kindWords = (list: ViewItem[]) => {
  const stories = list.filter((i) => i.kind === 'story').length;
  const posts = list.length - stories;
  if (!stories) return posts === 1 ? 'post' : 'posts';
  if (!posts) return stories === 1 ? 'Story' : 'Stories';
  return 'posts and Stories';
};

/** The reminder, written as the team member who sends it. */
export function approvalReminderText(o: { clientName: string; calendarTitle: string; waiting: Waiting; url: string; senderName: string }) {
  const n = o.waiting.items.length;
  const what = kindWords(o.waiting.items);
  const total = o.waiting.onLink.length;
  const count = n === total ? (n === 1 ? `the ${what}` : `all ${n} ${what}`) : `${n} of the ${total} ${kindWords(o.waiting.onLink)}`;
  const lines = [
    `Hi ${o.clientName} team,`,
    '',
    `A quick reminder: ${count} in your ${o.calendarTitle} calendar ${n === 1 ? 'is' : 'are'} still waiting for your approval.${o.waiting.soonest ? ` ${n === 1 ? "It's" : 'The first one is'} planned for ${fmtDay(o.waiting.soonest)}.` : ''}`,
    '',
    n === 1 ? 'You can approve it or leave a remark here:' : 'You can approve each one or leave a remark here:',
    o.url,
    '',
    'Thank you,',
    ...(o.senderName ? [o.senderName] : []),
    'Say It Social',
  ];
  return lines.join('\n');
}

/** WhatsApp with the text typed in: to the client's number, or to a chat you pick when no number is saved. */
export const reminderLink = (digits: string | null, text: string) => `https://wa.me/${digits ?? ''}?text=${encodeURIComponent(text)}`;

/** Notes the press on the calendar so the team can see when the client was last reminded. */
export async function recordReminder(by: string, cid: string, r: ApprovalReminder) {
  await updateCampaign(by, cid, { lastReminder: r });
}

export async function undoReminder(by: string, cid: string, before: ApprovalReminder | null) {
  await updateCampaign(by, cid, { lastReminder: before });
}
