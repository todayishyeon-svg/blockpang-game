import { ADDED_MOVES, COLOR_COUNT, bonusFor, iceBrokenOf, isGoalMet, isStage, starsFor } from './engine';
import { CELLS, NO_COLOR, createIce, findLines, findMove } from './grid';
import type { Block, GameState, Stage } from './types';

const VERSION = 1;
export type SavedGame = GameState & { version: typeof VERSION };

const cloneStage = ({ id, kinds, moves, ice, goal, stars }: Stage): Stage => ({
  id, kinds, moves, ice, stars: [stars[0], stars[1]],
  goal: {
    ...(goal.score !== undefined && { score: goal.score }),
    ...(goal.ice !== undefined && { ice: goal.ice }),
    ...(goal.collect !== undefined && { collect: { ...goal.collect } }),
  },
});

/** 정해진 값만 골라 새로 만든다. 저장값에 섞인 다른 값은 버린다. */
const cloneState = (s: GameState): GameState => ({
  stage: cloneStage(s.stage), rng: s.rng, board: s.board.map(({ color, special }) => ({ color, special })), ice: [...s.ice],
  moves: s.moves, movesAdded: s.movesAdded, score: s.score, bonus: s.bonus, collected: [...s.collected], status: s.status, stars: s.stars,
});

/** JSON으로 저장할 수 있는 값. 상태와 이어져 있지 않은 복사본이다. */
export const serialize = (state: GameState): SavedGame => ({ version: VERSION, ...cloneState(state) });

const isInt = (value: unknown, min: number, max: number) => Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
const isList = (value: unknown, length: number): value is unknown[] => Array.isArray(value) && value.length === length;

function isBlock(value: unknown, kinds: number): value is Block {
  if (typeof value !== 'object' || value === null) return false;
  const { color, special } = value as Partial<Block>;
  if (special === 'rainbow') return color === NO_COLOR;
  return (special === null || special === 'row' || special === 'col' || special === 'bomb') && isInt(color, 0, kinds - 1);
}

/** 값의 모양뿐 아니라 서로 맞는지도 본다. 하나라도 어긋나면 손상된 값으로 보고 null을 돌려준다. */
export function restore(value: unknown): GameState | null {
  if (typeof value !== 'object' || value === null) return null;
  const s = value as SavedGame;
  if (s.version !== VERSION || !isStage(s.stage)) return null;
  const { stage } = s;
  if (!isInt(s.rng, 0, 0xffffffff) || !isInt(s.score, 0, Infinity) || typeof s.movesAdded !== 'boolean') return null;
  if (!isInt(s.moves, 0, s.movesAdded ? ADDED_MOVES : stage.moves)) return null;
  if (!isList(s.board, CELLS) || !Array.from(s.board).every((block) => isBlock(block, stage.kinds))) return null;

  const firstIce = createIce(stage.ice);
  if (!isList(s.ice, CELLS) || !Array.from(s.ice).every((on, cell) => on === false || (on === true && firstIce[cell]))) return null;
  if (!isList(s.collected, COLOR_COUNT) || !Array.from(s.collected).every((n, color) => isInt(n, 0, color < stage.kinds ? Infinity : 0))) return null;
  // 블록과 얼음은 하나를 없앨 때마다 적어도 10점을 얻는다.
  const removed = Math.max(iceBrokenOf(s), s.collected.reduce((sum, n) => sum + n, 0));
  if (s.score % 10 !== 0 || findLines(s.board).length > 0) return null;

  const won = s.status === 'won';
  if (s.bonus !== (won ? bonusFor(s) : 0) || s.score - s.bonus < removed * 10) return null;
  if (s.status !== (isGoalMet(s) ? 'won' : s.moves === 0 ? 'lost' : 'playing')) return null;
  if (s.stars !== (won ? starsFor(stage, s.score) : 0)) return null;
  if (s.status === 'playing' && !findMove(s.board)) return null;
  return cloneState(s);
}
