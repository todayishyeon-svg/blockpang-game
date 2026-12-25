/** 세이브의 형식과 계산. Firebase도 저장소도 모르는 순수 함수만 둔다. */
export interface ItemCount { hammer: number; shuffle: number; moves: number }
export interface StageBest { best: number; stars: 0 | 1 | 2 | 3 }
/** 숫자는 모두 늘어나기만 한다. */
export interface Progress {
  stages: Record<string, StageBest>;
  replayClears: number;
  bought: ItemCount;
  used: ItemCount;
}
/** 서버의 saves/{uid}에서 updatedAt을 뺀 값 */
export interface Save extends Progress { version: 1; nickname: string }

/** firestore.rules의 값과 같아야 한다. 넘으면 서버가 저장을 거절한다. */
export const MAX_SCORE = 15_000;
export const MAX_CLEARS = 10_000;
export const LAST_STAGE = 10;
export const PRICES: Readonly<ItemCount> = { hammer: 100, shuffle: 80, moves: 150 };

const ITEMS = ['hammer', 'shuffle', 'moves'] as const;
const STAGE_IDS = Array.from({ length: LAST_STAGE }, (_, i) => String(i + 1));

const eachItem = (value: (item: keyof ItemCount) => number): ItemCount => ({ hammer: value('hammer'), shuffle: value('shuffle'), moves: value('moves') });
const noItems = () => eachItem(() => 0);
const spentOn = (bought: ItemCount) => ITEMS.reduce((sum, item) => sum + PRICES[item] * bought[item], 0);

/** 잔액은 저장하지 않고 늘 이 식으로 계산한다. */
export function coinsOf({ stages, replayClears, bought }: Progress): number {
  const stars = Object.values(stages).reduce((sum, stage) => sum + stage.stars, 0);
  return 200 + 50 * stars + 10 * replayClears - spentOn(bought);
}

/** 랭킹에 쓰는 총점. 스테이지마다 최고 점수를 더한다. firestore.rules의 score와 같다. */
export const totalOf = ({ stages }: Progress) => Object.values(stages).reduce((sum, { best }) => sum + best, 0);
export const clearedOf = ({ stages }: Progress) => Object.values(stages).filter(({ stars }) => stars > 0).length;

export const newSave = (): Save => ({
  version: 1, nickname: `블록${String(Math.floor(Math.random() * 10_000)).padStart(4, '0')}`,
  stages: {}, replayClears: 0, bought: noItems(), used: noItems(),
});

/** 금액이 같으면 항목을 차례로 비교한다. 그래야 순서를 바꿔 합쳐도 같은 쪽을 고른다. */
function boughtMore(a: Progress, b: Progress): Progress {
  const order = [spentOn(a.bought) - spentOn(b.bought), ...ITEMS.map((item) => a.bought[item] - b.bought[item])];
  return (order.find((gap) => gap !== 0) ?? 0) >= 0 ? a : b;
}

/** 두 기록에서 항목마다 큰 값을 남긴다. 닉네임은 크고 작음이 없어서 부르는 쪽이 정한다. */
export function mergeSaves(a: Progress, b: Progress): Progress {
  const stages: Progress['stages'] = {};
  for (const id of STAGE_IDS) {
    const [x, y] = [a.stages[id] ?? b.stages[id], b.stages[id] ?? a.stages[id]];
    if (x) stages[id] = { best: Math.max(x.best, y.best), stars: Math.max(x.stars, y.stars) as StageBest['stars'] };
  }
  const merged: Progress = {
    stages, replayClears: Math.max(a.replayClears, b.replayClears),
    bought: eachItem((item) => Math.max(a.bought[item], b.bought[item])),
    used: eachItem((item) => Math.max(a.used[item], b.used[item])),
  };
  if (coinsOf(merged) >= 0) return merged;
  const { bought, used } = boughtMore(a, b);
  return { ...merged, bought: { ...bought }, used: { ...used } };
}

/** firestore.rules의 validName과 같다. 공백이나 보이지 않는 글자만으로 된 이름은 쓸 수 없다. */
export const isNickname = (value: unknown): value is string => typeof value === 'string' && value.length >= 2 && value.length <= 10 && /[^\s\p{Z}\p{C}\u3164]/u.test(value);

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
export const isCount = (value: unknown, max = Number.MAX_SAFE_INTEGER): value is number => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= max;

function parseItems(value: unknown): ItemCount | null {
  return isRecord(value) && ITEMS.every((item) => isCount(value[item])) ? eachItem((item) => value[item] as number) : null;
}

/** 형식이 맞으면 아는 항목만 옮겨 담고, 하나라도 틀리면 null. 항목 순서가 늘 같아서 글자로 바꿔 비교할 수 있다. */
export function parseSave(value: unknown): Save | null {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.stages)) return null;
  const { nickname, replayClears } = value;
  if (!isNickname(nickname) || !isCount(replayClears, MAX_CLEARS)) return null;
  const [bought, used] = [parseItems(value.bought), parseItems(value.used)];
  if (!bought || !used || ITEMS.some((item) => used[item] > bought[item])) return null;
  const stages: Progress['stages'] = {};
  for (const [id, stage] of Object.entries(value.stages)) {
    if (!STAGE_IDS.includes(id) || !isRecord(stage) || !isCount(stage.best, MAX_SCORE) || !isCount(stage.stars, 3)) return null;
    stages[id] = { best: stage.best, stars: stage.stars as StageBest['stars'] };
  }
  const save: Save = { version: 1, nickname, stages, replayClears, bought, used };
  return coinsOf(save) >= 0 ? save : null;
}

export const sameSave = (a: Save, b: Save) => JSON.stringify(parseSave(a)) === JSON.stringify(parseSave(b));

export interface RunResult {
  /** 판마다 다른 번호. 같은 번호는 한 번만 반영한다. */
  runId: string;
  stage: number;
  cleared: boolean;
  score: number;
  stars: 0 | 1 | 2 | 3;
  /** 이 판에서 아이템을 썼는지. 개수는 쓸 때 이미 세이브에 더했고, 판이 끝나면 서버에 보낸다. */
  usedItem?: boolean;
}

export function isRunResult(value: unknown): value is RunResult {
  if (!isRecord(value) || typeof value.cleared !== 'boolean') return false;
  const { runId, stage, cleared, score, stars, usedItem } = value;
  // 깬 판에는 별이 하나 이상 있다.
  return typeof runId === 'string' && runId !== '' && isCount(stage, LAST_STAGE) && stage > 0 && isCount(score) && isCount(stars, 3) && (!cleared || stars > 0)
    && (usedItem === undefined || typeof usedItem === 'boolean');
}

/** 쓴 아이템을 더한다. 산 개수를 넘지 않는다. */
export const addUsed = (save: Save, spent: Partial<ItemCount>): Save => ({ ...save, used: eachItem((item) => Math.min(save.bought[item], save.used[item] + (spent[item] ?? 0))) });

/** 끝난 판을 세이브에 더한다. 서버가 거절하지 않게 상한에서 멈춘다. */
export function addRun(save: Save, { stage, cleared, score, stars }: RunResult): Save {
  if (!cleared) return save;
  const old = save.stages[stage] ?? { best: 0, stars: 0 };
  return {
    ...save, replayClears: Math.min(MAX_CLEARS, save.replayClears + 1),
    stages: { ...save.stages, [stage]: { best: Math.max(old.best, Math.min(MAX_SCORE, score)), stars: Math.max(old.stars, stars) as StageBest['stars'] } },
  };
}
