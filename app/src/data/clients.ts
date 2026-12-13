import { collection, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { logActivity } from './activity';

export interface LegacyCalendar { name: string; desc: string; url: string; status: string }

export interface ClientInput {
  id: string;
  name: string;
  brand: string;
  location: string;
  platforms: string;
  color: string;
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
