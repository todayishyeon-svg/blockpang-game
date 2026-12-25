import { afterEach, expect, it, vi } from 'vitest';
import { releaseProblems } from '../tools/release/env';

const full = {
  VITE_FIREBASE_API_KEY: 'a', VITE_FIREBASE_AUTH_DOMAIN: 'b', VITE_FIREBASE_PROJECT_ID: 'real-project',
  VITE_FIREBASE_MESSAGING_SENDER_ID: 'c', VITE_FIREBASE_APP_ID: 'd',
};
/** 실제 .env가 있어도 결과가 같게 여섯 변수를 모두 정해 놓고 읽는다. */
async function read(source: Record<string, string>) {
  for (const name of [...Object.keys(full), 'VITE_USE_FIREBASE_EMULATOR']) vi.stubEnv(name, source[name] ?? '');
  vi.resetModules();
  return (await import('../src/app/env')).env;
}
afterEach(() => vi.unstubAllEnvs());

it('에뮬레이터를 쓰면 나머지가 비어 있어도 통과한다', async () => {
  expect(await read({ VITE_USE_FIREBASE_EMULATOR: 'true' })).toMatchObject({ missing: [], emulator: { auth: 9099, firestore: 8080 } });
});

it('에뮬레이터를 쓰면 실제 프로젝트 값이 있어도 demo-block-pang에 연결한다', async () => {
  expect((await read({ ...full, VITE_USE_FIREBASE_EMULATOR: 'true' })).firebase).toMatchObject({ projectId: 'demo-block-pang', apiKey: 'demo-key' });
});

it('에뮬레이터를 쓰지 않으면 빈 변수의 이름만 알려 준다', async () => {
  const { missing, emulator } = await read({ ...full, VITE_USE_FIREBASE_EMULATOR: 'false', VITE_FIREBASE_API_KEY: ' ', VITE_FIREBASE_APP_ID: '' });
  expect([missing, emulator]).toEqual([['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_APP_ID'], null]);
});

it('값이 모두 있으면 그 값을 쓴다', async () => {
  expect(await read(full)).toMatchObject({ emulator: null, missing: [], firebase: { projectId: 'real-project', appId: 'd' } });
});

it('배포용 빌드는 빈 값이 있거나 에뮬레이터 값이 false가 아니면 멈추고, 이름만 알려 준다', () => {
  expect(releaseProblems({ ...full, VITE_USE_FIREBASE_EMULATOR: 'false' })).toEqual([]);
  expect(releaseProblems({ ...full, VITE_FIREBASE_APP_ID: ' ', VITE_USE_FIREBASE_EMULATOR: 'false' })).toEqual(['VITE_FIREBASE_APP_ID 값이 비어 있어요']);
  for (const value of ['true', 'TRUE', '0', 'no']) expect(releaseProblems({ ...full, VITE_USE_FIREBASE_EMULATOR: value })).toEqual(['VITE_USE_FIREBASE_EMULATOR는 false여야 해요']);
  expect(releaseProblems({ ...full, VITE_FIREBASE_API_KEY: 'demo-key', VITE_FIREBASE_PROJECT_ID: 'demo-block-pang', VITE_USE_FIREBASE_EMULATOR: 'false' })).toEqual(['VITE_FIREBASE_API_KEY에 에뮬레이터용 값이 들어 있어요', 'VITE_FIREBASE_PROJECT_ID에 에뮬레이터용 값이 들어 있어요']);
  expect(releaseProblems(full)).toEqual(['VITE_USE_FIREBASE_EMULATOR 값이 비어 있어요']);
  expect(releaseProblems({}).length).toBe(6);
  expect(releaseProblems({ ...full, VITE_FIREBASE_API_KEY: '', VITE_FIREBASE_PROJECT_ID: '비밀값' }).join()).not.toContain('비밀값');
});
