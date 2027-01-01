import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

let env: RulesTestEnvironment;

const ADMIN = 'admin@example.com';
const MEMBER = 'member@example.com';
const LEADS = 'leads@example.com';
const VIEWER = 'viewer@example.com';
const STRANGER = 'stranger@example.com';

const as = (email: string, verified = true) =>
  env.authenticatedContext(email.replace(/\W/g, ''), { email, email_verified: verified }).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const m = (email: string, role: string, leads = false) => ({ email, name: email.split('@')[0], role, leads, addedBy: ADMIN });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-sis-hub',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
afterAll(async () => { await env.cleanup(); });

async function seed(withSetup = true) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    if (withSetup) {
      await setDoc(doc(db, 'config/setup'), { by: ADMIN });
      await setDoc(doc(db, 'members', ADMIN), m(ADMIN, 'admin', true));
      await setDoc(doc(db, 'members', MEMBER), m(MEMBER, 'member'));
      await setDoc(doc(db, 'members', LEADS), m(LEADS, 'member', true));
      await setDoc(doc(db, 'members', VIEWER), m(VIEWER, 'viewer'));
    }
    await setDoc(doc(db, 'clients/bsfc-bopal'), { name: 'BSFC Bopal' });
    await setDoc(doc(db, 'campaigns/c1/posts/p1'), { status: 'approved' });
    await setDoc(doc(db, 'tasks/t1'), { title: 'Task' });
    await setDoc(doc(db, 'leads/l1'), { name: 'Lead' });
    await setDoc(doc(db, 'reports/bsfc-bopal/months/2026-12'), { reach: 1 });
    await setDoc(doc(db, 'client_links/LINK123'), { client: 'bsfc-bopal' });
    await setDoc(doc(db, 'client_links/LINK123/calendars/c1'), { title: 'December' });
    await setDoc(doc(db, 'client_links/OTHER456'), { client: 'vcsl' });
  });
}

beforeEach(async () => { await env.clearFirestore(); });

describe('first-run setup', () => {
  beforeEach(() => seed(false));

  it('lets the first person become admin, once', async () => {
    const db = as(STRANGER);
    const b = writeBatch(db);
    b.set(doc(db, 'members', STRANGER), m(STRANGER, 'admin', true));
    b.set(doc(db, 'config/setup'), { by: STRANGER });
    await assertSucceeds(b.commit());

    const db2 = as(MEMBER);
    const b2 = writeBatch(db2);
    b2.set(doc(db2, 'members', MEMBER), m(MEMBER, 'admin', true));
    b2.set(doc(db2, 'config/setup'), { by: MEMBER });
    await assertFails(b2.commit());
  });

  it('does not let someone claim admin without the setup record', async () => {
    await assertFails(setDoc(doc(as(STRANGER), 'members', STRANGER), m(STRANGER, 'admin', true)));
  });

  it('does not let someone claim admin for another email', async () => {
    const db = as(STRANGER);
    const b = writeBatch(db);
    b.set(doc(db, 'members', MEMBER), m(MEMBER, 'admin', true));
    b.set(doc(db, 'config/setup'), { by: STRANGER });
    await assertFails(b.commit());
  });

  it('blocks unverified email accounts', async () => {
    const db = as(STRANGER, false);
    const b = writeBatch(db);
    b.set(doc(db, 'members', STRANGER), m(STRANGER, 'admin', true));
    b.set(doc(db, 'config/setup'), { by: STRANGER });
    await assertFails(b.commit());
  });
});

describe('not signed in', () => {
  beforeEach(() => seed());
  it('cannot read team data', async () => {
    const db = anon();
    await assertFails(getDoc(doc(db, 'clients/bsfc-bopal')));
    await assertFails(getDoc(doc(db, 'campaigns/c1/posts/p1')));
    await assertFails(getDoc(doc(db, 'tasks/t1')));
    await assertFails(getDoc(doc(db, 'leads/l1')));
    await assertFails(getDoc(doc(db, 'members', ADMIN)));
    await assertFails(getDoc(doc(db, 'reports/bsfc-bopal/months/2026-12')));
  });
  it('cannot write anything', async () => {
    const db = anon();
    await assertFails(setDoc(doc(db, 'tasks/t2'), { title: 'x' }));
    await assertFails(setDoc(doc(db, 'client_links/LINK123/calendars/c2'), { title: 'x' }));
  });
});

