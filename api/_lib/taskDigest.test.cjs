// Run: node api/_lib/taskDigest.test.cjs  (made-up people and tasks; reads and sends nothing)
const assert = require('node:assert');
const { buildTaskDigest, waNumber, listText } = require('./taskDigest');

const now = new Date('2026-12-21T04:00:00Z'); // 9:30 AM in India on 21 Dec
const members = [
  { email: 'asha@example.com', name: 'Asha Rao', phone: '+91 98765 43210' },
  { email: 'ben@example.com', name: 'Ben Shah', phone: '' },
  { email: 'cara@example.com', name: 'Cara Jain', phone: '9876500000', reminders: false },
  { email: 'dev@example.com', name: 'Dev Patel', phone: '9876511111' },
];
const clients = [{ id: 'green-sapio', name: 'Green Sapio' }];
const tasks = [
  { title: 'Edit reel', due: '2026-12-19', status: 'todo', client: 'green-sapio', assignees: ['asha@example.com'], assignee: 'asha@example.com' },
  { title: 'Post captions', due: '2026-12-21', status: 'progress', client: '__general', assignee: 'Asha@Example.com', assignee2: 'ben@example.com' },
  { title: 'Shoot plan', due: '2026-12-22', status: 'review', client: 'prospect-dazze-eyewear', assignees: ['asha@example.com'], assignee: 'asha@example.com' },
  { title: 'Done already', due: '2026-12-18', status: 'done', assignees: ['asha@example.com'] },
  { title: 'Next week', due: '2026-12-28', status: 'todo', assignees: ['asha@example.com'] },
  { title: 'No date', due: '', status: 'todo', assignees: ['asha@example.com'] },
  { title: 'Cara task', due: '2026-12-21', status: 'todo', assignees: ['cara@example.com'], assignee: 'cara@example.com' },
];

const out = buildTaskDigest({ tasks, members, clients, now });
assert.equal(out.date, '2026-12-21');
assert.equal(out.recipients.length, 1);
const a = out.recipients[0];
assert.equal(a.phone, '919876543210');
assert.deepEqual(a.counts, { overdue: 1, today: 1, tomorrow: 1 });
assert.deepEqual(a.params, ['Asha', 'Edit reel (Green Sapio, 2 days late)', 'Post captions (Agency)', 'Shoot plan (Dazze Eyewear)']);
assert.deepEqual(out.skipped.map((s) => s.reason), ['no WhatsApp number on the Team page', 'reminders turned off', 'nothing due']);
assert.equal(buildTaskDigest({ tasks, members, clients, now, only: 'ASHA@example.com' }).recipients.length, 1);
assert.equal(buildTaskDigest({ tasks, members, clients, now, only: 'dev@example.com' }).recipients.length, 0);
assert.equal(waNumber('098765 43210'), '919876543210');
assert.equal(waNumber('12345'), '');
assert.equal(listText([]), 'None');
const long = listText(Array.from({ length: 30 }, (_, i) => `A longer task title number ${i} (Client)`));
assert.ok(long.length <= 320 && / and \d+ more$/.test(long) && !/[\n\t]/.test(long));
console.log('Task reminder tests passed.');
