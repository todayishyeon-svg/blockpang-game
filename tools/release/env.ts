import { readFirebase } from '../../src/app/firebaseEnv.ts';

const EMULATOR = 'VITE_USE_FIREBASE_EMULATOR';

/** 배포용 빌드를 멈춰야 하는 까닭. 값은 담지 않고 변수 이름만 담는다. */
export function releaseProblems(source: Record<string, unknown>): string[] {
  const emulator = String(source[EMULATOR] ?? '').trim();
  const empty = [...readFirebase(source).missing, ...(emulator === '' ? [EMULATOR] : [])];
  // 에뮬레이터용 값을 Vercel에 잘못 넣은 때. demo-로 시작하는 이름은 실제 프로젝트에 쓸 수 없다.
  const demo = [...(String(source.VITE_FIREBASE_API_KEY ?? '').trim() === 'demo-key' ? ['VITE_FIREBASE_API_KEY'] : []), ...(String(source.VITE_FIREBASE_PROJECT_ID ?? '').trim().startsWith('demo-') ? ['VITE_FIREBASE_PROJECT_ID'] : [])];
  return [...empty.map((name) => `${name} 값이 비어 있어요`), ...demo.map((name) => `${name}에 에뮬레이터용 값이 들어 있어요`), ...(emulator !== '' && emulator !== 'false' ? [`${EMULATOR}는 false여야 해요`] : [])];
}
