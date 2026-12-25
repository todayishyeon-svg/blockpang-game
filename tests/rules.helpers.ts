import { CELLS, NO_COLOR, cellAt, colOf, findLines, rowOf } from '../src/game/rules/grid';
import type { Block, GameState, Special, Stage, Step } from '../src/game/rules';
import { createGame } from '../src/game/rules';

/** PRD "스테이지 10개" */
export const STAGES: Stage[] = [
  { id: 1, kinds: 5, moves: 15, ice: 0, goal: { score: 1000 }, stars: [1900, 2300] },
  { id: 2, kinds: 5, moves: 18, ice: 0, goal: { collect: { 0: 20 } }, stars: [2500, 3200] },
  { id: 3, kinds: 5, moves: 18, ice: 0, goal: { collect: { 1: 20, 4: 20 } }, stars: [2700, 3500] },
  { id: 4, kinds: 6, moves: 26, ice: 0, goal: { collect: { 0: 18, 1: 18, 3: 18 } }, stars: [2600, 3200] },
  { id: 5, kinds: 6, moves: 20, ice: 0, goal: { score: 1500 }, stars: [2100, 2600] },
  { id: 6, kinds: 6, moves: 24, ice: 0, goal: { collect: { 2: 18, 5: 18 } }, stars: [2400, 3000] },
  { id: 7, kinds: 6, moves: 27, ice: 10, goal: { ice: 10 }, stars: [2700, 3300] },
  { id: 8, kinds: 6, moves: 27, ice: 15, goal: { ice: 15 }, stars: [2700, 3400] },
  { id: 9, kinds: 6, moves: 28, ice: 12, goal: { ice: 12, collect: { 4: 20 } }, stars: [2800, 3500] },
  { id: 10, kinds: 6, moves: 30, ice: 20, goal: { ice: 20, score: 2200 }, stars: [3100, 3800] },
];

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
