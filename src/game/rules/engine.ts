import {
  MAX_ICE, areNeighbors, createBoard, createIce, findMove, isCell, isCombo, shuffleBoard, swapMakesLine, swapped,
} from './grid';
import { resolveBoard } from './resolve';
import type { GameState, Goal, Result, Stage, Step } from './types';

export const COLOR_COUNT = 6;
export const ADDED_MOVES = 3;
export const MOVE_BONUS = 100;

const isCount = (value: unknown, min = 0): value is number => Number.isSafeInteger(value) && (value as number) >= min;
export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** 목표가 하나 이상 있고, 판에서 채울 수 있는 스테이지인지 확인한다. */
export function isStage(value: unknown): value is Stage {
  if (!isRecord(value) || !isRecord(value.goal) || !Array.isArray(value.stars)) return false;
  const { id, kinds, moves, ice, stars, goal } = value;
  if (!isCount(id, 1) || (kinds !== 5 && kinds !== 6) || !isCount(moves, 1) || !isCount(ice) || ice > MAX_ICE) return false;
  if (stars.length !== 2 || !isCount(stars[0]) || !isCount(stars[1], stars[0])) return false;
  const { score, ice: iceGoal, collect } = goal;
  if (score !== undefined && !isCount(score, 1)) return false;
  if (iceGoal !== undefined && (!isCount(iceGoal, 1) || iceGoal > ice)) return false;
  if (collect !== undefined && !(isRecord(collect) && Object.entries(collect).every(([color, n]) => /^[0-5]$/.test(color) && Number(color) < kinds && isCount(n, 1)))) return false;
  return score !== undefined || iceGoal !== undefined || (collect !== undefined && Object.keys(collect).length > 0);
}

export const cloneStage = ({ id, kinds, moves, ice, goal, stars }: Stage): Stage => ({
  id, kinds, moves, ice,
  goal: {
    ...(goal.score !== undefined && { score: goal.score }),
    ...(goal.ice !== undefined && { ice: goal.ice }),
    ...(goal.collect !== undefined && { collect: { ...goal.collect } }),
  },
  stars: [stars[0], stars[1]],
});

export const iceBrokenOf = ({ stage, ice }: Pick<GameState, 'stage' | 'ice'>) => stage.ice - ice.filter(Boolean).length;

/** 목표마다 남은 만큼. 채운 목표는 0이다. 점수 목표에는 남은 이동 보너스를 넣지 않는다. */
export function goalLeft(state: Pick<GameState, 'stage' | 'score' | 'bonus' | 'ice' | 'collected'>): Goal {
  const { score, ice, collect } = state.stage.goal;
  const left = (target: number, done: number) => Math.max(0, target - done);
  return {
    ...(score !== undefined && { score: left(score, state.score - state.bonus) }),
    ...(ice !== undefined && { ice: left(ice, iceBrokenOf(state)) }),
    ...(collect !== undefined && { collect: Object.fromEntries(Object.entries(collect).map(([color, count]) => [color, left(count, state.collected[Number(color)])])) }),
  };
}

export function isGoalMet(state: Omit<GameState, 'status' | 'stars'>): boolean {
  const { score = 0, ice = 0, collect = {} } = goalLeft(state);
  return score === 0 && ice === 0 && Object.values(collect).every((count) => count === 0);
}

export const starsFor = ({ stars }: Stage, score: number) => (score >= stars[1] ? 3 : score >= stars[0] ? 2 : 1);
/** 이동 +3은 기본 이동을 다 쓴 뒤에만 쓰므로, 그 뒤에 남은 이동은 모두 보너스에서 빠진다. */
export const bonusFor = ({ moves, movesAdded }: Pick<GameState, 'moves' | 'movesAdded'>) => (movesAdded ? 0 : moves * MOVE_BONUS);

/** 시드는 32비트 정수로 바꿔 쓴다. */
export function createGame(stage: Stage, seed: number): GameState {
  if (!isStage(stage)) throw new RangeError('스테이지 데이터가 잘못됐어요');
  const source = { rng: seed >>> 0 };
  const board = createBoard(source, stage.kinds);
  return {
    stage: cloneStage(stage), rng: source.rng, board, ice: createIce(stage.ice), moves: stage.moves, movesAdded: false,
    score: 0, bonus: 0, collected: Array<number>(COLOR_COUNT).fill(0), status: 'playing', stars: 0,
  };
}

const refuse = (state: GameState): Result => ({ ok: false, state, steps: [] });
const copy = (state: GameState): GameState => ({ ...state, board: [...state.board], ice: [...state.ice], collected: [...state.collected] });

function shuffle(state: GameState): Step {
  const { board, rebuilt } = shuffleBoard(state, state.board, state.stage.kinds);
  state.board = board;
  return { type: 'shuffle', board: [...board], rebuilt };
}

/** 연쇄가 끝난 뒤 목표, 남은 이동, 가능한 이동을 차례로 확인한다. */
function settle(state: GameState): Step[] {
  if (isGoalMet(state)) {
    state.bonus = bonusFor(state);
    state.score += state.bonus;
    state.status = 'won';
    state.stars = starsFor(state.stage, state.score);
  } else if (state.moves === 0) state.status = 'lost';
  else if (!findMove(state.board)) return [shuffle(state)];
  return [];
}

export function applyMove(state: GameState, from: number, to: number): Result {
  if (state.status !== 'playing' || !areNeighbors(from, to)) return refuse(state);
  const combo = isCombo(state.board[from], state.board[to]);
  if (!combo && !swapMakesLine(state.board, from, to)) return refuse(state);

  const board = swapped(state.board, from, to);
  const next = { ...copy(state), board, moves: state.moves - 1 };
  const steps: Step[] = [{ type: 'swap', from, to }];
  if (combo) {
    const bothRainbow = board[from].special === 'rainbow' && board[to].special === 'rainbow';
    const targets = new Map([[from, bothRainbow ? null : board[to].color], [to, bothRainbow ? null : board[from].color]]);
    steps.push(...resolveBoard(next, { first: [from, to], targets }));
  } else steps.push(...resolveBoard(next, { moved: [from, to] }));
  steps.push(...settle(next));
  return { ok: true, state: next, steps };
}

export function useHammer(state: GameState, cell: number): Result {
  if (state.status !== 'playing' || !isCell(cell)) return refuse(state);
  const next = copy(state);
  const steps = resolveBoard(next, { first: [cell] });
  steps.push(...settle(next));
  return { ok: true, state: next, steps };
}

export function useShuffle(state: GameState): Result {
  if (state.status !== 'playing') return refuse(state);
  const next = copy(state);
  return { ok: true, steps: [shuffle(next)], state: next };
}

/** 이동 +3. 실패한 판에서는 움직일 곳이 없을 수도 있어 필요하면 섞는다. */
export function addMoves(state: GameState): Result {
  if (state.status !== 'lost' || state.movesAdded) return refuse(state);
  const next: GameState = { ...copy(state), moves: ADDED_MOVES, movesAdded: true, status: 'playing' };
  const steps = findMove(next.board) ? [] : [shuffle(next)];
  return { ok: true, state: next, steps };
}

export const findHint = (state: GameState) => (state.status === 'playing' ? findMove(state.board) : null);
