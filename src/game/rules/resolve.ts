import type { Line } from './grid';
import {
  CELLS, COLS, FILL_ORDER, NO_COLOR, ROWS, cellAt, colOf, findLines, randomBlock, rowOf,
} from './grid';
import { randomInt } from './random';
import type { Block, Effect, GameState, Special, Step } from './types';

const BLOCK_SCORE = 10;
const MAX_CHAIN = 5;
const CREATE_SCORE: Record<Special, number> = { row: 50, col: 50, bomb: 80, rainbow: 150 };
const ALL_CELLS = Array.from({ length: CELLS }, (_, cell) => cell);

type Created = { cell: number; block: Block };
/** 무지개가 지울 색. 바꾼 블록으로 정해졌을 때만 있다. null이면 판 전체다. */
type RainbowTargets = Map<number, number | null>;

/**
 * 맞은 줄에서 생길 특수 블록을 정한다. 무지개, 폭탄, 줄 블록 순서로 만들고 한 줄은 한 번만 쓴다.
 * moved는 방금 움직인 두 칸이다. 연쇄에서는 비어 있어서 가운데 칸(4개면 앞쪽 가운데)에 생긴다.
 */
export function planSpecials(board: readonly Block[], lines: readonly Line[], moved: readonly number[]): Created[] {
  const created: Created[] = [];
  const used = new Set<Line>();
  const create = (cell: number | undefined, special: Special) => {
    if (cell === undefined) return;
    created.push({ cell, block: { color: special === 'rainbow' ? NO_COLOR : board[cell].color, special } });
  };
  /** 긴 줄 두 개가 만나 자리가 겹치면 그 줄의 다른 칸을 쓴다. 같은 색이 크게 뭉쳐 빈자리가 없으면 만들지 않는다. */
  const placeOn = ({ cells }: Line) => {
    const middle = cells[Math.floor((cells.length - 1) / 2)];
    return [...cells.filter((cell) => moved.includes(cell)), middle, ...cells].find((cell) => created.every((c) => c.cell !== cell));
  };

  for (const line of lines) {
    if (line.cells.length < 5) continue;
    used.add(line);
    create(placeOn(line), 'rainbow');
  }
  for (const across of lines) {
    if (across.dir !== 'row' || used.has(across)) continue;
    for (const down of lines) {
      if (down.dir !== 'col' || used.has(down)) continue;
      const cross = across.cells.find((cell) => down.cells.includes(cell));
      if (cross === undefined) continue;
      used.add(across).add(down);
      create(cross, 'bomb');
      break;
    }
  }
  for (const line of lines) {
    if (line.cells.length === 4 && !used.has(line)) create(placeOn(line), line.dir);
  }
  return created;
}

function cellsOf(state: GameState, cell: number, special: Special, color: number | null): number[] {
  const row = rowOf(cell);
  const col = colOf(cell);
  switch (special) {
    case 'row': return Array.from({ length: COLS }, (_, i) => cellAt(row, i));
    case 'col': return Array.from({ length: ROWS }, (_, i) => cellAt(i, col));
    case 'bomb': return ALL_CELLS.filter((c) => Math.abs(rowOf(c) - row) <= 1 && Math.abs(colOf(c) - col) <= 1);
    case 'rainbow': return color === null ? [...ALL_CELLS] : ALL_CELLS.filter((c) => c === cell || state.board[c].color === color);
  }
}

/** 시작 칸에서 특수 블록의 효과를 끝까지 퍼뜨린다. 휘말린 무지개는 난수로 색을 고른다. */
function spread(state: GameState, start: readonly number[], targets: RainbowTargets) {
  const hit = new Set([...start].sort((a, b) => a - b));
  const effects: Effect[] = [];
  // Set은 도는 중에 더한 칸도 이어서 돈다.
  for (const cell of hit) {
    const { special } = state.board[cell];
    if (!special) continue;
    const color = special !== 'rainbow' ? null : targets.has(cell) ? targets.get(cell)! : randomInt(state, state.stage.kinds);
    const cells = cellsOf(state, cell, special, color);
    effects.push(special === 'rainbow' ? { cell, special, cells, color } : { cell, special, cells });
    for (const c of cells) hit.add(c);
  }
  return { cells: [...hit].sort((a, b) => a - b), effects };
}

/** 한 단계를 처리한다: 제거, 특수 생성, 낙하, 채우기. */
function runStage(state: GameState, chain: number, start: readonly number[], created: Created[], targets: RainbowTargets): Step[] {
  const { cells, effects } = spread(state, start, targets);
  const iceBroken = cells.filter((cell) => state.ice[cell]);
  for (const cell of iceBroken) state.ice[cell] = false;
  for (const cell of cells) {
    const { color } = state.board[cell];
    if (color !== NO_COLOR) state.collected[color]++;
  }
  const score = cells.length * BLOCK_SCORE * Math.min(chain, MAX_CHAIN);
  const createScore = created.reduce((sum, { block }) => sum + CREATE_SCORE[block.special!], 0);
  state.score += score + createScore;

  const board: (Block | null)[] = [...state.board];
  for (const cell of cells) board[cell] = null;
  for (const { cell, block } of created) board[cell] = block;

  const falls: { from: number; to: number }[] = [];
  for (let col = 0; col < COLS; col++) {
    let to = ROWS - 1;
    for (let row = ROWS - 1; row >= 0; row--) {
      const block = board[cellAt(row, col)];
      if (!block) continue;
      if (row !== to) {
        board[cellAt(to, col)] = block;
        board[cellAt(row, col)] = null;
        falls.push({ from: cellAt(row, col), to: cellAt(to, col) });
      }
      to--;
    }
  }
  const fills: Created[] = [];
  for (const cell of FILL_ORDER) {
    if (board[cell]) continue;
    const block = randomBlock(state, state.stage.kinds);
    board[cell] = block;
    fills.push({ cell, block });
  }
  state.board = board as Block[];

  const steps: Step[] = [{ type: 'remove', chain, cells, effects, iceBroken, score }];
  if (created.length) steps.push({ type: 'create', blocks: created, score: createScore });
  if (falls.length) steps.push({ type: 'fall', blocks: falls });
  if (fills.length) steps.push({ type: 'fill', blocks: fills });
  return steps;
}

/** first가 있으면 그 칸부터, 없으면 맞은 줄부터 지우고 더 맞는 것이 없을 때까지 되풀이한다. state를 직접 바꾼다. */
export function resolveBoard(state: GameState, { first, targets = new Map(), moved = [] }: { first?: number[]; targets?: RainbowTargets; moved?: number[] }): Step[] {
  const steps: Step[] = [];
  let chain = 1;
  if (first) steps.push(...runStage(state, chain++, first, [], targets));
  for (let lines = findLines(state.board); lines.length > 0; lines = findLines(state.board)) {
    const created = planSpecials(state.board, lines, chain === 1 ? moved : []);
    steps.push(...runStage(state, chain++, lines.flatMap((line) => line.cells), created, new Map()));
  }
  return steps;
}
