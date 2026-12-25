import { CELLS, NO_COLOR, cellAt, colOf, findLines, rowOf } from '../src/game/rules/grid';
import type { Block, GameState, Special, Stage, Step } from '../src/game/rules';
import { createGame } from '../src/game/rules';

/** 테스트 도중 끝나지 않는 스테이지. */
export const LONG: Stage = { id: 99, kinds: 6, moves: 50, ice: 0, goal: { score: 9_999_990 }, stars: [1, 2] };

export type Put = [row: number, col: number, color: number, special?: Special];
/** 0~4색이 어긋나게 깔려 맞는 줄이 없는 판. 5(보라)는 없어서 표시용으로 쓴다. */
export const plainBoard = (puts: Put[] = []): Block[] => {
  const board: Block[] = Array.from({ length: CELLS }, (_, c) => ({ color: (rowOf(c) * 2 + colOf(c)) % 5, special: null }));
  for (const [row, col, color, special = null] of puts) board[cellAt(row, col)] = { color: special === 'rainbow' ? NO_COLOR : color, special };
  if (findLines(board).length) throw new Error('시작 판에 이미 맞는 줄이 있다');
  return board;
};
export const stateOf = (puts: Put[], stage = LONG, seed = 1): GameState => ({ ...createGame(stage, seed), board: plainBoard(puts) });

export const stepsOf = <T extends Step['type']>(steps: Step[], type: T) => steps.filter((s): s is Extract<Step, { type: T }> => s.type === type);
export const sorted = (cells: Iterable<number>) => [...new Set(cells)].sort((a, b) => a - b);
export const line = (dir: 'row' | 'col', fixed: number, from: number, count: number) =>
  Array.from({ length: count }, (_, i) => (dir === 'row' ? cellAt(fixed, from + i) : cellAt(from + i, fixed)));
