// Builds each team member's morning reminder: overdue tasks, tasks due today and due tomorrow.
// Pure functions, so they can be tested on a copy of the records.

const HUB_TASKS_URL = 'https://sis-content-calendar.sayitsocial.digital/app/tasks';

/** A date in India as YYYY-MM-DD, plus a number of days. */
function istDay(now = new Date(), plusDays = 0) {
  const d = new Date(now.getTime() + plusDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const lower = (e) => String(e || '').trim().toLowerCase();

/** Same rule as the app's assigneesOf: the old page's first two people win, extra people stay. */
function assigneesOf(t) {
  const pair = [t.assignee, t.assignee2].filter(Boolean);
  const list = Array.isArray(t.assignees) ? t.assignees.filter(Boolean) : [];
  const same = pair.length === Math.min(list.length, 2) && pair.every((p, i) => list[i] === p);
  return [...new Set((same ? list : [...pair, ...list.slice(2)]).map(lower))];
}

/** A client's name from its slug, as the app shows it. */
function clientName(id, clients) {
  if (!id) return '';
  if (id === '__general') return 'Agency';
  const direct = clients.find((c) => c.id === id);
  if (direct) return direct.name || id;
  if (id.startsWith('prospect-')) {
    const became = clients.find((c) => c.id === id.slice(9));
    if (became) return became.name || id;
    return id.slice(9).replace(/-prospect$/, '').split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  }
  return id;
}

/** WhatsApp numbers as digits with the country code; a 10-digit number is taken as Indian. */
function waNumber(raw) {
  let d = String(raw || '').replace(/[^\d]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = `91${d}`;
  return d.length >= 11 && d.length <= 15 ? d : '';
}

// WhatsApp template values may not hold line breaks or tabs, so each list is one line.
const oneLine = (s) => String(s || '').replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim();
function listText(items, max = 300) {
  if (!items.length) return 'None';
  const parts = [];
  for (let i = 0; i < items.length; i++) {
    const rest = items.length - i - 1;
    const next = [...parts, items[i]].join('; ');
    const tail = rest ? `; and ${rest} more` : '';
    if (parts.length && (next + tail).length > max) { parts.push(`and ${items.length - i} more`); break; }
    parts.push(items[i]);
  }
  return parts.join('; ').replace(/; and (\d+ more)$/, ' and $1');
}

function taskLine(t, clients, today) {
  const c = clientName(t.client, clients);
  const title = oneLine(t.title) || 'Untitled task';
  const late = t.due < today ? daysBetween(t.due, today) : 0;
  const bits = [c, late ? `${late} day${late === 1 ? '' : 's'} late` : ''].filter(Boolean);
  return bits.length ? `${title} (${bits.join(', ')})` : title;
}

const PRIORITY = { urgent: 0, high: 1, medium: 2, low: 3 };
const byDueThenPriority = (a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : (PRIORITY[a.priority] ?? 2) - (PRIORITY[b.priority] ?? 2));

/**
 * One entry per team member who has something overdue, due today or due tomorrow.
 * members: { email, name, phone?, reminders? }. Someone without a number, or with reminders
 * turned off, goes into skipped so the admin can see why they got nothing.
 */
function buildTaskDigest({ tasks, members, clients, now = new Date(), only = '' }) {
  const today = istDay(now);
  const tomorrow = istDay(now, 1);
  const open = tasks.filter((t) => t.status !== 'done' && /^\d{4}-\d{2}-\d{2}$/.test(String(t.due || '')) && t.due <= tomorrow);
  const recipients = [];
  const skipped = [];
  for (const m of members) {
    const email = lower(m.email || m.id);
    if (only && email !== lower(only)) continue;
    const name = m.name || email;
    const mine = open.filter((t) => assigneesOf(t).includes(email)).sort(byDueThenPriority);
    if (!mine.length) { skipped.push({ name, email, reason: 'nothing due' }); continue; }
    if (m.reminders === false) { skipped.push({ name, email, reason: 'reminders turned off' }); continue; }
    const phone = waNumber(m.phone);
    if (!phone) { skipped.push({ name, email, reason: 'no WhatsApp number on the Team page' }); continue; }
    const overdue = mine.filter((t) => t.due < today);
    const dueToday = mine.filter((t) => t.due === today);
    const dueTomorrow = mine.filter((t) => t.due === tomorrow);
    const first = oneLine(name).split(' ')[0] || 'there';
    const params = [first, listText(overdue.map((t) => taskLine(t, clients, today))), listText(dueToday.map((t) => taskLine(t, clients, today))), listText(dueTomorrow.map((t) => taskLine(t, clients, today)))];
    recipients.push({
      name, email, phone,
      counts: { overdue: overdue.length, today: dueToday.length, tomorrow: dueTomorrow.length },
      params,
      text: previewText(params),
    });
  }
  return { date: today, tomorrow, recipients, skipped };
}

/** The message as the team member would read it, matching the WhatsApp template's wording. */
function previewText([first, overdue, today, tomorrow]) {
  return `Hi ${first}, here are your Say It Social hub tasks for today.\n\nOverdue: ${overdue}\nDue today: ${today}\nDue tomorrow: ${tomorrow}\n\nPlease update them in the hub once they're done.\n[Open my tasks] ${HUB_TASKS_URL}`;
}

module.exports = { buildTaskDigest, istDay, waNumber, listText, assigneesOf, clientName, HUB_TASKS_URL };
