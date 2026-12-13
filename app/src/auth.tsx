import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { SIGN_IN_REQUIRED } from './config';
import { getMember, isSetupDone, type Member } from './data/members';

export type AuthState =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'noAccess'; user: User; setupDone: boolean }
  | { kind: 'ready'; user: User | null; member: Member }
  | { kind: 'error'; message: string };

interface AuthApi {
  state: AuthState;
  /** False while sign-in is switched off: the app is open and people pick who they are. */
  signInRequired: boolean;
  signIn: () => Promise<void>;
  signOutNow: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Open mode only: who is using the app on this browser. */
  workAs: (m: Member | null) => void;
}

const Ctx = createContext<AuthApi | null>(null);
const WORKING_AS = 'sis-hub-working-as';

/** Before sign-in is on, everyone has full access, as with today's hub. */
const openModeMember = (picked: Member | null): Member =>
  picked ? { ...picked, role: 'admin', leads: true } : { email: '', name: '', role: 'admin', leads: true, addedBy: '' };

function readPicked(): Member | null {
  try { return JSON.parse(localStorage.getItem(WORKING_AS) ?? 'null') as Member | null; } catch { return null; }
}

async function resolve(user: User | null): Promise<AuthState> {
  if (!user) return { kind: 'signedOut' };
  if (!user.email || !user.emailVerified) return { kind: 'error', message: 'This Google account has no verified email address.' };
  const member = await getMember(user.email);
  if (member) return { kind: 'ready', user, member };
  return { kind: 'noAccess', user, setupDone: await isSetupDone() };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(
    SIGN_IN_REQUIRED ? { kind: 'loading' } : { kind: 'ready', user: null, member: openModeMember(readPicked()) },
  );

  const load = useCallback(async (user: User | null) => {
    try {
      setState(await resolve(user));
    } catch (e) {
      setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }, []);

  useEffect(() => {
    if (!SIGN_IN_REQUIRED) return;
    return onAuthStateChanged(auth, (u) => void load(u));
  }, [load]);

  const api: AuthApi = {
    state,
    signInRequired: SIGN_IN_REQUIRED,
    signIn: async () => {
      try {
        await signInWithPopup(auth, googleProvider);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!/popup-closed-by-user|cancelled-popup-request/.test(msg)) setState({ kind: 'error', message: msg });
      }
    },
    signOutNow: async () => { await signOut(auth); },
    refresh: async () => { await load(auth.currentUser); },
    workAs: (m) => {
      if (m) localStorage.setItem(WORKING_AS, JSON.stringify(m)); else localStorage.removeItem(WORKING_AS);
      setState({ kind: 'ready', user: null, member: openModeMember(m) });
    },
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}

/** For pages inside the app. `me` is who changes are recorded against. */
export function useMember() {
  const { state } = useAuth();
  if (state.kind !== 'ready') throw new Error('Not signed in');
  return { user: state.user, member: state.member, me: state.member.email || 'not picked' };
}
