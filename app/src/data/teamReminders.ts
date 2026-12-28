import { leadPhones } from './leads';
import type { Member } from './members';
import { fmtDay, sameEmail } from './people';
import { addDays, assigneesOf, clientOf, priorityRank, type Prospect, type Task } from './tasks';
import type { Client } from './clients';

// ── Team task reminders ──
// "Remind on WhatsApp" next to a team member opens WhatsApp with their overdue tasks and the ones due today and
// tomorrow written out. The hub sends nothing: whoever presses it sends the message in WhatsApp.

export interface PersonDue { member: Member; overdue: Task[]; today: Task[]; tomorrow: Task[] }

/** Each team member with at least one open task that is overdue, due today or due tomorrow. */
export function dueByPerson(tasks: Task[], members: Member[], today: string): PersonDue[] {
  const tomorrow = addDays(today, 1);
  const open = tasks.filter((t) => t.status !== 'done' && /^\d{4}-\d{2}-\d{2}$/.test(t.due || '') && t.due <= tomorrow)
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : priorityRank(a.priority) - priorityRank(b.priority)));
  return members.map((m) => {
    const mine = open.filter((t) => assigneesOf(t).some((e) => sameEmail(e, m.email)));
    return { member: m, overdue: mine.filter((t) => t.due < today), today: mine.filter((t) => t.due === today), tomorrow: mine.filter((t) => t.due === tomorrow) };
  }).filter((p) => p.overdue.length + p.today.length + p.tomorrow.length > 0);
}

/** The person's WhatsApp number from the Team page as digits with the country code, or null. */
export const memberWhatsApp = (m: Member) => leadPhones(m.phone ?? undefined)[0] ?? null;

/** The reminder, written as the person who sends it. */
export function teamReminderText(p: PersonDue, o: { today: string; clients: Client[]; prospects: Prospect[]; tasksUrl: string; senderName: string }) {
  const line = (t: Task, showDue: boolean) => {
    const c = clientOf(t.client, o.clients, o.prospects)?.name;
    return `• ${t.title?.trim() || 'Untitled task'}${c ? ` (${c})` : ''}${showDue ? `, due ${fmtDay(t.due)}` : ''}`;
  };
  const first = (p.member.name || '').trim().split(/\s+/)[0] || 'there';
  const block = (title: string, list: Task[], showDue = false) => (list.length ? ['', `*${title}*`, ...list.map((t) => line(t, showDue))] : []);
  const day = new Date(`${o.today}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
  return [
    `Hi ${first},`,
    '',
    `Here are your hub tasks for today, ${day}:`,
    ...block('Overdue', p.overdue, true),
    ...block('Due today', p.today),
    ...block('Due tomorrow', p.tomorrow),
    '',
    'Please update them in the hub once they are done:',
    o.tasksUrl,
    '',
    'Thank you,',
    ...(o.senderName ? [o.senderName] : []),
    'Say It Social',
  ].join('\n');
}
