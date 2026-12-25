import { describe, expect, it } from 'vitest';
import type { Grid, Tile } from '../src/game/rules/board';
import {
  COLS, RAINBOW, ROWS, createGrid, findMove, findRuns, gridOf, indexMap, resolveRuns, seededRng, shuffled, spreadBlasts, starsFor, tilesOf,
} from '../src/game/rules/board';

/** 맞춰진 줄도 옮길 자리도 없는 판. */
const still = (): Grid => Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, k) => (r * 2 + k) % 6));
const withCells = (cells: [number, number, number][]) => {
  const g = still();
  for (const [r, k, c] of cells) g[r][k] = c;
  return g;
};
const at = (r: number, k: number) => r * COLS + k;

describe('판 만들기', () => {
  it.each([1, 2, 3, 40, 500])('씨앗 %i: 맞춰진 줄이 없고 옮길 자리가 있다', (seed) => {
    const g = createGrid(seededRng(seed));
    expect([g.length, g[0].length]).toEqual([ROWS, COLS]);
    expect(findRuns(g)).toEqual([]);
    expect(findMove(g)).not.toBeNull();
    expect(createGrid(seededRng(seed))).toEqual(g);
  });

  it('섞어도 블록 수는 그대로이고 바로 놀 수 있다', () => {
    const tiles = tilesOf(createGrid(seededRng(7)));
    const next = shuffled(tiles, seededRng(8));
    const colors = (t: Tile[]) => t.map((x) => x.color).sort();
    expect(colors(next)).toEqual(colors(tiles));
    expect(new Set(next.map((t) => at(t.row, t.col))).size).toBe(56);
    expect(findRuns(gridOf(next))).toEqual([]);
    expect(findMove(gridOf(next))).not.toBeNull();
  });
});

describe('맞추기', () => {
  it('막힌 판에서는 옮길 자리가 없고, 무지개가 있으면 있다', () => {
    expect(findRuns(still())).toEqual([]);
    expect(findMove(still())).toBeNull();
    expect(findMove(withCells([[3, 3, RAINBOW]]))).not.toBeNull();
  });

  const birthsOf = (g: Grid, preferred: number[] = []) => resolveRuns(findRuns(g), indexMap(tilesOf(g)), preferred).births;

  it('4개는 줄 폭탄, 5개는 무지개, 겹친 모양은 폭탄이 된다', () => {
    const row = (n: number) => withCells(Array.from({ length: n }, (_, k) => [0, k + 1, 5] as [number, number, number]));
    // still()의 0행은 0~5,0이라 5번 칸이 이미 5다. 그래서 1~4를 채우면 5개가 된다.
    expect(birthsOf(row(4))).toEqual([[at(0, 2), 'rainbow']]);
    const four = withCells([[0, 0, 3], [0, 1, 3], [0, 2, 3]]);
    expect(birthsOf(four)).toEqual([[at(0, 1), 'h']]);
    expect(birthsOf(four, [at(0, 3)])).toEqual([[at(0, 3), 'h']]);
    const corner = withCells([[0, 0, 3], [0, 1, 3], [0, 2, 3], [0, 3, 1], [1, 0, 3], [2, 0, 3], [3, 0, 1]]);
    expect(birthsOf(corner)).toEqual([[at(0, 0), 'bomb']]);
  });

  it('특수 블록은 서로 연쇄한다', () => {
    const tiles = tilesOf(still());
    tiles[at(2, 3)].special = 'h';
    tiles[at(2, 6)].special = 'v';
    const { hit, blasts } = spreadBlasts(tiles, indexMap(tiles), new Set([at(2, 3)]));
    expect(hit.size).toBe(COLS + ROWS - 1);
    expect(blasts.map((b) => b.kind)).toEqual(['h', 'v']);
    tiles[at(0, 0)].special = 'bomb';
    expect(spreadBlasts(tiles, indexMap(tiles), new Set([at(0, 0)])).hit.size).toBe(4);
  });
});

it('남은 이동으로 별을 매긴다', () => {
  expect([0, 2, 3, 7, 8, 15].map(starsFor)).toEqual([1, 1, 2, 2, 3, 3]);
});