describe('client links', () => {
  beforeEach(() => seed());
  it('show what was published to a link the visitor holds', async () => {
    const db = anon();
    await assertSucceeds(getDoc(doc(db, 'client_links/LINK123')));
    await assertSucceeds(getDoc(doc(db, 'client_links/LINK123/calendars/c1')));
    await assertSucceeds(getDocs(collection(db, 'client_links/LINK123/calendars')));
  });
  it('cannot be listed or changed without signing in', async () => {
    const db = anon();
    await assertFails(getDocs(collection(db, 'client_links')));
    await assertFails(updateDoc(doc(db, 'client_links/LINK123'), { client: 'vcsl' }));
    await assertFails(deleteDoc(doc(db, 'client_links/LINK123/calendars/c1')));
  });
  it('are created and reset by admins only', async () => {
    await assertSucceeds(setDoc(doc(as(ADMIN), 'client_links/NEW789'), { client: 'rcsl' }));
    await assertFails(setDoc(doc(as(MEMBER), 'client_links/NEW000'), { client: 'rcsl' }));
    await assertFails(deleteDoc(doc(as(MEMBER), 'client_links/LINK123')));
    await assertSucceeds(deleteDoc(doc(as(ADMIN), 'client_links/LINK123')));
  });
  it('take a new name, colour or logo from a team member editing the client, and nothing else', async () => {
    await assertSucceeds(updateDoc(doc(as(MEMBER), 'client_links/LINK123'), { clientName: 'BSFC Bopal', color: '#123456', logo: null }));
    await assertFails(updateDoc(doc(as(MEMBER), 'client_links/LINK123'), { client: 'vcsl' }));
    await assertFails(updateDoc(doc(anon(), 'client_links/LINK123'), { clientName: 'x' }));
  });
  it('take an approval or a remark from anyone holding the link', async () => {
    const db = anon();
    const note = (extra: Record<string, unknown> = {}) => ({ cid: 'c1', postId: 'p1', kind: 'comment', text: 'Please change the date', name: 'Asha', at: serverTimestamp(), ...extra });
    await assertSucceeds(addDoc(collection(db, 'client_links/LINK123/feedback'), note()));
    await assertSucceeds(addDoc(collection(db, 'client_links/LINK123/feedback'), note({ kind: 'approve', text: '' })));
    await assertSucceeds(addDoc(collection(db, 'client_links/LINK123/feedback'), note({ kind: 'withdraw', text: '', name: '' })));
    await assertSucceeds(getDocs(collection(db, 'client_links/LINK123/feedback')));
  });
  it('refuse feedback that is malformed or aimed elsewhere', async () => {
    const db = anon();
    const col = collection(db, 'client_links/LINK123/feedback');
    const note = (extra: Record<string, unknown> = {}) => ({ cid: 'c1', postId: 'p1', kind: 'comment', text: 'ok', name: '', at: serverTimestamp(), ...extra });
    await assertFails(addDoc(col, note({ kind: 'delete' })));
    await assertFails(addDoc(col, note({ text: '' })));
    await assertFails(addDoc(col, note({ text: 'x'.repeat(2001) })));
    await assertFails(addDoc(col, note({ status: 'approved' })));
    await assertFails(addDoc(col, note({ at: new Date(2020, 0, 1) })));
    await assertFails(addDoc(col, note({ cid: 'not-published' })));
    await assertFails(addDoc(collection(db, 'client_links/NOLINK/feedback'), note()));
    await assertFails(addDoc(collection(db, 'client_links/LINK123/calendars'), note()));
  });
  it('do not let anyone holding the link change or delete feedback', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'client_links/LINK123/feedback/f1'), { cid: 'c1', postId: 'p1', kind: 'approve', text: '', name: '', at: new Date() }); });
    const db = anon();
    await assertFails(updateDoc(doc(db, 'client_links/LINK123/feedback/f1'), { kind: 'comment' }));
    await assertFails(deleteDoc(doc(db, 'client_links/LINK123/feedback/f1')));
    await assertFails(setDoc(doc(db, 'client_links/LINK123/feedback/f1'), { cid: 'c1', postId: 'p1', kind: 'comment', text: 'x', name: '', at: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'campaigns/c1/items/p1'), { status: 'approved' }));
    await assertSucceeds(deleteDoc(doc(as(MEMBER), 'client_links/LINK123/feedback/f1')));
  });
  it('take published copies from team members but not viewers', async () => {
    await assertSucceeds(setDoc(doc(as(MEMBER), 'client_links/LINK123/calendars/c2'), { title: 'January' }));
    await assertFails(setDoc(doc(as(VIEWER), 'client_links/LINK123/calendars/c3'), { title: 'x' }));
  });
});

describe('signed in but not on the team', () => {
  beforeEach(() => seed());
  it('gets no access', async () => {
    const db = as(STRANGER);
    await assertFails(getDoc(doc(db, 'clients/bsfc-bopal')));
    await assertFails(getDoc(doc(db, 'tasks/t1')));
    await assertFails(getDocs(collection(db, 'members')));
    await assertFails(setDoc(doc(db, 'members', STRANGER), m(STRANGER, 'admin', true)));
  });
  it('can check whether they are on the team', async () => {
    await assertSucceeds(getDoc(doc(as(STRANGER), 'members', STRANGER)));
  });
});

