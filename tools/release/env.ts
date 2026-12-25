import { readFirebase } from '../../src/app/firebaseEnv.ts';

const EMULATOR = 'VITE_USE_FIREBASE_EMULATOR';

/** 배포용 빌드를 멈춰야 하는 까닭. 값은 담지 않고 변수 이름만 담는다. */
export function releaseProblems(source: Record<string, unknown>): string[] {
  const emulator = String(source[EMULATOR] ?? '').trim();
  const empty = [...readFirebase(source).missing, ...(emulator === '' ? [EMULATOR] : [])];
  return [...empty.map((name) => `${name} 값이 비어 있어요`), ...(emulator !== '' && emulator !== 'false' ? [`${EMULATOR}는 false여야 해요`] : [])];
}
