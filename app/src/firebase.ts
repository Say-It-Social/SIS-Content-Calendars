import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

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
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
