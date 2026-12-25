import { describe, expect, it } from 'vitest';
import { readEnv } from '../src/app/env';

const full = {
  VITE_FIREBASE_API_KEY: 'a', VITE_FIREBASE_AUTH_DOMAIN: 'b', VITE_FIREBASE_PROJECT_ID: 'real-project',
  VITE_FIREBASE_MESSAGING_SENDER_ID: 'c', VITE_FIREBASE_APP_ID: 'd',
};

describe('환경 변수', () => {
  it('에뮬레이터를 쓰면 나머지가 비어 있어도 통과한다', () => {
    expect(readEnv({ VITE_USE_FIREBASE_EMULATOR: 'true' })).toMatchObject({ useEmulator: true, missing: [] });
  });

  it('에뮬레이터를 쓰면 실제 프로젝트 값이 있어도 demo-block-pang에 연결한다', () => {
    expect(readEnv({ ...full, VITE_USE_FIREBASE_EMULATOR: 'true' }).firebase.projectId).toBe('demo-block-pang');
  });

  it('에뮬레이터를 쓰지 않으면 빈 변수의 이름만 알려 준다', () => {
    const { missing } = readEnv({ ...full, VITE_USE_FIREBASE_EMULATOR: 'false', VITE_FIREBASE_API_KEY: ' ', VITE_FIREBASE_APP_ID: undefined });
    expect(missing).toEqual(['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_APP_ID']);
  });

  it('값이 모두 있으면 그 값을 쓴다', () => {
    expect(readEnv(full)).toMatchObject({ useEmulator: false, missing: [], firebase: { projectId: 'real-project', appId: 'd' } });
  });
});