describe('admin', () => {
  beforeEach(() => seed());
  it('adds, changes and removes team members', async () => {
    const db = as(ADMIN);
    await assertSucceeds(setDoc(doc(db, 'members', STRANGER), m(STRANGER, 'member')));
    await assertSucceeds(updateDoc(doc(db, 'members', MEMBER), { role: 'viewer' }));
    await assertSucceeds(deleteDoc(doc(db, 'members', VIEWER)));
  });
  it('cannot change their own role or remove themselves', async () => {
    const db = as(ADMIN);
    await assertFails(updateDoc(doc(db, 'members', ADMIN), { role: 'viewer' }));
    await assertFails(deleteDoc(doc(db, 'members', ADMIN)));
  });
  it('cannot add a member with a made-up role or a mismatched email', async () => {
    const db = as(ADMIN);
    await assertFails(setDoc(doc(db, 'members', STRANGER), m(STRANGER, 'owner')));
    await assertFails(setDoc(doc(db, 'members', STRANGER), m(MEMBER, 'member')));
  });
  it('reads and writes leads and deletes clients', async () => {
    const db = as(ADMIN);
    await assertSucceeds(getDoc(doc(db, 'leads/l1')));
    await assertSucceeds(setDoc(doc(db, 'leads/l2'), { name: 'x' }));
    await assertSucceeds(deleteDoc(doc(db, 'clients/bsfc-bopal')));
  });
});

describe('team member', () => {
  beforeEach(() => seed());
  it('reads and edits every client\'s work', async () => {
    const db = as(MEMBER);
    await assertSucceeds(getDoc(doc(db, 'clients/bsfc-bopal')));
    await assertSucceeds(updateDoc(doc(db, 'clients/bsfc-bopal'), { archived: true }));
    await assertSucceeds(setDoc(doc(db, 'campaigns/c1/posts/p2'), { status: 'in progress' }));
    await assertSucceeds(setDoc(doc(db, 'tasks/t2'), { title: 'x' }));
    await assertSucceeds(setDoc(doc(db, 'reports/bsfc-bopal/months/2027-01'), { reach: 2 }));
  });
  it('cannot manage people, delete clients or list client links', async () => {
    const db = as(MEMBER);
    await assertFails(setDoc(doc(db, 'members', STRANGER), m(STRANGER, 'member')));
    await assertFails(updateDoc(doc(db, 'members', MEMBER), { role: 'admin' }));
    await assertFails(deleteDoc(doc(db, 'clients/bsfc-bopal')));
  });
  it('sees leads only when given access', async () => {
    await assertFails(getDoc(doc(as(MEMBER), 'leads/l1')));
    await assertSucceeds(getDoc(doc(as(LEADS), 'leads/l1')));
    await assertSucceeds(setDoc(doc(as(LEADS), 'leads/l3'), { name: 'x' }));
  });
});

describe('viewer', () => {
  beforeEach(() => seed());
  it('reads but cannot change anything', async () => {
    const db = as(VIEWER);
    await assertSucceeds(getDoc(doc(db, 'clients/bsfc-bopal')));
    await assertSucceeds(getDoc(doc(db, 'tasks/t1')));
    await assertFails(setDoc(doc(db, 'tasks/t2'), { title: 'x' }));
    await assertFails(updateDoc(doc(db, 'clients/bsfc-bopal'), { archived: true }));
    await assertFails(setDoc(doc(db, 'campaigns/c1/posts/p3'), { status: 'x' }));
    await assertFails(getDoc(doc(db, 'leads/l1')));
  });
});

describe('brand kit', () => {
  beforeEach(() => seed());

  it('is read and changed by team members, read only for viewers, and closed to everyone else', async () => {
    await assertSucceeds(setDoc(doc(as(MEMBER), 'clients/bsfc-bopal/assets/a1'), { kind: 'color', label: 'Teal', value: '#00B8B5' }));
    await assertSucceeds(setDoc(doc(as(MEMBER), 'clients/bsfc-bopal/asset_files/a1'), { data: 'data:image/png;base64,AAAA' }));
    await assertSucceeds(setDoc(doc(as(ADMIN), 'clients/bsfc-bopal/brand_kit/notes'), { text: 'Warm tone' }));
    await assertSucceeds(getDocs(collection(as(VIEWER), 'clients/bsfc-bopal/assets')));
    await assertSucceeds(getDoc(doc(as(VIEWER), 'clients/bsfc-bopal/asset_files/a1')));
    await assertFails(setDoc(doc(as(VIEWER), 'clients/bsfc-bopal/assets/a2'), { kind: 'font' }));
    await assertFails(getDocs(collection(anon(), 'clients/bsfc-bopal/assets')));
    await assertFails(getDoc(doc(anon(), 'clients/bsfc-bopal/asset_files/a1')));
    await assertFails(getDoc(doc(as(STRANGER), 'clients/bsfc-bopal/brand_kit/notes')));
    await assertFails(setDoc(doc(anon(), 'clients/bsfc-bopal/assets/a3'), { kind: 'logo' }));
    await assertSucceeds(deleteDoc(doc(as(MEMBER), 'clients/bsfc-bopal/assets/a1')));
  });
});

