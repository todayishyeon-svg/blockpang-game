import type { RandomSource } from './random';
import { randomInt } from './random';
import type { Block } from './types';

export const COLS = 7;
export const ROWS = 8;
export const CELLS = COLS * ROWS;
export const NO_COLOR = -1;
const SHUFFLE_TRIES = 200;

export const cellAt = (row: number, col: number) => row * COLS + col;
export const rowOf = (cell: number) => Math.floor(cell / COLS);
export const colOf = (cell: number) => cell % COLS;
export const isCell = (cell: number) => Number.isInteger(cell) && cell >= 0 && cell < CELLS;
export const areNeighbors = (a: number, b: number) =>
  isCell(a) && isCell(b) && Math.abs(rowOf(a) - rowOf(b)) + Math.abs(colOf(a) - colOf(b)) === 1;

export interface Line { dir: 'row' | 'col'; cells: number[] }

/** 같은 색이 3개 이상 이어진 줄. 가로줄을 위에서부터, 그다음 세로줄을 왼쪽부터 찾는다. */
export function findLines(board: readonly Block[]): Line[] {
  const lines: Line[] = [];
  const scan = (dir: Line['dir'], count: number, length: number, at: (line: number, i: number) => number) => {
    for (let line = 0; line < count; line++) {
      let start = 0;
      for (let i = 1; i <= length; i++) {
        const { color } = board[at(line, start)];
        if (i < length && board[at(line, i)].color === color) continue;
        if (color !== NO_COLOR && i - start >= 3) lines.push({ dir, cells: Array.from({ length: i - start }, (_, n) => at(line, start + n)) });
        start = i;
      }
    }
  };
  scan('row', ROWS, COLS, (row, col) => cellAt(row, col));
  scan('col', COLS, ROWS, (col, row) => cellAt(row, col));
  return lines;
}

export function swapped(board: readonly Block[], a: number, b: number): Block[] {
  const next = [...board];
  [next[a], next[b]] = [board[b], board[a]];
  return next;
}

/** 맞추지 않아도 발동하는 교환. 무지개는 어떤 블록과도, 나머지 특수 블록은 특수 블록끼리 된다. */
export const isCombo = (a: Block, b: Block) => a.special === 'rainbow' || b.special === 'rainbow' || (a.special !== null && b.special !== null);

/** 이웃한 두 칸을 바꾸면 줄이 생기는지. 바뀐 두 칸을 지나는 줄만 본다. */
export function swapMakesLine(board: readonly Block[], a: number, b: number): boolean {
  const colorAt = (cell: number) => board[cell === a ? b : cell === b ? a : cell].color;
  return [a, b].some((cell) => {
    const color = colorAt(cell);
    if (color === NO_COLOR) return false;
    const row = rowOf(cell);
    const col = colOf(cell);
    const reach = (dy: number, dx: number) => {
      let n = 0;
      for (let y = row + dy, x = col + dx; y >= 0 && y < ROWS && x >= 0 && x < COLS && colorAt(cellAt(y, x)) === color; y += dy, x += dx) n++;
      return n;
    };
    return reach(0, -1) + reach(0, 1) >= 2 || reach(-1, 0) + reach(1, 0) >= 2;
  });
}

/** 가능한 이동 하나. 위에서부터 찾고, 없으면 null이다. */
export function findMove(board: readonly Block[]): { from: number; to: number } | null {
  for (let from = 0; from < CELLS; from++) {
    for (const to of [from + 1, from + COLS]) {
      if (!areNeighbors(from, to)) continue;
      if (isCombo(board[from], board[to]) || swapMakesLine(board, from, to)) return { from, to };
    }
  }
  return null;
}

/** 맞는 줄이 없고 가능한 이동이 있는 판. */
export const isPlayable = (board: readonly Block[]) => findLines(board).length === 0 && findMove(board) !== null;

export const randomBlock = (source: RandomSource, kinds: number): Block => ({ color: randomInt(source, kinds), special: null });

/** 빈칸을 채우는 순서. 0열부터 6열까지, 각 열은 위에서 아래로 간다. */
export const FILL_ORDER: readonly number[] = Array.from({ length: CELLS }, (_, i) => cellAt(i % ROWS, Math.floor(i / ROWS)));

export function createBoard(source: RandomSource, kinds: number): Block[] {
  const board: Block[] = [];
  do {
    for (const cell of FILL_ORDER) {
      const row = rowOf(cell);
      const col = colOf(cell);
      do board[cell] = randomBlock(source, kinds);
      while (
        (row > 1 && [1, 2].every((n) => board[cellAt(row - n, col)].color === board[cell].color)) ||
        (col > 1 && [1, 2].every((n) => board[cellAt(row, col - n)].color === board[cell].color))
      );
    }
  } while (!isPlayable(board));
  return board;
}

/** 블록의 자리만 섞는다. 200번 안에 놀 수 있는 판이 안 나오면 새로 만든다. */
export function shuffleBoard(source: RandomSource, board: readonly Block[], kinds: number): { board: Block[]; rebuilt: boolean } {
  const next = [...board];
  for (let n = 0; n < SHUFFLE_TRIES; n++) {
    for (let i = CELLS - 1; i > 0; i--) {
      const j = randomInt(source, i + 1);
      [next[i], next[j]] = [next[j], next[i]];
    }
    if (isPlayable(next)) return { board: next, rebuilt: false };
  }
  return { board: createBoard(source, kinds), rebuilt: true };
}

/** 얼음이 깔리는 순서. 5번째 줄을 채운 뒤 4번째와 6번째 줄을 가운데 열부터 번갈아 채운다. */
const FROM_CENTER = [3, 2, 4, 1, 5, 0, 6];
const ICE_ORDER = [...FROM_CENTER.map((col) => cellAt(4, col)), ...FROM_CENTER.flatMap((col) => [cellAt(3, col), cellAt(5, col)])];
export const MAX_ICE = ICE_ORDER.length;
export const createIce = (count: number): boolean[] => {
  const ice = Array<boolean>(CELLS).fill(false);
  for (const cell of ICE_ORDER.slice(0, count)) ice[cell] = true;
  return ice;
};
