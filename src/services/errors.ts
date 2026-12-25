import { canPersist } from './local';

/** 서버가 답하지 않을 때 기다리는 시간 */
export const TIMEOUT_MS = 8000;

export type ErrorKind = 'permission-denied' | 'unauthenticated' | 'unavailable' | 'resource-exhausted' | 'timeout' | 'unknown';
export interface Notice {
  kind: ErrorKind;
  /** 화면에 그대로 보여 줄 문장 */
  message: string;
  /** 그대로 다시 시도해 볼 만한지. 로그인 문제는 다시 로그인해야 한다. */
  retryable: boolean;
}

export class TimeoutError extends Error {
  readonly code = 'timeout';
}

/** 8초까지만 기다린다. 요청을 취소하지는 못하므로 늦게 끝날 수 있다. */
export function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError()), TIMEOUT_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export const codeOf = (error: unknown) => (typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '');

/** 로그인 창이 끝난 까닭. closed는 사용자가 닫은 것이라 알리지 않는다. */
export function popupFailure(error: unknown): 'closed' | 'blocked' | 'failed' {
  const code = codeOf(error);
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'closed';
  return code === 'auth/popup-blocked' ? 'blocked' : 'failed';
}
/** Google 계정을 지우기 전에 다시 로그인해야 하는지 */
export const needsLogin = (error: unknown) => codeOf(error) === 'auth/requires-recent-login';

const KINDS: Record<string, ErrorKind> = {
  'permission-denied': 'permission-denied', unauthenticated: 'unauthenticated', unavailable: 'unavailable',
  'resource-exhausted': 'resource-exhausted', timeout: 'timeout', 'deadline-exceeded': 'timeout',
  'auth/network-request-failed': 'unavailable', 'auth/too-many-requests': 'resource-exhausted', 'auth/requires-recent-login': 'unauthenticated',
  'auth/user-token-expired': 'unauthenticated', 'auth/user-disabled': 'permission-denied',
};

const LOGIN = '로그인이 풀렸어요. 다시 로그인해 주세요';
const BUSY = '지금 이용자가 많아요. 기록은 이 기기에 저장했어요';
const SAVED_HERE = '이 기기에 저장했어요. 연결되면 서버에도 저장할게요';
export const READ_FAILED = '기록을 불러오지 못했어요. 다시 시도해 주세요';
export const BUY_FAILED = '구매하지 못했어요. 코인은 그대로예요';
export const BUY_UNKNOWN = '구매했는지 확인하지 못했어요. 인터넷 연결을 살펴보고 다시 확인해 주세요';
export const REPORT_FAILED = '신고하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요';
/** 브라우저 저장소도 막혔을 때. 이 기기에 저장했다고 말할 수 없다. */
const NOT_SAVED = '기록을 저장하지 못했어요. 창을 닫지 말고 다시 시도해 주세요';

/** 계정을 만들거나 지우는 일. 게임 기록의 저장과 상관없어서 문장이 하나씩이다. */
const ACCOUNT_FAILED = {
  start: '시작하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요',
  signOut: '로그아웃하지 못했어요. 다시 시도해 주세요',
  erase: '기록을 다 지우지 못했어요. 다시 시도해 주세요',
  login: '로그인하지 못했어요. 같은 Google 계정으로 다시 시도해 주세요',
  link: '연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요',
  compare: '기존 기록을 불러오지 못했어요. 다시 시도해 주세요',
  merge: '다 합치지 못했어요. 기록은 그대로 있으니 다시 시도해 주세요',
};

/** 오류를 화면 문장으로 바꾼다. 원래 오류 내용은 밖으로 내보내지 않는다. savedHere는 이 기기에 기록이 남아 있는지. */
export function describeError(error: unknown, action: 'read' | 'save' | keyof typeof ACCOUNT_FAILED, savedHere = canPersist()): Notice {
  const kind = KINDS[codeOf(error).replace(/^firestore\//, '')] ?? 'unknown';
  if (action !== 'read' && action !== 'save' && action !== 'erase') return { kind, message: ACCOUNT_FAILED[action], retryable: true };
  if (kind === 'permission-denied' || kind === 'unauthenticated') return { kind, message: LOGIN, retryable: false };
  if (action === 'erase') return { kind, message: ACCOUNT_FAILED.erase, retryable: true };
  if (action === 'read') return { kind, message: kind === 'resource-exhausted' && savedHere ? BUSY : READ_FAILED, retryable: true };
  if (!savedHere) return { kind, message: NOT_SAVED, retryable: true };
  return { kind, message: kind === 'resource-exhausted' ? BUSY : SAVED_HERE, retryable: true };
}
