import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { logActivity } from './activity';
import type { TopReel } from './reports';

/** Which Facebook Page and Instagram account are this client's, as Meta names them. Team only: never on the client link. */
export interface ClientMeta { pageId: string | null; pageName: string | null; igId: string | null; igUsername: string | null }
export type MetaAccount = ClientMeta;

/** What the hub's Meta function sends back for one platform and month: boxes to fill, and why some stay empty. */
export interface MetaPull {
  fields: Record<string, number>;
  text: Record<string, string>;
  reels: TopReel[];
  empty: Record<string, string>;
  notes: string[];
}

async function signInToken() {
  const u = auth.currentUser;
  if (u) return u.getIdToken();
  // Local test copies run without sign-in and talk to a made-up Meta.
  if (import.meta.env.DEV && import.meta.env.VITE_META_TEST) return 'local-test';
  throw new Error('Sign in to the hub first.');
}

async function call<T>(params: Record<string, string>): Promise<T> {
  const res = await fetch(`/api/meta?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${await signInToken()}` } });
  const j = await res.json().catch(() => ({ error: `The hub's Meta link didn't answer (${res.status}).` }));
  if (!res.ok) throw new Error((j as { error?: string }).error || `Meta pull failed (${res.status}).`);
  return j as T;
}

export const listMetaAccounts = () => call<{ accounts: MetaAccount[] }>({ action: 'accounts' }).then((j) => j.accounts);

export function pullFromMeta(meta: ClientMeta, month: string, p: 'ig' | 'fb') {
  return call<MetaPull>(p === 'ig' ? { action: 'pull', p, ig: meta.igId ?? '', month } : { action: 'pull', p, page: meta.pageId ?? '', month });
}

export async function saveClientMeta(by: string, cid: string, meta: ClientMeta | null) {
  await updateDoc(doc(db, 'clients', cid), { meta, updatedBy: by, updatedAt: serverTimestamp() });
  await logActivity(by, meta ? 'linked a client to its Meta accounts' : 'unlinked a client from Meta', cid);
}

/** A Reel cover from Meta, as a picture file the form can shrink like any other. */
export async function picFile(dataUrl: string) {
  const blob = await (await fetch(dataUrl)).blob();
  return new File([blob], 'reel.jpg', { type: blob.type || 'image/jpeg' });
}
