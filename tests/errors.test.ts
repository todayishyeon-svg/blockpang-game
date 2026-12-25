import { afterEach, expect, it, vi } from 'vitest';
import { describeError } from '../src/services/errors';
import { fakeStorage } from './save.helpers';

vi.stubGlobal('localStorage', fakeStorage());
afterEach(() => vi.restoreAllMocks());

const LOGIN = '로그인이 풀렸어요. 다시 로그인해 주세요';
const SAVED = '이 기기에 저장했어요. 연결되면 서버에도 저장할게요';
const READ = '기록을 불러오지 못했어요. 다시 시도해 주세요';
const BUSY = '지금 이용자가 많아요. 기록은 이 기기에 저장했어요';

it.each([
  ['permission-denied', 'permission-denied', LOGIN, LOGIN, false],
  ['unauthenticated', 'unauthenticated', LOGIN, LOGIN, false],
  ['unavailable', 'unavailable', SAVED, READ, true],
  ['resource-exhausted', 'resource-exhausted', BUSY, BUSY, true],
  ['timeout', 'timeout', SAVED, READ, true],
  ['deadline-exceeded', 'timeout', SAVED, READ, true],
  ['firestore/unavailable', 'unavailable', SAVED, READ, true],
  ['처음 보는 코드', 'unknown', SAVED, READ, true],
])('%s → %s', (code, kind, save, read, retryable) => {
  const error = Object.assign(new Error('비밀 내용'), { code });
  expect(describeError(error, 'save')).toEqual({ kind, message: save, retryable });
  expect(describeError(error, 'read')).toEqual({ kind, message: read, retryable });
});

it.each([null, undefined, '글자', new Error('비밀 내용'), {}])('오류 모양이 달라도 안내한다: %s', (error) => {
  expect(describeError(error, 'read')).toEqual({ kind: 'unknown', message: READ, retryable: true });
});

it.each([
  ['auth/network-request-failed', 'start', 'unavailable', '시작하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요', true],
  ['auth/user-disabled', 'start', 'permission-denied', '시작하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요', true],
  ['auth/internal-error', 'signOut', 'unknown', '로그아웃하지 못했어요. 다시 시도해 주세요', true],
  ['unavailable', 'erase', 'unavailable', '기록을 다 지우지 못했어요. 다시 시도해 주세요', true],
  ['auth/requires-recent-login', 'erase', 'unauthenticated', LOGIN, false],
] as const)('계정 오류: %s, %s', (code, action, kind, message, retryable) => {
  expect(describeError(Object.assign(new Error('비밀 내용'), { code }), action)).toEqual({ kind, message, retryable });
});
