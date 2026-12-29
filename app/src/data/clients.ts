import type { ClientMeta } from './metaPull';
import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { logActivity } from './activity';
import { deleteBrandKit } from './brandKit';

export interface LegacyCalendar { name: string; desc: string; url: string; status: string }

export interface ClientInput {
  id: string;
  name: string;
  brand: string;
  location: string;
  platforms: string;
  color: string;
  /** A small picture of the client's logo, kept as a data address. */
  logo?: string | null;
  /** The client's WhatsApp number for approval reminders, as typed. Team only: it never goes on the client link. */
  whatsapp?: string | null;
  /** The client's Facebook Page and Instagram account, for Pull from Meta. Team only: it never goes on the client link. */
  meta?: ClientMeta | null;
  archived: boolean;
  legacyCalendars: LegacyCalendar[];
}

export type Client = ClientInput & { linkId?: string | null };

const clientsCol = collection(db, 'clients');

export function watchClients(onChange: (clients: Client[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    query(clientsCol, orderBy('name')),
    (snap) => onChange(snap.docs.map((d) => ({ ...(d.data() as ClientInput), id: d.id }))),
    onError,
  );
}

/** Writes the client list taken from today's hub. Admins only; used once. */
export async function loadClientList(by: string, clients: ClientInput[]) {
  const batch = writeBatch(db);
  for (const c of clients) {
    batch.set(doc(clientsCol, c.id), { ...c, createdBy: by, createdAt: serverTimestamp() });
  }
  await batch.commit();
  await logActivity(by, 'loaded the client list', `${clients.length} clients`);
}

export async function setArchived(by: string, id: string, archived: boolean) {
  await updateDoc(doc(clientsCol, id), { archived, updatedBy: by, updatedAt: serverTimestamp() });
  await logActivity(by, archived ? 'archived a client' : 'restored a client', id);
}

export type ClientDetails = Pick<ClientInput, 'name' | 'brand' | 'location' | 'platforms' | 'color' | 'logo' | 'whatsapp'>;
export const CLIENT_COLORS = ['#F15A40', '#00B8B5', '#FFC107', '#0D1B3D', '#2EC4A9', '#7B61FF', '#E84393', '#3A86FF', '#8D6E63', '#6B7A99'];
const clientSlug = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/** Adds a client. Its id comes from the name, like the existing ones (green-sapio). */
export async function createClient(by: string, d: ClientDetails) {
  const name = d.name.trim();
  if (!name) throw new Error('Enter the client\'s name.');
  const base = clientSlug(name) || 'client';
  let id = base;
  for (let n = 2; (await getDoc(doc(clientsCol, id))).exists(); n++) id = `${base}-${n}`;
  await setDoc(doc(clientsCol, id), {
    id, name, brand: d.brand.trim(), location: d.location.trim(), platforms: d.platforms.trim(), color: d.color || CLIENT_COLORS[0], logo: d.logo ?? null, whatsapp: d.whatsapp?.trim() || null,
    archived: false, legacyCalendars: [], createdBy: by, createdAt: serverTimestamp(),
  });
  await logActivity(by, 'added a client', id);
  return id;
}

export async function updateClient(by: string, id: string, d: ClientDetails) {
  if (!d.name.trim()) throw new Error('Enter the client\'s name.');
  await updateDoc(doc(clientsCol, id), { name: d.name.trim(), brand: d.brand.trim(), location: d.location.trim(), platforms: d.platforms.trim(), color: d.color, logo: d.logo ?? null, whatsapp: d.whatsapp?.trim() || null, updatedBy: by, updatedAt: serverTimestamp() });
  // The client link shows the name, colour and logo too, so keep it in step.
  const linkId = (await getDoc(doc(clientsCol, id))).data()?.linkId as string | undefined;
  if (linkId) await updateDoc(doc(db, 'client_links', linkId), { clientName: d.name.trim(), color: d.color, logo: d.logo ?? null });
  await logActivity(by, 'changed a client', id);
}

/** Removes a client for good. Only allowed once its calendars are gone, so no posts are lost by accident. */
export async function deleteClient(by: string, id: string) {
  const cals = await getDocs(query(collection(db, 'campaigns'), where('client', '==', id)));
  if (!cals.empty) throw new Error(`This client still has ${cals.size} calendar${cals.size === 1 ? '' : 's'}. Remove them first, or archive the client instead.`);
  const c = await getDoc(doc(clientsCol, id));
  const linkId = c.data()?.linkId as string | undefined;
  if (linkId) {
    const shared = await getDocs(collection(db, 'client_links', linkId, 'reports'));
    for (const d of shared.docs) await deleteDoc(d.ref);
    for (const d of (await getDocs(collection(db, 'client_links', linkId, 'report_reels'))).docs) await deleteDoc(d.ref);
    await deleteDoc(doc(db, 'client_links', linkId));
  }
  await deleteBrandKit(id);
  await deleteDoc(doc(clientsCol, id));
  await logActivity(by, 'removed a client', id);
}
