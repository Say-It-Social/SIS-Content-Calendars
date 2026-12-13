import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

// The web config is public by design: access is controlled by sign-in and the database rules.
const app = initializeApp({
  apiKey: 'AIzaSyB54GIV9wfMaHqBs5Hy9Cy10Gu9kCqG33U',
  authDomain: 'sayitsocial-calendar.firebaseapp.com',
  projectId: 'sayitsocial-calendar',
  storageBucket: 'sayitsocial-calendar.firebasestorage.app',
  messagingSenderId: '232081824561',
  appId: '1:232081824561:web:0131d5e91d96ce8ea9ae10',
});

export const auth = getAuth(app);
export const db = getFirestore(app);
// For local testing only: `VITE_FIRESTORE_EMULATOR=127.0.0.1:8080 npm run dev` uses a local database.
const emu = import.meta.env.DEV ? (import.meta.env.VITE_FIRESTORE_EMULATOR as string | undefined) : undefined;
if (emu) { const [h, p] = emu.split(':'); connectFirestoreEmulator(db, h!, Number(p)); }

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
