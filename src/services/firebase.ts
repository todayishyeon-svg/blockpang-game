import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { env } from '../app/env';

const app = initializeApp(env.firebase);
export const auth = getAuth(app);
export const db = getFirestore(app);

// 포트는 firebase.json과 같아야 한다.
if (env.useEmulator) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
