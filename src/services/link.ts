/** Google 계정 연결과 기록 합치기. 합치는 동안 계정이 바뀌어 화면이 다시 그려지므로 상태를 화면 밖에 둔다. */
import type { AuthCredential, User as FirebaseUser } from 'firebase/auth';
import { GoogleAuthProvider, signInWithCredential, signInWithPopup } from 'firebase/auth';
import { doc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore/lite';
import { deleteAccount, getAuthState, googleProvider, linkGoogle, replaceGuest, startWithGoogle, subscribeAuth } from './auth';
import { codeOf, describeError, popupFailure, withTimeout } from './errors';
import type { MergeApp } from './firebase';
import { db, openMergeApp } from './firebase';
import { localComment, localPendingMerge } from './local';
import { keepPending } from './pending';
import { prepareRanking } from './ranking';
import { holdSave, refreshSave, saveNow } from './save';
import type { Save } from './saveData';
import { mergeSaves, parseSave } from './saveData';

export interface LinkState {
  /** offer 연결 권유, confirm 기존 계정에 한 번 더 로그인, compare 두 기록 비교 */
  phase: 'offer' | 'confirm' | 'compare' | 'linked' | 'merged';
  busy: boolean;
  /** 브라우저가 로그인 창을 막았다. */
  blocked: boolean;
  notice: string | null;
  /** compare에서만 있다. theirs가 null이면 그 계정에 기록이 없다. */
  mine: Save | null;
  theirs: Save | null;
}

const OFFER: LinkState = { phase: 'offer', busy: false, blocked: false, notice: null, mine: null, theirs: null };
let state = OFFER;
let other: MergeApp | null = null;
let target: FirebaseUser | null = null;
const listeners = new Set<() => void>();

export const getLinkState = () => state;
export function subscribeLink(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
function publish(patch: Partial<LinkState>) {
  state = { ...state, ...patch };
  listeners.forEach((notify) => notify());
}
const begin = () => publish({ busy: true, blocked: false, notice: null });
/** 창을 닫은 것은 조용히 넘어간다. */
function stop(error: unknown, action: 'link' | 'compare') {
  const failure = popupFailure(error);
  publish({ busy: false, blocked: failure === 'blocked', notice: failure === 'failed' ? describeError(error, action).message : null });
}

function closeOther() {
  const app = other;
  other = null;
  target = null;
  return app?.close();
}

/** 화면 상태를 비운다. 연결을 마치고 떠날 때와 로그아웃할 때 부른다. */
export function resetLink() {
  void closeOther();
  state = OFFER;
  publish({});
}

/** 끊긴 합치기가 남은 채로 Google 로그인 창을 열어 둔 동안의 로그인 */
let login: { work: Promise<void>; resuming: boolean } | null = null;

/**
 * 로그인한 계정을 따라간다. 다른 탭의 로그아웃이나 늦게 끝난 계정 삭제도 여기로 온다.
 * 앞사람의 비교 화면과 Google 로그인이 다음 계정에 남지 않게 비운다. 돌려준 함수로 해제한다.
 */
export function watchLink(): () => void {
  let owner = getAuthState().user?.uid;
  return subscribeAuth(() => {
    const { user } = getAuthState();
    if (user?.uid === owner) return;
    owner = user?.uid;
    if (user && !user.guest && login?.resuming && !localPendingMerge.read()) return publish({ ...OFFER, phase: 'merged' });
    // 합치면서 이 창의 계정을 바꾸는 중이면 mergeNow가 마무리한다.
    if (user && state.busy) return;
    if (state !== OFFER) resetLink();
  });
}
const isStill = (uid: string) => getAuthState().user?.uid === uid;

/** 연결 버튼을 누른 즉시 부른다. 로그인 창을 열기 전에 기다리는 일이 없어야 브라우저가 막지 않는다. */
export async function startLink(): Promise<void> {
  const { user } = getAuthState();
  if (state.busy || !user?.guest) return;
  const resuming = localPendingMerge.read() !== null;
  keepPending(user.uid);
  begin();
  try {
    await linkGoogle();
  } catch (error) {
    if (!isStill(user.uid)) return;
    if (codeOf(error) === 'auth/credential-already-in-use') return openExisting(GoogleAuthProvider.credentialFromError(error as Parameters<typeof GoogleAuthProvider.credentialFromError>[0]));
    // 전에 끊긴 합치기가 있으면 남겨 둔다.
    if (!resuming) localPendingMerge.remove();
    return stop(error, 'link');
  }
  if (!isStill(user.uid)) return;
  localPendingMerge.remove();
  await saveNow();
  if (isStill(user.uid)) publish({ ...OFFER, phase: 'linked' });
}

/** 기존 계정을 보조 앱으로 연다. 기본 앱은 아직 게스트다. 인증 정보가 없으면 버튼을 눌러 한 번 더 로그인한다. */
async function openExisting(credential: AuthCredential | null) {
  await closeOther();
  const app = openMergeApp();
  other = app;
  if (!credential) return publish({ phase: 'confirm', busy: false });
  try {
    const { user } = await withTimeout(signInWithCredential(app.auth, credential));
    if (other !== app) return;
    target = user;
  } catch {
    if (other !== app) return;
    // 인증 정보는 한 번만 쓸 수 있거나 금방 만료된다. 직접 로그인하게 한다.
    return publish({ phase: 'confirm', busy: false });
  }
  await readExisting();
}

/** 끊긴 합치기를 다시 시작한다. 로그인 창은 버튼을 누를 때 연다. */
export function resumeLink() {
  const { user } = getAuthState();
  if (state.busy || !user) return;
  const isOpen = state.phase === 'confirm' || state.phase === 'compare';
  // 다른 탭에서 취소했다.
  if (!localPendingMerge.read()) return isOpen ? resetLink() : undefined;
  // 비교하다가 나가서 더 놀았으면 이 기기의 기록이 달라졌다.
  if (state.phase === 'compare') return publish({ mine: keepPending(user.uid) });
  if (state.phase !== 'offer') return;
  other ??= openMergeApp();
  publish({ phase: 'confirm' });
}

/** "기존 기록 확인하기"를 누른 즉시 부른다. */
export async function confirmExisting(): Promise<void> {
  if (state.busy) return;
  const app = (other ??= openMergeApp());
  begin();
  try {
    const next = target ?? (await signInWithPopup(app.auth, googleProvider())).user;
    if (other !== app) return;
    target = next;
  } catch (error) {
    if (other !== app) return;
    return stop(error, 'compare');
  }
  await readExisting();
}

async function readExisting() {
  const { user } = getAuthState();
  const app = other;
  if (!app || !target || !user) return;
  const to = localPendingMerge.read()?.to;
  if (to && to !== target.uid) {
    await closeOther();
    return publish({ phase: 'confirm', busy: false, notice: '처음 합치려던 Google 계정으로 로그인해 주세요' });
  }
  try {
    const snapshot = await withTimeout(getDoc(doc(app.db, 'saves', target.uid)));
    if (other !== app) return;
    const theirs = snapshot.exists() ? parseSave(snapshot.data()) : null;
    if (snapshot.exists() && !theirs) throw new Error('서버 세이브의 형식이 달라요');
    publish({ phase: 'compare', busy: false, theirs, mine: keepPending(user.uid) });
  } catch (error) {
    if (other !== app) return;
    publish({ phase: 'confirm' });
    stop(error, 'compare');
  }
}

/** 게스트로 남는다. 게스트의 기록은 그대로다. */
export async function cancelMerge(): Promise<void> {
  if (state.busy) return;
  begin();
  await closeOther();
  localPendingMerge.remove();
  publish(OFFER);
  void refreshSave();
}

/** 두 기록을 기존 계정에 저장한 뒤에만 게스트를 지우고 계정을 바꾼다. 실패하면 다시 눌러 처음부터 한다. */
export async function mergeNow(): Promise<void> {
  const { user } = getAuthState();
  if (state.busy || !other || !target || !user?.guest) return;
  if (!localPendingMerge.read()) {
    resetLink();
    return publish({ notice: '다른 창에서 합치기를 취소했어요' });
  }
  const { db: otherDb } = other;
  const next = target;
  // 저장한 뒤 끊기면 이 계정으로만 마저 합친다.
  const mine = keepPending(user.uid, next.uid);
  if (!mine) return;
  begin();
  try {
    await withTimeout(runTransaction(otherDb, async (transaction) => {
      const ref = doc(otherDb, 'saves', next.uid);
      const snapshot = await transaction.get(ref);
      const theirs = snapshot.exists() ? parseSave(snapshot.data()) : null;
      if (snapshot.exists() && !theirs) throw new Error('서버 세이브의 형식이 달라요');
      const merged = theirs ? { ...theirs, ...mergeSaves(mine, theirs) } : mine;
      const said = localComment(user.uid).read();
      const writeRanking = await prepareRanking(transaction, otherDb, next.uid, merged, said?.pending ? said.text : null);
      transaction.set(ref, { ...merged, updatedAt: serverTimestamp() });
      writeRanking();
    }));
    await replaceGuest(next, async () => {
      // 보내던 게스트의 저장이 지운 문서를 다시 만들지 않게 한다. 새 계정의 저장까지 막지 않게 바꾸기 전에 푼다.
      holdSave(true);
      try {
        await withTimeout(runTransaction(db, async (transaction) => void transaction.delete(doc(db, 'saves', user.uid))));
        await withTimeout(deleteAccount());
      } finally {
        holdSave(false);
      }
    });
  } catch (error) {
    // 게스트를 지운 뒤에 끊겼으면 시작 화면에서 이어서 한다.
    if (!getAuthState().user) return resetLink();
    return publish({ busy: false, notice: describeError(error, 'merge').message });
  }
  await closeOther();
  publish({ ...OFFER, phase: 'merged' });
}

/** Google로 시작한다. 끊긴 합치기가 있으면 로그인하면서 합쳐진다. 버튼을 누른 즉시 부른다. */
export async function signInWithGoogle(): Promise<void> {
  const current = { work: Promise.resolve(), resuming: localPendingMerge.read() !== null };
  login = current;
  current.work = startWithGoogle();
  try {
    await current.work;
  } catch (error) {
    // 창을 다시 열면 앞의 창은 취소된다. 새 창의 결과를 따른다.
    if (login && login !== current) return login.work;
    throw error;
  } finally {
    if (login === current) login = null;
  }
}
