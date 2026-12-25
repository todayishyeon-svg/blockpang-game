/** localStorage를 쓰는 유일한 곳. 막혔거나 가득 차면 메모리로 대신해서 게임은 계속된다. 로그인 토큰은 저장하지 않는다. */
import type { GameState } from '../game/rules';
import { restore, serialize } from '../game/rules';
import type { Save } from './saveData';
import { isCount, isRecord, parseSave } from './saveData';
import { COMMENT_MAX } from './text';

const PREFIX = 'blockpang:v2:';
/** 저장하지 못한 값. 새로고침하면 사라진다. */
const memory = new Map<string, string>();
const REMOVED = 'null';
let blocked = false;
let persistent = true;
const listeners = new Set<() => void>();

/** false면 새로고침할 때 기록이 사라질 수 있다. */
export const canPersist = () => persistent;
export function subscribeStorage(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** 저장소를 쓰고 성공했는지 돌려준다. */
function attempt(work: () => void): boolean {
  try {
    work();
    blocked = false;
  } catch {
    blocked = true;
  }
  return !blocked;
}
function updateStatus() {
  const next = !blocked && memory.size === 0;
  if (next === persistent) return;
  persistent = next;
  listeners.forEach((notify) => notify());
}

/** 값이 없으면 null, 읽을 수 없는 글자면 undefined */
export function readLocal(key: string): unknown {
  let text = memory.get(key) ?? null;
  if (text === null) attempt(() => { text = localStorage.getItem(key); });
  updateStatus();
  try {
    return JSON.parse(text ?? 'null');
  } catch {
    return undefined;
  }
}

/** 저장소가 다시 되면 메모리에 있던 값을 옮긴다. */
function settle() {
  for (const [key, text] of memory) {
    try {
      if (text === REMOVED) localStorage.removeItem(key);
      else localStorage.setItem(key, text);
      memory.delete(key);
    } catch {
      // 아직 가득 차 있다. 메모리에 그대로 둔다.
    }
  }
}

export function writeLocal(key: string, value: unknown): void {
  const text = JSON.stringify(value);
  memory.set(key, text);
  if (attempt(() => localStorage.setItem(key, text))) settle();
  updateStatus();
}

export function removeLocal(key: string): void {
  // 지우지 못했으면 비었다고 기억해서 옛 값이 다시 보이지 않게 한다.
  memory.set(key, REMOVED);
  if (attempt(() => localStorage.removeItem(key))) settle();
  updateStatus();
}

/** 읽을 때마다 형식을 검사한다. 손상된 값은 없는 것으로 본다. */
function slot<T>(name: string, parse: (value: unknown) => T | null, encode: (value: T) => unknown = (value) => value) {
  const key = PREFIX + name;
  return {
    read: () => parse(readLocal(key)),
    /** 값은 있는데 쓸 수 없는지 */
    damaged: () => { const value = readLocal(key); return value !== null && parse(value) === null; },
    write: (value: T) => writeLocal(key, encode(value)),
    remove: () => removeLocal(key),
    /** 다른 탭이 이 값을 바꾸거나 지우면 부른다. 해제하는 함수를 돌려준다. */
    watch(listener: () => void) {
      const onStorage = (event: StorageEvent) => { if (event.key === key || event.key === null) listener(); };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    },
  };
}

export interface LocalSave {
  save: Save;
  /** 서버에 아직 보내지 못한 것이 있다. */
  pending: boolean;
  /** 마지막으로 반영한 판 번호 */
  runId: string | null;
  /** 서버를 확인하기 전에 임시로 지은 닉네임이다. 서버에 이름이 있으면 서버 것을 쓴다. */
  tempName: boolean;
}
function parseLocalSave(value: unknown): LocalSave | null {
  if (!isRecord(value) || typeof value.pending !== 'boolean' || typeof value.tempName !== 'boolean') return null;
  const { pending, tempName, runId } = value;
  const save = parseSave(value.save);
  return save && (runId === null || (typeof runId === 'string' && runId !== '')) ? { save, pending, runId, tempName } : null;
}

export type RunStatus = 'playing' | 'cleared' | 'failed';
/** 깬 판에서 새로 받은 것. 결과 화면을 새로고침해도 같은 값을 보여 준다. */
export interface RunReward { coins: number; newStars: number; isBest: boolean }
export interface Session {
  runId: string;
  seed: number;
  /** 저장할 때마다 1씩 늘어난다. */
  rev: number;
  status: RunStatus;
  game: GameState;
  /** 이 판에서 쓴 아이템. 세이브의 used에도 쓸 때마다 더한다. */
  used: { hammer: number; shuffle: number };
  /** 깬 판에만 있다. */
  reward: RunReward | null;
}
const GAME_STATUS = { playing: 'playing', cleared: 'won', failed: 'lost' };
function parseReward(value: unknown): RunReward | null {
  if (!isRecord(value)) return null;
  const { coins, newStars, isBest } = value;
  return isCount(coins) && isCount(newStars, 3) && typeof isBest === 'boolean' ? { coins, newStars, isBest } : null;
}
function parseSession(value: unknown): Session | null {
  if (!isRecord(value) || typeof value.runId !== 'string' || value.runId === '' || !isRecord(value.used)) return null;
  const { runId, seed, rev, status, used: { hammer, shuffle } } = value;
  const game = restore(value.game);
  const reward = parseReward(value.reward);
  if (!game || !isCount(seed) || !isCount(rev) || !isCount(hammer) || !isCount(shuffle)) return null;
  if ((status !== 'playing' && status !== 'cleared' && status !== 'failed') || GAME_STATUS[status] !== game.status || (status === 'cleared') !== (reward !== null)) return null;
  return { runId, seed, rev, status, game, used: { hammer, shuffle }, reward };
}

/** 계정을 합치는 중인 게스트의 기록. to는 합치기를 누른 계정의 uid이고, 아직 누르지 않았으면 없다. */
export interface PendingMerge { uid: string; save: Save; to?: string }
function parsePendingMerge(value: unknown): PendingMerge | null {
  if (!isRecord(value) || typeof value.uid !== 'string' || value.uid === '') return null;
  const save = parseSave(value.save);
  return save && { uid: value.uid, save, ...(typeof value.to === 'string' && value.to !== '' ? { to: value.to } : {}) };
}

export interface Settings { bgm: boolean; sfx: boolean; vibration: boolean }
function parseSettings(value: unknown): Settings | null {
  if (!isRecord(value)) return null;
  const { bgm, sfx, vibration } = value;
  return typeof bgm === 'boolean' && typeof sfx === 'boolean' && typeof vibration === 'boolean' ? { bgm, sfx, vibration } : null;
}

export interface RankingEntry { id: string; nickname: string; totalScore: number; clearedStages: number; comment: string; isSample: boolean; updatedAt: number }
/** savedAt은 보관한 시각(밀리초). mine은 그때 센 내 순위 */
export interface RankingCache { savedAt: number; rows: RankingEntry[]; mine: { uid: string; total: number; rank: number } | null }
function parseRankings(value: unknown): RankingCache | null {
  if (!isRecord(value) || !isCount(value.savedAt) || !Array.isArray(value.rows)) return null;
  const rows = value.rows.map((row: unknown): RankingEntry | null => {
    if (!isRecord(row)) return null;
    const { id, nickname, totalScore, clearedStages, comment, isSample, updatedAt } = row;
    return typeof id === 'string' && typeof nickname === 'string' && isCount(totalScore) && isCount(clearedStages)
      && typeof comment === 'string' && typeof isSample === 'boolean' && isCount(updatedAt)
      ? { id, nickname, totalScore, clearedStages, comment, isSample, updatedAt } : null;
  });
  const { mine } = value;
  const known = isRecord(mine) && typeof mine.uid === 'string' && isCount(mine.total) && isCount(mine.rank) && mine.rank > 0 ? { uid: mine.uid, total: mine.total, rank: mine.rank } : null;
  // 한 군데라도 망가졌으면 통째로 버리고 새로 읽는다.
  return rows.every((row) => row !== null) && (known || mine === null) ? { savedAt: value.savedAt, rows, mine: known } : null;
}

/** 랭킹에 보이는 소감. pending이면 아직 서버에 보내지 않았다. 게스트의 소감은 계정을 연결할 때까지 pending이다. */
export interface LocalComment { text: string; pending: boolean }
const parseComment = (value: unknown): LocalComment | null => (isRecord(value) && typeof value.text === 'string' && value.text.length <= COMMENT_MAX && typeof value.pending === 'boolean' ? { text: value.text, pending: value.pending } : null);

export const localSession = (uid: string) => slot<Session>(`${uid}:session`, parseSession, (run) => ({ ...run, game: serialize(run.game) }));
export const localSave = (uid: string) => slot(`${uid}:save`, parseLocalSave);
/** 결과 화면의 계정 연결 권유. 처음 보여 준 판의 번호이고, 닫았으면 true */
export const localOffer = (uid: string) => slot(`${uid}:offerClosed`, (value) => (value === true || (typeof value === 'string' && value !== '') ? value : null));
/** 첫 판의 손가락 안내를 보았는지 */
export const localGuideSeen = (uid: string) => slot(`${uid}:guideSeen`, (value) => (value === true ? value : null));
export const localComment = (uid: string) => slot(`${uid}:comment`, parseComment);
/** 이 계정이 신고한 사람들 */
export const localReported = (uid: string) => slot(`${uid}:reported`, (value) => (Array.isArray(value) && value.every((id) => typeof id === 'string') ? (value as string[]) : null));
// 아래 셋은 계정이 바뀌어도 이어져야 해서 uid로 나누지 않는다.
export const localPendingMerge = slot('pendingMerge', parsePendingMerge);
export const localSettings = slot('settings', parseSettings);
export const localRankings = slot('rankings', parseRankings);

/** 한 계정의 기록을 이 기기에서 지운다. 소리 설정과 랭킹 보관본은 계정의 기록이 아니라서 남긴다. */
export function clearLocal(uid: string): void {
  for (const each of [localSession(uid), localSave(uid), localOffer(uid), localGuideSeen(uid), localComment(uid), localReported(uid)]) each.remove();
  if (localPendingMerge.read()?.uid === uid) localPendingMerge.remove();
}
