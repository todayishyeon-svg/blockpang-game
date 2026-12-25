import type { FirebaseConfig } from './firebaseEnv';
import { readFirebase } from './firebaseEnv';

/**
 * 에뮬레이터에서는 .env에 실제 값이 있어도 쓰지 않는다. 실제 프로젝트를 건드리지 않게 하려는 것이다.
 * 빌드할 때 이 조건이 false로 정해지면 에뮬레이터 쪽 코드가 배포 파일에서 통째로 빠진다. 그래서 변수에 옮겨 담지 않고 그대로 비교한다.
 * 포트는 firebase.json과 같아야 한다.
 */
export const env = import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true'
  ? {
    firebase: { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-block-pang', messagingSenderId: 'demo', appId: 'demo' } satisfies FirebaseConfig,
    missing: [] as string[],
    emulator: { host: '127.0.0.1', auth: 9099, firestore: 8080 },
  }
  : { ...readFirebase(import.meta.env), emulator: null };
