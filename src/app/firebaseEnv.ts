const FIREBASE_KEYS = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
} as const;
export type FirebaseConfig = Record<keyof typeof FIREBASE_KEYS, string>;

/** missing에는 비어 있는 변수의 이름만 담는다. 값은 화면이나 로그에 내보내지 않는다. */
export function readFirebase(source: Record<string, unknown>) {
  const valueOf = (name: string) => String(source[name] ?? '').trim();
  const firebase = Object.fromEntries(Object.entries(FIREBASE_KEYS).map(([key, name]) => [key, valueOf(name)])) as FirebaseConfig;
  return { firebase, missing: Object.values(FIREBASE_KEYS).filter((name) => !valueOf(name)) as string[] };
}
