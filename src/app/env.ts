const FIREBASE_KEYS = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
} as const;
type FirebaseConfig = Record<keyof typeof FIREBASE_KEYS, string>;

/** 에뮬레이터에서는 .env에 실제 값이 있어도 쓰지 않는다. 실제 프로젝트를 건드리지 않게 하려는 것이다. */
const EMULATOR_CONFIG: FirebaseConfig = { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-block-pang', messagingSenderId: 'demo', appId: 'demo' };

/** missing에는 비어 있는 변수의 이름만 담는다. 값은 화면이나 로그에 내보내지 않는다. */
export function readEnv(source: Record<string, unknown>) {
  if (source.VITE_USE_FIREBASE_EMULATOR === 'true') return { useEmulator: true, firebase: EMULATOR_CONFIG, missing: [] as string[] };
  const valueOf = (name: string) => String(source[name] ?? '').trim();
  const firebase = Object.fromEntries(Object.entries(FIREBASE_KEYS).map(([key, name]) => [key, valueOf(name)])) as FirebaseConfig;
  return { useEmulator: false, firebase, missing: Object.values(FIREBASE_KEYS).filter((name) => !valueOf(name)) as string[] };
}

/** 포트는 firebase.json과 같아야 한다. */
export const env = { ...readEnv(import.meta.env), ports: { auth: 9099, firestore: 8080 } };
