import { doc, runTransaction, serverTimestamp } from 'firebase/firestore/lite';
import type { Notice } from './errors';
import { describeError, withTimeout } from './errors';
import { auth, db } from './firebase';
import type { LocalSave } from './local';
import { canPersist, localComment, localSave } from './local';
import { prepareRanking } from './ranking';
import type { ItemCount, RunResult, Save } from './saveData';
import { addRun, addUsed, isNickname, isRunResult, mergeSaves, newSave, parseSave, sameSave, totalOf } from './saveData';
import { COMMENT_MAX, textProblem } from './text';

export { coinsOf, mergeSaves } from './saveData';
export type { ItemCount, Progress, RunResult, Save } from './saveData';

export interface SaveState {
  /** 이 기기에 기록이 없고 서버도 아직 답하지 않았으면 null */
  save: Save | null;
  /** 서버에 아직 보내지 못한 것이 있다. */
  pending: boolean;
  syncing: boolean;
  notice: Notice | null;
}

const EMPTY: SaveState = { save: null, pending: false, syncing: false, notice: null };
let uid: string | null = null;
let state = EMPTY;
let stopCurrent: (() => void) | null = null;
const listeners = new Set<() => void>();

export const getSaveState = () => state;
/** 지금 세이브를 보고 있는 계정 */
export const currentOwner = () => uid;
export function subscribeSave(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** 계정을 바꾼 뒤 늦게 온 결과는 화면에 알리지 않는다. */
function publish(owner: string, patch: Partial<SaveState>) {
  if (owner !== uid) return;
  state = { ...state, ...patch };
  listeners.forEach((notify) => notify());
}

/** 이 기기의 기록에 서버 기록을 합친다. 닉네임은 보내지 못한 것이 있을 때만 이 기기의 값을 쓴다. */
function combine(local: LocalSave, server: Save): Save {
  const nickname = local.pending && !local.tempName ? local.save.nickname : server.nickname;
  return { version: 1, nickname, ...mergeSaves(local.save, server) };
}

/** 합친 세이브를 받아 저장할 값을 정한다. write가 false여도 보내지 못한 기록이 있으면 쓴다. rank면 총점이 그대로여도 랭킹을 확인한다. */
type Change = (merged: Save) => { save: Save; write: boolean; rank?: boolean };
/** 서버에 저장된 값. comment는 이번에 랭킹에 올린 소감이고, 랭킹을 확인하지 않았으면 null */
interface Written { save: Save; comment: string | null }

/** 규칙은 Google에 연결한 계정만 랭킹에 쓰게 한다. */
const isLinked = (owner: string) => auth.currentUser?.uid === owner && !auth.currentUser.isAnonymous;
/** 아직 랭킹에 올리지 못한 소감 */
function waitingComment(owner: string): string | null {
  const said = localComment(owner).read();
  return said?.pending ? said.text : null;
}

/** 서버의 세이브를 읽어 합친 뒤 보내지 못한 것이 있을 때만 쓴다. 총점, 닉네임, 소감이 바뀌면 랭킹도 함께 쓴다. */
function writeServer(owner: string, fresh: Save, change?: Change): Promise<Written> {
  const ref = doc(db, 'saves', owner);
  const sentAt = epoch;
  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (held || sentAt !== epoch) throw new Error('기록을 지우는 중이에요');
    const server = snapshot.exists() ? parseSave(snapshot.data()) : null;
    // 모르는 형식(새 버전 앱이 쓴 값 등)은 덮어쓰지 않는다.
    if (snapshot.exists() && !server) throw new Error('서버 세이브의 형식이 달라요');
    // 다시 시도할 때마다 이 기기의 최신 기록을 읽는다.
    const local = localSave(owner).read();
    const merged = server ? (local ? combine(local, server) : server) : (local?.save ?? fresh);
    // 하던 판에서 쓴 아이템은 미전송 표시가 없다. 판이 끝날 때 보낸다.
    const pending = local?.pending === true;
    const { save, write, rank = pending } = change?.(merged) ?? { save: merged, write: false };
    const writes = write || !server || (pending && !sameSave(server, save));
    const moved = writes && (!server || totalOf(server) !== totalOf(save) || server.nickname !== save.nickname);
    const comment = waitingComment(owner);
    // 읽기를 모두 마친 뒤에 쓴다.
    const checked = isLinked(owner) && (rank || moved);
    const writeRanking = checked ? await prepareRanking(transaction, db, owner, writes ? save : (server ?? save), comment) : null;
    if (writes) transaction.set(ref, { ...save, updatedAt: serverTimestamp() });
    writeRanking?.();
    return { save, comment: checked ? comment : null };
  });
}

