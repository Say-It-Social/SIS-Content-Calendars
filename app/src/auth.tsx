import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { getMember, isSetupDone, type Member } from './data/members';

export type AuthState =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'noAccess'; user: User; setupDone: boolean }
  | { kind: 'ready'; user: User; member: Member }
  | { kind: 'error'; message: string };

interface AuthApi {
  state: AuthState;
  signIn: () => Promise<void>;
  signOutNow: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthApi | null>(null);

async function resolve(user: User | null): Promise<AuthState> {
  if (!user) return { kind: 'signedOut' };
  if (!user.email || !user.emailVerified) return { kind: 'error', message: 'This Google account has no verified email address.' };
  const member = await getMember(user.email);
  if (member) return { kind: 'ready', user, member };
  return { kind: 'noAccess', user, setupDone: await isSetupDone() };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ kind: 'loading' });

  const load = useCallback(async (user: User | null) => {
    try {
      setState(await resolve(user));
    } catch (e) {
      setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }, []);

  useEffect(() => onAuthStateChanged(auth, (u) => void load(u)), [load]);

  const api: AuthApi = {
    state,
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
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}

/** For pages inside the signed-in area. */
export function useMember() {
  const { state } = useAuth();
  if (state.kind !== 'ready') throw new Error('Not signed in');
  return { user: state.user, member: state.member, me: state.member.email };
}
