import { collection, deleteDoc, doc, getDoc, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, writeBatch, type Timestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { logActivity } from './activity';

export type Role = 'admin' | 'member' | 'viewer';
export const ROLES: { value: Role; label: string; help: string }[] = [
  { value: 'admin', label: 'Admin', help: 'Everything, including people, roles and client links' },
  { value: 'member', label: 'Team member', help: 'Create and edit work for every client' },
  { value: 'viewer', label: 'Viewer', help: 'Read only' },
];
export const roleLabel = (r: Role) => ROLES.find((x) => x.value === r)?.label ?? r;

export interface Member {
  email: string;
  name: string;
  role: Role;
  /** Leads hold contact details, so only admins and people given this can see them. */
  leads: boolean;
  addedBy: string;
  addedAt?: Timestamp | null;
}

/** Members are stored by lower-case email, so an admin can add someone before their first sign-in. */
export const memberId = (email: string) => email.trim().toLowerCase();

const membersCol = collection(db, 'members');
const setupDoc = doc(db, 'config', 'setup');

export async function getMember(email: string): Promise<Member | null> {
  const snap = await getDoc(doc(membersCol, memberId(email)));
  return snap.exists() ? (snap.data() as Member) : null;
}

export async function isSetupDone(): Promise<boolean> {
  return (await getDoc(setupDoc)).exists();
}

/** The very first person to sign in becomes admin. Works once: the setup record blocks it after that. */
export async function claimFirstAdmin(email: string, name: string) {
  const id = memberId(email);
  const batch = writeBatch(db);
  batch.set(doc(membersCol, id), { email: id, name, role: 'admin', leads: true, addedBy: id, addedAt: serverTimestamp() });
  batch.set(setupDoc, { by: id, at: serverTimestamp() });
  await batch.commit();
  await logActivity(id, 'set up the hub as first admin', id);
}

export function watchMembers(onChange: (m: Member[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    query(membersCol, orderBy('name')),
    (snap) => onChange(snap.docs.map((d) => d.data() as Member)),
    onError,
  );
}

export async function addMember(by: string, input: { email: string; name: string; role: Role; leads: boolean }) {
  const id = memberId(input.email);
  const ref = doc(membersCol, id);
  if ((await getDoc(ref)).exists()) throw new Error('That person already has access.');
  await setDoc(ref, { email: id, name: input.name.trim(), role: input.role, leads: input.role === 'admin' || input.leads, addedBy: by, addedAt: serverTimestamp() });
  await logActivity(by, 'added a team member', id);
}

export async function updateMember(by: string, email: string, patch: Partial<Pick<Member, 'role' | 'leads' | 'name'>>) {
  await updateDoc(doc(membersCol, memberId(email)), { ...patch, updatedBy: by, updatedAt: serverTimestamp() });
  await logActivity(by, 'changed a team member', memberId(email));
}

export async function removeMember(by: string, email: string) {
  await deleteDoc(doc(membersCol, memberId(email)));
  await logActivity(by, 'removed a team member', memberId(email));
}
