import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

/** Records who changed what. Failures here never block the change itself. */
export async function logActivity(by: string, action: string, target: string) {
  try {
    await addDoc(collection(db, 'activity'), { by, action, target, at: serverTimestamp() });
  } catch (e) {
    console.warn('Could not write activity log', e);
  }
}
