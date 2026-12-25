import type { AuthProvider, User as FirebaseUser } from 'firebase/auth';
import {
  deleteUser, GoogleAuthProvider, linkWithPopup, onAuthStateChanged, reauthenticateWithPopup, signInAnonymously, signInWithPopup, signOut, updateCurrentUser,
} from 'firebase/auth';
import type { Notice } from './errors';
import { codeOf, describeError, TIMEOUT_MS, TimeoutError, withTimeout } from './errors';
import { auth } from './firebase';
import { clearLocal } from './local';
import { adoptPending } from './pending';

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

/** 게스트를 지우고 기존 계정으로 바꾸는 중. 그사이의 로그아웃은 화면에 알리지 않는다. */
let switching = false;
function hear(user: FirebaseUser | null) {
  if (!user && (switching || auth.currentUser)) return;
  // 끊긴 합치기가 있으면 세이브를 읽기 전에 이 계정으로 옮긴다.
  if (user) adoptPending(user.uid, user.isAnonymous);
  publish(user ? { status: 'in', user: toUser(user), left: false, notice: null } : { status: 'out', user: null, left: state.left || state.user !== null, notice: null });
}

/** 로그인 상태를 듣기 시작한다. 돌려준 함수로 해제한다. */
export function watchAuth(): () => void {
  const timer = setTimeout(() => {
    if (state.status === 'checking') publish({ ...state, notice: describeError(new TimeoutError(), 'read') });
  }, TIMEOUT_MS);
  const off = onAuthStateChanged(auth, (user) => {
    clearTimeout(timer);
    hear(user);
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

/** 이메일, 이름, 사진은 쓰지도 저장하지도 않는다. */
export function googleProvider(): AuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

/** 로그인 창은 버튼을 누른 즉시 열어야 한다. 아래 함수들을 부르기 전에 다른 일을 기다리지 않는다. */
export async function startWithGoogle(): Promise<void> {
  await signInWithPopup(auth, googleProvider());
}

/** 게스트를 Google 계정에 연결한다. uid는 그대로다. */
export async function linkGoogle(): Promise<void> {
  const { user } = await linkWithPopup(auth.currentUser!, googleProvider());
  // 새 토큰이 있어야 보안 규칙이 Google 계정으로 본다. 실패하면 한 시간 안에 SDK가 갱신한다.
  await withTimeout(user.getIdToken(true)).catch(() => {});
  // uid가 같으면 onAuthStateChanged가 불리지 않는다.
  if (user.uid === state.user?.uid) publish({ ...state, user: toUser(user) });
}

/** 오래전에 로그인한 Google 계정을 지우기 전에 한 번 더 로그인한다. */
export async function loginAgain(): Promise<void> {
  await reauthenticateWithPopup(auth.currentUser!, googleProvider());
}

/** 게스트를 정리한 뒤 이 창의 계정을 바꾼다. 중간에 멈추면 실제 로그인 상태를 알린다. */
export async function replaceGuest(next: FirebaseUser, removeGuest: () => Promise<void>): Promise<void> {
  switching = true;
  try {
    await removeGuest();
    await updateCurrentUser(auth, next);
  } finally {
    switching = false;
    if (!auth.currentUser) hear(null);
  }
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
    // 로그인한 지 오래되면 다시 로그인해야 지울 수 있는데, 게스트는 그럴 방법이 없다. 기록은 이미 지웠으니 로그아웃한다. 이미 지워진 계정도 같다.
    if (!user.isAnonymous || !['auth/requires-recent-login', 'auth/user-token-expired', 'auth/user-not-found'].includes(codeOf(error))) throw error;
    await signOut(auth);
  }
}
