/** 7열 8행 퍼즐판의 규칙. 화면과 저장을 모르는 순수 함수만 둔다. */
export const COLS = 7;
export const ROWS = 8;
export const COLORS = 6;
export const RAINBOW = -2;
const EMPTY = -1;

export type Special = '' | 'h' | 'v' | 'bomb';
export type Rng = () => number;
/** 색 번호(0~5) 또는 RAINBOW. [행][열] 순서. */
export type Grid = number[][];
export type Cell = [row: number, col: number];
export interface Run { dir: 'h' | 'v'; cells: Cell[] }
export interface Tile { color: number; row: number; col: number; special: Special }

export function seededRng(seed: number): Rng {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const randomColor = (rng: Rng) => Math.floor(rng() * COLORS);

/** 가로나 세로로 같은 색이 3개 이상 이어진 줄을 모두 찾는다. */
export function findRuns(grid: Grid): Run[] {
  const out: Run[] = [];
  const scan = (lines: number, length: number, at: (i: number, j: number) => number, dir: Run['dir']) => {
    for (let i = 0; i < lines; i++) {
      let start = 0;
      for (let j = 1; j <= length; j++) {
        const color = at(i, start);
        if (j < length && color >= 0 && at(i, j) === color) continue;
        if (j - start >= 3 && color >= 0) {
          const cells: Cell[] = [];
          for (let q = start; q < j; q++) cells.push(dir === 'h' ? [i, q] : [q, i]);
          out.push({ dir, cells });
        }
        start = j;
      }
    }
  };
  scan(ROWS, COLS, (i, j) => grid[i][j], 'h');
  scan(COLS, ROWS, (i, j) => grid[j][i], 'v');
  return out;
}

/** 옮길 수 있는 자리 하나. 없으면 null. */
export function findMove(grid: Grid): [Cell, Cell] | null {
  const g = grid.map((row) => [...row]);
  for (let r = 0; r < ROWS; r++) {
    for (let k = 0; k < COLS; k++) {
      for (const [y, x] of [[r, k + 1], [r + 1, k]]) {
        if (y >= ROWS || x >= COLS) continue;
        if (g[r][k] === RAINBOW || g[y][x] === RAINBOW) return [[r, k], [y, x]];
        [g[r][k], g[y][x]] = [g[y][x], g[r][k]];
        const ok = findRuns(g).length > 0;
        [g[r][k], g[y][x]] = [g[y][x], g[r][k]];
        if (ok) return [[r, k], [y, x]];
      }
    }
  }
  return null;
}

/** 이미 맞춰진 줄이 없고 옮길 자리가 있는 판을 만든다. */
export function createGrid(rng: Rng): Grid {
  for (;;) {
    const g: Grid = [];
    for (let r = 0; r < ROWS; r++) {
      g.push([]);
      for (let k = 0; k < COLS; k++) {
        let c: number;
        do c = randomColor(rng);
        while ((k > 1 && g[r][k - 1] === c && g[r][k - 2] === c) || (r > 1 && g[r - 1][k] === c && g[r - 2][k] === c));
        g[r].push(c);
      }
    }
    if (findMove(g)) return g;
  }
}

export const tilesOf = (grid: Grid): Tile[] => grid.flatMap((line, row) => line.map((color, col) => ({ color, row, col, special: '' as Special })));

/** 칸마다 놓인 블록의 배열 번호. */
export function indexMap(tiles: Tile[]): number[][] {
  const map = Array.from({ length: ROWS }, () => Array<number>(COLS).fill(EMPTY));
  tiles.forEach((t, i) => {
    if (t.row >= 0) map[t.row][t.col] = i;
  });
  return map;
}

export const gridOf = (tiles: Tile[], map = indexMap(tiles)): Grid => map.map((row) => row.map((i) => (i < 0 ? EMPTY : tiles[i].color)));

export type Birth = [index: number, kind: Exclude<Special, ''> | 'rainbow'];

/** 맞춘 줄에서 지울 블록과 새로 생길 특수 블록을 정한다. preferred는 방금 옮긴 블록이다. */
export function resolveRuns(runs: Run[], map: number[][], preferred: number[]): { hit: Set<number>; births: Birth[] } {
  const hit = new Set<number>();
  const births: Birth[] = [];
  for (const { cells } of runs) {
    for (const [r, k] of cells) {
      const i = map[r][k];
      if (hit.has(i)) births.push([i, 'bomb']);
      hit.add(i);
    }
  }
  for (const { cells, dir } of runs) {
    if (cells.length < 4) continue;
    const ids = cells.map(([r, k]) => map[r][k]);
    if (births.some(([i]) => ids.includes(i))) continue;
    births.push([ids.find((i) => preferred.includes(i)) ?? ids[1], cells.length > 4 ? 'rainbow' : dir]);
  }
  return { hit, births };
}

export interface Blast { kind: Exclude<Special, ''>; row: number; col: number }

/** 특수 블록이 함께 지우는 칸을 연쇄까지 더한다. */
export function spreadBlasts(tiles: Tile[], map: number[][], start: Set<number>): { hit: Set<number>; blasts: Blast[] } {
  const hit = new Set(start);
  const blasts: Blast[] = [];
  const queue = [...start];
  const add = (r: number, k: number) => {
    const i = map[r]?.[k] ?? EMPTY;
    if (i >= 0 && !hit.has(i)) {
      hit.add(i);
      queue.push(i);
    }
  };
  while (queue.length) {
    const { special, row, col } = tiles[queue.pop()!];
    if (!special) continue;
    blasts.push({ kind: special, row, col });
    if (special === 'h') for (let k = 0; k < COLS; k++) add(row, k);
    if (special === 'v') for (let r = 0; r < ROWS; r++) add(r, col);
    if (special === 'bomb') for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) add(row + y, col + x);
  }
  return { hit, blasts };
}

/** 자리만 섞는다. 200번 넘게 실패하면 색도 새로 뽑는다. */
export function shuffled(tiles: Tile[], rng: Rng): Tile[] {
  for (let n = 0; n < 300; n++) {
    const cells = tiles.map((t) => [t.row, t.col]);
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }
    const next = tiles.map((t, i) => ({ ...t, row: cells[i][0], col: cells[i][1], color: n > 200 && t.color >= 0 ? randomColor(rng) : t.color }));
    const grid = gridOf(next);
    if (!findRuns(grid).length && findMove(grid)) return next;
  }
  return tiles;
}

export const starsFor = (movesLeft: number) => (movesLeft >= 8 ? 3 : movesLeft >= 3 ? 2 : 1);