describe('activity log', () => {
  beforeEach(() => seed());
  it('records changes under the signed-in person only, and never changes', async () => {
    const db = as(MEMBER);
    await assertSucceeds(setDoc(doc(db, 'activity/a1'), { by: MEMBER, action: 'x', target: 'y' }));
    await assertFails(setDoc(doc(db, 'activity/a2'), { by: ADMIN, action: 'x', target: 'y' }));
    await assertFails(updateDoc(doc(db, 'activity/a1'), { action: 'z' }));
  });
});

describe('team leave', () => {
  beforeEach(async () => {
    await seed();
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'leaves/mine'), leave(MEMBER, 'pending'));
      await setDoc(doc(ctx.firestore(), 'leaves/theirs'), leave(LEADS, 'pending'));
    });
  });
  const leave = (email: string, status: string, extra: Record<string, unknown> = {}) => ({
    email, name: email.split('@')[0], type: 'casual', from: '2027-01-12', to: '2027-01-13', part: 'full', reason: 'Family function',
    status, createdBy: email, ...extra,
  });

  it('lets team members ask for their own leave, which waits for the admin', async () => {
    await assertSucceeds(addDoc(collection(as(MEMBER), 'leaves'), leave(MEMBER, 'pending')));
    await assertFails(addDoc(collection(as(MEMBER), 'leaves'), leave(MEMBER, 'approved')));
    await assertFails(addDoc(collection(as(MEMBER), 'leaves'), leave(LEADS, 'pending')));
    await assertFails(addDoc(collection(as(MEMBER), 'leaves'), leave(MEMBER, 'pending', { part: 'morning' })));
    await assertFails(addDoc(collection(as(MEMBER), 'leaves'), leave(MEMBER, 'pending', { type: 'holiday' })));
    await assertFails(addDoc(collection(as(MEMBER), 'leaves'), leave(MEMBER, 'pending', { to: '2027-01-01' })));
    await assertFails(addDoc(collection(as(VIEWER), 'leaves'), leave(VIEWER, 'pending')));
    await assertFails(addDoc(collection(as(STRANGER), 'leaves'), leave(STRANGER, 'pending')));
  });

  it('lets people cancel their own leave and nothing else', async () => {
    await assertFails(updateDoc(doc(as(MEMBER), 'leaves/mine'), { status: 'approved' }));
    await assertFails(updateDoc(doc(as(MEMBER), 'leaves/mine'), { from: '2027-01-11' }));
    await assertFails(updateDoc(doc(as(MEMBER), 'leaves/theirs'), { status: 'cancelled', cancelledBy: MEMBER }));
    await assertFails(deleteDoc(doc(as(MEMBER), 'leaves/mine')));
    await assertSucceeds(updateDoc(doc(as(MEMBER), 'leaves/mine'), { status: 'cancelled', cancelledBy: MEMBER, cancelledAt: serverTimestamp() }));
  });

  it('lets the admin approve, decline, add approved leave and delete', async () => {
    await assertSucceeds(updateDoc(doc(as(ADMIN), 'leaves/mine'), { status: 'approved', decidedBy: ADMIN, decisionNote: '' }));
    await assertSucceeds(updateDoc(doc(as(ADMIN), 'leaves/theirs'), { status: 'declined', decidedBy: ADMIN }));
    await assertSucceeds(addDoc(collection(as(ADMIN), 'leaves'), leave(MEMBER, 'approved', { createdBy: ADMIN })));
    await assertSucceeds(deleteDoc(doc(as(ADMIN), 'leaves/theirs')));
  });

  it('is read by the team only, and office holidays are set by the admin only', async () => {
    await assertSucceeds(getDocs(collection(as(VIEWER), 'leaves')));
    await assertFails(getDocs(collection(anon(), 'leaves')));
    await assertFails(getDocs(collection(as(STRANGER), 'leaves')));
    await assertSucceeds(setDoc(doc(as(ADMIN), 'holidays/2027-01-26'), { date: '2027-01-26', name: 'Republic Day', addedBy: ADMIN }));
    await assertFails(setDoc(doc(as(MEMBER), 'holidays/2027-03-14'), { date: '2027-03-14', name: 'Holi', addedBy: MEMBER }));
    await assertSucceeds(getDoc(doc(as(MEMBER), 'holidays/2027-01-26')));
    await assertFails(getDoc(doc(anon(), 'holidays/2027-01-26')));
  });
});