/** 기록을 지우는 중. 보내던 저장이 지운 세이브를 다시 만들지 않게 한다. */
let held = false;
/** 지우기를 시작할 때마다 늘어난다. 그 전에 보낸 저장은 언제 도착해도 버린다. */
let epoch = 0;
export function holdSave(hold: boolean) {
  held = hold;
  if (!hold) return;
  epoch++;
  active = null;
  if (uid !== null) publish(uid, { syncing: false });
}

let started = 0;
let applied = 0;
let active: { owner: string; sent: string; done: Promise<SaveState> } | null = null;

/** 서버에 저장된 값을 이 기기에 반영한다. 그사이 새로 깬 판이 있으면 미전송 표시가 남는다. */
function applyServer(owner: string, order: number, sentAt: number, { save: server, comment }: Written) {
  // 로그아웃하거나 계정을 바꾼 뒤에 온 결과로 지운 기록을 되살리지 않는다. 보내지 못한 표시는 남아서 다음에 다시 보낸다.
  if (owner !== uid || held || sentAt !== epoch) return;
  // 8초를 넘긴 옛 요청이 더 새 요청보다 늦게 도착했다. 새 결과에 이미 들어 있다.
  if (order < applied) return;
  applied = order;
  const slot = localSave(owner);
  const local = slot.read();
  const save = local ? combine(local, server) : server;
  // 보내는 동안 소감을 고쳤으면 아직 남은 것이다.
  if (comment !== null && waitingComment(owner) === comment) localComment(owner).write({ text: comment, pending: false });
  const waiting = isLinked(owner) && totalOf(save) > 0 && waitingComment(owner) !== null;
  const pending = local?.pending === true && (waiting || !sameSave(save, server));
  slot.write({ save, pending, runId: local?.runId ?? null, tempName: false });
  publish(owner, { save, pending, ...(pending ? {} : { notice: null }) });
}

/** 실패해도 예외를 던지지 않고 notice로 알린다. */
function sync(owner: string, action: 'read' | 'save'): Promise<SaveState> {
  const sent = JSON.stringify([localSave(owner).read(), localComment(owner).read()]);
  publish(owner, { syncing: true });
  if (active?.owner === owner && active.sent === sent) return active.done;
  const order = ++started;
  const sentAt = epoch;
  // 시간 초과 뒤에 늦게 성공해도 반영되도록 기다리는 것과 반영하는 것을 나눈다.
  const work = writeServer(owner, newSave()).then((server) => applyServer(owner, order, sentAt, server));
  const finish = (error?: unknown) => {
    if (active !== current) return state;
    active = null;
    const local = localSave(owner).read();
    // 앞 요청이 이 판까지 함께 저장했으면 실패해도 알릴 것이 없다.
    const failed = error !== undefined && (action === 'read' || local?.pending);
    // 다른 탭이 미전송으로 남긴 기록도 알아야 로그아웃하기 전에 경고할 수 있다.
    publish(owner, { syncing: false, pending: local?.pending ?? state.pending, notice: failed ? describeError(error, action, canPersist() && local !== null) : null });
    return state;
  };
  const current = { owner, sent, done: withTimeout(work).then(() => finish(), (error: unknown) => finish(error ?? new Error())) };
  active = current;
  return current.done;
}

/** 구매처럼 서버에서 먼저 정해야 하는 변경. 저장에 성공한 뒤에만 이 기기에 반영한다. 실패하면 예외를 던지고 미전송으로 남기지 않는다. */
export async function transactSave(change: Change, owner: string): Promise<void> {
  const sentAt = epoch;
  const server = await writeServer(owner, newSave(), change);
  applyServer(owner, ++started, sentAt, server);
}

/** 계정을 연결한 뒤 바뀐 것이 없어도 한 번 저장한다. 실패하면 미전송으로 남겨 나중에 보낸다. */
export async function saveNow(): Promise<SaveState> {
  if (uid === null) return state;
  const owner = uid;
  try {
    await withTimeout(transactSave((save) => ({ save, write: true, rank: true }), owner));
  } catch (error) {
    const local = localSave(owner).read();
    if (local) localSave(owner).write({ ...local, pending: true });
    publish(owner, { pending: true, notice: describeError(error, 'save') });
  }
  return state;
}

