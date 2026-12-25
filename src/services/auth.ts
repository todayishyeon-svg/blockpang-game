import type { User as FirebaseUser } from 'firebase/auth';
import { deleteUser, onAuthStateChanged, signInAnonymously, signOut } from 'firebase/auth';
import type { Notice } from './errors';
import { describeError, TIMEOUT_MS, TimeoutError, withTimeout } from './errors';
import { auth } from './firebase';
import { clearLocal } from './local';

export interface User { uid: string; guest: boolean }
export interface AuthState {
  /** 로그인한 적이 있는지 아직 모르면 checking */
  status: 'checking' | 'in' | 'out';
  user: User | null;
  /** 이 창에서 로그아웃했거나 계정을 지웠다. 보던 주소로 되돌리지 않는다. */
  left: boolean;
  /** 확인이 너무 오래 걸릴 때의 안내 */
  notice: Notice | null;
}

let state: AuthState = { status: 'checking', user: null, left: false, notice: null };
const listeners = new Set<() => void>();

export const getAuthState = () => state;
export function subscribeAuth(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
function publish(next: AuthState) {
  state = next;
  listeners.forEach((notify) => notify());
}

const toUser = ({ uid, isAnonymous }: FirebaseUser): User => ({ uid, guest: isAnonymous });

/** 로그인 상태를 듣기 시작한다. 돌려준 함수로 해제한다. */
export function watchAuth(): () => void {
  const timer = setTimeout(() => {
    if (state.status === 'checking') publish({ ...state, notice: describeError(new TimeoutError(), 'read') });
  }, TIMEOUT_MS);
  const off = onAuthStateChanged(auth, (user) => {
    clearTimeout(timer);
    publish(user ? { status: 'in', user: toUser(user), left: false, notice: null } : { status: 'out', user: null, left: state.left || state.user !== null, notice: null });
  });
  return () => {
    clearTimeout(timer);
    off();
  };
}

let starting: Promise<unknown> | null = null;
/** 게스트 계정을 만든다. 버튼을 눌렀을 때만 부른다. 답을 기다리는 동안 다시 눌러도 계정은 하나만 만든다. */
export async function startAsGuest(): Promise<void> {
  starting ??= signInAnonymously(auth).finally(() => { starting = null; });
  await withTimeout(starting);
}

/** 게스트는 다시 로그인할 수 없으므로 이 기기의 기록도 지운다. Google 계정의 미전송 기록은 남겨 둔다. */
export async function leave(): Promise<void> {
  const { user } = state;
  await withTimeout(signOut(auth));
  if (user?.guest) clearLocal(user.uid);
}

/** 로그인 계정을 지운다. 끝나면 로그아웃된다. */
export async function deleteAccount(): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await deleteUser(user);
  } catch (error) {
    // 로그인한 지 오래되면 다시 로그인해야 지울 수 있는데, 게스트는 그럴 방법이 없다. 기록은 이미 지웠으니 로그아웃한다.
    if (!user.isAnonymous || (error as { code?: string }).code !== 'auth/requires-recent-login') throw error;
    await signOut(auth);
  }
}
