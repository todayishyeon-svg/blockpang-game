/** 상점. 게임에서 모은 코인으로만 산다. 실제 결제는 없다. 가격은 saveData.ts에 있다. */
import { TimeoutError, withTimeout } from './errors';
import type { ItemCount, Save } from './save';
import { currentOwner, refreshSave, transactSave } from './save';
import { PRICES, coinsOf } from './saveData';

/** checking은 8초를 넘겨 서버에 확인하는 중, unknown은 확인도 하지 못한 상태다. */
export type Outcome = 'bought' | 'failed' | 'unknown';
export interface ShopState {
  phase: 'idle' | 'buying' | 'checking' | 'unknown'; owner: string | null; item: keyof ItemCount | null;
  /** 아직 알리지 않은 구매 결과. 사는 동안 상점을 나갔다 와도 알리려고 여기에 둔다. */
  result: Exclude<Outcome, 'unknown'> | null;
}

interface Attempt {
  owner: string;
  item: keyof ItemCount;
  /** 구매가 되면 서버의 산 개수가 이만큼이 된다. 0이면 아직 저장을 보내지 않았다. */
  target: number;
  /** 더 기다리지 않는다. 다시 시도해도 사지 않는다. */
  abandoned: boolean;
}

const IDLE: ShopState = { phase: 'idle', owner: null, item: null, result: null };
let state = IDLE;
let doubt: Attempt | null = null;
/** 서버가 빨리 답하면 두 번 누르기의 두 번째가 새 구매가 된다. 산 직후에 같은 버튼을 누른 것은 같은 누르기로 본다. */
const DOUBLE_PRESS_MS = 600;
let last: { item: keyof ItemCount; at: number } | null = null;
const listeners = new Set<() => void>();

export const getShopState = () => state;
export function subscribeShop(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
function publish(next: ShopState) {
  state = next;
  listeners.forEach((notify) => notify());
}

/** 구매를 끝내고 결과를 남긴다. 화면이 알린 뒤 resultSeen으로 지운다. */
function finish(owner: string, item: keyof ItemCount, result: 'bought' | 'failed') {
  doubt = null;
  if (result === 'bought') last = { item, at: performance.now() };
  publish({ phase: 'idle', owner, item, result });
  return result;
}
export const resultSeen = () => { if (state.phase === 'idle') publish(IDLE); };

const REFUSED = ['permission-denied', 'unauthenticated', 'invalid-argument', 'resource-exhausted'];
/** 서버가 거절한 것이 분명하면 true. 답을 못 받은 것이면 저장됐을 수도 있다. */
const isRefused = (error: unknown) => typeof error === 'object' && error !== null && 'code' in error && REFUSED.includes(String(error.code));

/** 서버의 코인으로 사고 1개를 더한다. SDK는 저장의 답을 놓쳐도 이 함수를 다시 부르므로, 이미 사졌는지 먼저 본다. */
const purchase = (attempt: Attempt) => (save: Save) => {
  const { item } = attempt;
  if (attempt.target > 0 && save.bought[item] >= attempt.target) return { save, write: false };
  if (attempt.abandoned) throw new Error('그만둔 구매예요');
  if (coinsOf(save) < PRICES[item]) throw new Error('코인이 모자라요');
  attempt.target = save.bought[item] + 1;
  return { save: { ...save, bought: { ...save.bought, [item]: attempt.target } }, write: true };
};

/**
 * 서버를 다시 읽어 샀는지 확인한다. 사지 않았으면 같은 값을 한 번 써 둔다.
 * 그러면 아직 오는 중인 구매는 "읽은 뒤에 세이브가 바뀌었다"며 서버가 거절해서, 실패라고 알린 뒤에 사지는 일이 없다.
 */
async function check(attempt: Attempt): Promise<Outcome> {
  const { owner, item } = attempt;
  publish({ phase: 'checking', owner, item, result: null });
  let bought = false;
  try {
    await withTimeout(transactSave((save) => {
      bought = save.bought[item] >= attempt.target;
      return { save, write: !bought };
    }, owner));
  } catch {
    doubt = attempt;
    publish({ phase: 'unknown', owner, item, result: null });
    return 'unknown';
  }
  return finish(owner, item, bought ? 'bought' : 'failed');
}

/** 아이템 1개를 산다. 사는 중이면 아무것도 하지 않고 null을 돌려준다. 실패해도 나중에 다시 보내지 않는다. */
export async function buy(item: keyof ItemCount): Promise<Outcome | null> {
  const owner = currentOwner();
  if (state.phase !== 'idle' && state.owner === owner) return null;
  if (last?.item === item && performance.now() - last.at < DOUBLE_PRESS_MS) return null;
  if (owner === null) return 'failed';
  if (!navigator.onLine) return finish(owner, item, 'failed');
  const attempt: Attempt = { owner, item, target: 0, abandoned: false };
  doubt = null;
  publish({ phase: 'buying', owner, item, result: null });
  const work = transactSave(purchase(attempt), owner);
  // 확인하지 못한 구매가 늦게라도 되면 샀다고 알린다.
  work.then(() => { if (doubt === attempt && state.phase === 'unknown') finish(owner, item, 'bought'); }, () => {});
  try {
    await withTimeout(work);
  } catch (error) {
    attempt.abandoned = true;
    if (attempt.target > 0 && !isRefused(error)) return check(attempt);
    // 코인이 모자란 것은 다른 기기에서 썼기 때문이다. 화면의 코인을 서버에 맞춘다.
    if (!(error instanceof TimeoutError)) void refreshSave();
    return finish(owner, item, 'failed');
  }
  return finish(owner, item, 'bought');
}

/** 확인하지 못한 구매를 다시 확인한다. */
export async function recheck(): Promise<Outcome | null> {
  return doubt && state.phase === 'unknown' && doubt.owner === currentOwner() ? check(doubt) : null;
}