/** 쓴 아이템을 이 기기의 세이브에 바로 더한다. 서버에는 판이 끝날 때 보낸다. */
export function spendItems(spent: Partial<ItemCount>) {
  if (uid === null) return;
  const slot = localSave(uid);
  const local = slot.read();
  if (!local) return;
  const save = addUsed(local.save, spent);
  if (sameSave(save, local.save)) return;
  slot.write({ ...local, save });
  publish(uid, { save });
}

export interface LoadedSave {
  /** 이 기기에 있던 기록. 없으면 null */
  save: Save | null;
  /** 서버와 합친 결과. subscribeSave로도 알린다. */
  synced: Promise<SaveState>;
  /** 화면을 떠나거나 계정을 바꿀 때 부른다. 인터넷 연결 이벤트를 해제한다. */
  stop(): void;
}

/** 앱을 열거나 로그인했을 때 부른다. 미전송 기록도 이때 함께 보낸다. 인터넷이 다시 연결되면 flush를 부른다. */
export function loadSave(owner: string): LoadedSave {
  stopCurrent?.();
  uid = owner;
  const onOnline = () => void flush();
  window.addEventListener('online', onOnline);
  const stop = () => {
    window.removeEventListener('online', onOnline);
    if (stopCurrent !== stop) return;
    stopCurrent = null;
    publish(owner, EMPTY);
    uid = null;
  };
  stopCurrent = stop;
  const local = localSave(owner).read();
  publish(owner, { ...EMPTY, save: local?.save ?? null, pending: local?.pending ?? false });
  return { save: local?.save ?? null, synced: sync(owner, local?.pending ? 'save' : 'read'), stop };
}

/** 미전송 기록을 서버에 보낸다. 보낼 것이 없으면 서버를 부르지 않는다. */
export async function flush(): Promise<SaveState> {
  return uid !== null && !held && localSave(uid).read()?.pending ? sync(uid, 'save') : state;
}

/** 실패 안내의 "다시 시도". 보내지 못한 것이 있으면 보내고, 없으면 다시 읽는다. */
export async function refreshSave(): Promise<SaveState> {
  return uid === null ? state : sync(uid, localSave(uid).read()?.pending ? 'save' : 'read');
}

/** 닉네임을 이 기기에 먼저 반영하고 서버에 저장한다. */
export async function renameSave(nickname: string): Promise<SaveState> {
  if (uid === null) throw new Error('loadSave를 먼저 불러야 해요');
  if (!isNickname(nickname) || textProblem(nickname)) throw new RangeError('닉네임의 형식이 잘못됐어요');
  const slot = localSave(uid);
  const local = slot.read() ?? { save: newSave(), pending: false, runId: null, tempName: true };
  if (local.save.nickname !== nickname || local.tempName) {
    const save = { ...local.save, nickname };
    slot.write({ ...local, save, pending: true, tempName: false });
    publish(uid, { save, pending: true });
  }
  return flush();
}

/** 소감을 이 기기에 먼저 남기고 랭킹에 올린다. 게스트의 소감은 계정을 연결할 때 올라간다. */
export async function saveComment(text: string): Promise<SaveState> {
  if (uid === null) throw new Error('loadSave를 먼저 불러야 해요');
  if (text.length > COMMENT_MAX || textProblem(text)) throw new RangeError('소감의 형식이 잘못됐어요');
  const kept = localComment(uid).read();
  if ((kept?.text ?? '') === text && !(kept?.pending && isLinked(uid))) return state;
  localComment(uid).write({ text, pending: true });
  const local = localSave(uid).read();
  if (!isLinked(uid) || !local) return state;
  localSave(uid).write({ ...local, pending: true });
  publish(uid, { pending: true });
  return flush();
}

/** 끝난 판을 이 기기에 먼저 반영하고 서버에 저장한다. 같은 runId는 한 번만 반영한다. */
export async function finishRun(result: RunResult): Promise<SaveState> {
  if (uid === null) throw new Error('loadSave를 먼저 불러야 해요');
  if (!isRunResult(result)) throw new RangeError('판 결과의 형식이 잘못됐어요');
  const slot = localSave(uid);
  const local = slot.read() ?? { save: newSave(), pending: false, runId: null, tempName: true };
  if (local.runId !== result.runId) {
    const save = addRun(local.save, result);
    const pending = local.pending || result.usedItem === true || !sameSave(save, local.save);
    slot.write({ ...local, save, pending, runId: result.runId });
    publish(uid, { save, pending });
  }
  return flush();
}
