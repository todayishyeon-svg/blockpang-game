import { describe, expect, it } from 'vitest';
import type { Block, GameState, Special, Stage } from '../src/game/rules';
import { addMoves, applyMove, createGame, findHint, restore, serialize, useHammer, useShuffle } from '../src/game/rules';
import { CELLS, areNeighbors, cellAt as at, findLines, findMove, isPlayable, swapMakesLine, swapped } from '../src/game/rules/grid';
import { STAGES } from '../src/data/stages';
import { planSpecials } from '../src/game/rules/resolve';
import type { Put } from './rules.helpers';
import { LONG, line, plainBoard, sorted, stateOf, stepsOf } from './rules.helpers';

const P = 5;
const first = (state: GameState, from: number, to: number) => {
  const result = applyMove(state, from, to);
  expect(result.ok).toBe(true);
  const [remove] = stepsOf(result.steps, 'remove');
  const next = result.steps[result.steps.indexOf(remove) + 1];
  return { ...result, remove, created: next.type === 'create' ? next : null };
};
const ice = (...cells: number[]) => Array.from({ length: CELLS }, (_, c) => cells.includes(c));

describe('첫 판', () => {
  it('맞는 줄이 없고 가능한 이동이 있으며, 시드가 같으면 같다', () => {
    for (let seed = 0; seed < 300; seed++) {
      const stage = STAGES[seed % 10];
      const game = createGame(stage, seed);
      expect(game.board).toHaveLength(CELLS);
      expect(isPlayable(game.board)).toBe(true);
      expect(game.board.every((b) => b.special === null && b.color >= 0 && b.color < stage.kinds)).toBe(true);
      expect(createGame(stage, seed)).toEqual(game);
    }
    expect(createGame(LONG, 1).board).not.toEqual(createGame(LONG, 2).board);
  });

  it('얼음은 5번째 줄을 채운 뒤 4번째와 6번째 줄을 가운데 열부터 채운다', () => {
    const cellsWith = (count: number) => createGame({ ...LONG, ice: count }, 1).ice.flatMap((on, cell) => (on ? [cell] : []));
    expect(cellsWith(7)).toEqual(line('row', 4, 0, 7));
    expect(cellsWith(10)).toEqual(sorted([...line('row', 4, 0, 7), at(3, 3), at(5, 3), at(3, 2)]));
    expect(cellsWith(21)).toEqual(line('row', 3, 0, 7).concat(line('row', 4, 0, 7), line('row', 5, 0, 7)));
  });

  it('잘못된 스테이지는 거절한다', () => {
    const bad = [{ ...LONG, goal: {} }, { ...LONG, kinds: 5, goal: { collect: { 5: 3 } } }, { ...LONG, goal: { ice: 1 } }, { ...LONG, ice: 22 }, { ...LONG, moves: 0 }, { ...LONG, stars: Array(2) }];
    for (const stage of bad) expect(() => createGame(stage as Stage, 1)).toThrow(RangeError);
  });
});

describe('맞춤과 특수 블록 만들기', () => {
  it('3개는 30점이고 특수 블록이 생기지 않는다', () => {
    const r = first(stateOf([[4, 0, P], [4, 1, P], [5, 2, P]]), at(5, 2), at(4, 2));
    expect(r.remove).toEqual({ type: 'remove', chain: 1, cells: line('row', 4, 0, 3), effects: [], iceBroken: [], score: 30 });
    expect(r.created).toBeNull();
    expect(r.state.moves).toBe(49);
    expect(r.state.collected[P]).toBeGreaterThanOrEqual(3);
  });

  it.each<[string, Put[], number, number, Special, number, number[]]>([
    ['가로 4개는 가로줄', [[4, 0, P], [4, 1, P], [5, 2, P], [4, 3, P]], at(5, 2), at(4, 2), 'row', 50, line('row', 4, 0, 4)],
    ['세로 4개는 세로줄', [[1, 3, P], [2, 3, P], [3, 4, P], [4, 3, P]], at(3, 4), at(3, 3), 'col', 50, line('col', 3, 1, 4)],
    ['가로 5개는 무지개', [[4, 0, P], [4, 1, P], [5, 2, P], [4, 3, P], [4, 4, P]], at(5, 2), at(4, 2), 'rainbow', 150, line('row', 4, 0, 5)],
    ['세로 5개는 무지개', [[1, 3, P], [2, 3, P], [3, 4, P], [4, 3, P], [5, 3, P]], at(3, 4), at(3, 3), 'rainbow', 150, line('col', 3, 1, 5)],
  ])('%s 블록이 움직인 칸에 생긴다', (_, puts, from, to, special, score, cells) => {
    const { remove, created } = first(stateOf(puts), from, to);
    expect(remove.cells).toEqual(cells);
    expect(remove.score).toBe(cells.length * 10);
    expect(created).toEqual({ type: 'create', score, blocks: [{ cell: to, block: { color: special === 'rainbow' ? -1 : P, special } }] });
  });

  it.each<[string, Put[], number, number, number]>([
    ['ㄱ자', [[2, 2, P], [2, 3, P], [1, 4, P], [3, 4, P], [4, 4, P]], at(1, 4), at(2, 4), 5],
    ['T자', [[2, 2, P], [2, 4, P], [3, 3, P], [4, 3, P], [1, 3, P]], at(1, 3), at(2, 3), 5],
    ['4개짜리 줄이 낀 T자', [[2, 1, P], [2, 3, P], [2, 4, P], [1, 2, P], [3, 2, P], [4, 2, P]], at(1, 2), at(2, 2), 6],
  ])('%s 모양은 만나는 칸에 폭탄 하나만 생긴다', (_, puts, from, cross, count) => {
    const { remove, created } = first(stateOf(puts), from, cross);
    expect(remove.cells).toHaveLength(count);
    expect(created).toEqual({ type: 'create', score: 80, blocks: [{ cell: cross, block: { color: P, special: 'bomb' } }] });
  });

  it('연쇄에서 만난 줄도 만나는 칸에 폭탄이 생긴다', () => {
    // 망치로 (6,2)를 없애면 2열이 한 칸 내려와 (6,2)에서 가로와 세로가 만난다.
    const { steps } = useHammer(stateOf([[6, 0, P], [6, 1, P], [5, 2, P], [4, 2, P], [7, 2, P]]), at(6, 2));
    expect(stepsOf(steps, 'create')[0].blocks[0]).toEqual({ cell: at(6, 2), block: { color: P, special: 'bomb' } });
  });

  it('한 줄 5개가 세로줄과 만나도 무지개 하나만 생긴다', () => {
    const { remove, created } = first(stateOf([[4, 0, P], [4, 1, P], [4, 3, P], [4, 4, P], [3, 2, P], [5, 2, P], [6, 2, P]]), at(3, 2), at(4, 2));
    expect(remove.cells).toHaveLength(7);
    expect(created?.blocks).toEqual([{ cell: at(4, 2), block: { color: -1, special: 'rainbow' } }]);
  });

  it('두 칸이 각각 줄을 만들면 특수 블록도 따로 생긴다', () => {
    const puts: Put[] = [[4, 0, P], [4, 1, P], [5, 2, P], [4, 3, P], [4, 2, 1], [5, 1, 1], [5, 3, 1], [5, 4, 1]];
    const { created } = first(stateOf(puts), at(5, 2), at(4, 2));
    expect(created?.blocks.map((b) => [b.cell, b.block.special])).toEqual([[at(4, 2), 'row'], [at(5, 2), 'row']]);
  });

  it.each([[4, 5], [5, 4], [5, 5], [7, 7], [8, 7]])('같은 색이 %i×%i로 뭉쳐도 겹치지 않는 칸에만 특수 블록이 생긴다', (rows, cols) => {
    const board = plainBoard();
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) board[at(r, c)] = { color: P, special: null };
    for (const moved of [[], [at(1, 1), at(1, 2)]]) {
      const cells = planSpecials(board, findLines(board), moved).map((b) => b.cell);
      expect(cells.every((cell) => Number.isInteger(cell) && board[cell].color === P)).toBe(true);
      expect(new Set(cells).size).toBe(cells.length);
      expect(cells.length).toBeGreaterThan(0);
    }
  });

  it('무지개로 색 하나를 지운 뒤 4×5로 뭉쳐도 끝까지 처리한다', () => {
    const board: Block[] = Array.from({ length: CELLS }, (_, cell) => {
      const [r, c] = [Math.floor(cell / 7), cell % 7];
      return { color: c < 5 ? ((r - c + 8) % 4 < 2 ? 0 : 1) : 2 + ((r * 2 + c - 5) % 4), special: null };
    });
    board[5] = { color: -1, special: 'rainbow' };
    board[6] = { color: 1, special: null };
    const { ok, state, steps } = applyMove({ ...createGame(LONG, 1), board }, 5, 6);
    expect(ok).toBe(true);
    expect(stepsOf(steps, 'create')[0].blocks.length).toBeGreaterThan(3);
    expect(Object.keys(state.board)).toHaveLength(CELLS);
  });

  it('연쇄에서 생긴 특수 블록은 줄의 가운데 칸에 놓인다', () => {
    // 망치로 (6,2)를 없애면 위의 보라가 한 칸 내려와 7번째 줄에서 가로 5개가 된다.
    const { steps } = useHammer(stateOf([[6, 0, P], [6, 1, P], [5, 2, P], [6, 3, P], [6, 4, P]]), at(6, 2));
    expect(stepsOf(steps, 'remove')[1]).toMatchObject({ chain: 2, score: 100 });
    expect(stepsOf(steps, 'create')[0]).toMatchObject({ score: 150, blocks: [{ cell: at(6, 2), block: { special: 'rainbow' } }] });
    const four = useHammer(stateOf([[6, 0, P], [6, 1, P], [5, 2, P], [6, 3, P]]), at(6, 2));
    expect(stepsOf(four.steps, 'create')[0].blocks[0].cell).toBe(at(6, 1));
  });
});

const row = (r: number) => line('row', r, 0, 7);
const col = (c: number) => line('col', c, 0, 8);
const around = (r: number, c: number) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => at(r + y, c + x)));
const area: Record<'row' | 'col' | 'bomb', (r: number, c: number) => number[]> = { row: (r) => row(r), col: (_, c) => col(c), bomb: around };

describe('특수 블록 발동', () => {
  const kinds = ['row', 'col', 'bomb'] as const;
  it.each(kinds.flatMap((a) => kinds.map((b) => [a, b] as const)))('%s + %s: 바뀐 자리에서 둘 다 발동한다', (a, b) => {
    const { remove, created, state } = first(stateOf([[3, 2, P, a], [3, 3, 0, b]]), at(3, 2), at(3, 3));
    expect(remove.cells).toEqual(sorted([...area[a](3, 3), ...area[b](3, 2)]));
    expect(remove.effects.map((e) => [e.cell, e.special])).toEqual([[at(3, 2), b], [at(3, 3), a]]);
    expect(remove.score).toBe(remove.cells.length * 10);
    expect(created).toBeNull();
    expect(state.moves).toBe(49);
  });

  it('무지개 + 일반: 그 색을 모두 제거한다', () => {
    const state = stateOf([[3, 3, 0, 'rainbow'], [3, 4, P], [0, 0, P], [7, 6, P]]);
    for (const [from, to] of [[at(3, 3), at(3, 4)], [at(3, 4), at(3, 3)]]) {
      const { remove } = first(state, from, to);
      expect(remove.cells).toEqual(sorted([at(0, 0), at(3, 3), at(3, 4), at(7, 6)]));
      expect(remove.effects).toMatchObject([{ special: 'rainbow', color: P }]);
    }
  });

  it.each(kinds)('무지개 + %s: 그 색을 모두 제거하고 상대도 발동한다', (kind) => {
    const { remove } = first(stateOf([[3, 3, 0, 'rainbow'], [3, 4, P, kind], [0, 0, P]]), at(3, 3), at(3, 4));
    expect(remove.cells).toEqual(sorted([at(0, 0), at(3, 3), at(3, 4), ...area[kind](3, 3)]));
  });

  it('무지개 + 무지개: 판 전체를 제거한다', () => {
    const { remove, state } = first(stateOf([[3, 3, 0, 'rainbow'], [3, 4, 0, 'rainbow'], [0, 0, P, 'bomb']]), at(3, 3), at(3, 4));
    expect(remove.cells).toHaveLength(CELLS);
    expect(remove.score).toBe(560);
    expect(isPlayable(state.board)).toBe(true);
  });

  it('맞춘 줄에 든 특수 블록이 발동하고, 휘말린 것도 이어서 발동한다', () => {
    const { remove } = first(stateOf([[4, 0, P], [4, 1, P, 'row'], [5, 2, P], [4, 6, 0, 'col'], [1, 6, 1, 'bomb']]), at(5, 2), at(4, 2));
    expect(remove.effects.map((e) => e.special)).toEqual(['row', 'col', 'bomb']);
    expect(remove.cells).toEqual(sorted([...row(4), ...col(6), ...[0, 1, 2].flatMap((r) => [at(r, 5), at(r, 6)])]));
  });

  it('휘말린 무지개는 난수로 고른 색을 모두 제거한다', () => {
    const colors = new Set<number>();
    for (let seed = 0; seed < 60; seed++) {
      const state = stateOf([[4, 0, P, 'row'], [4, 6, 0, 'rainbow']], LONG, seed);
      const [remove] = stepsOf(useHammer(state, at(4, 0)).steps, 'remove');
      const color = remove.effects[1].color!;
      colors.add(color);
      expect(remove.cells).toEqual(sorted([...row(4), ...state.board.flatMap((b, c) => (b.color === color ? [c] : []))]));
    }
    expect(sorted(colors)).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe('낙하와 채우기', () => {
  it('제거한 칸 위의 블록이 내려오고 빈칸은 0열부터 위에서 아래로 채운다', () => {
    const { steps } = first(stateOf([[4, 0, P], [4, 1, P], [5, 2, P]]), at(5, 2), at(4, 2));
    expect(stepsOf(steps, 'fall')[0].blocks).toEqual([0, 1, 2].flatMap((c) => [3, 2, 1, 0].map((r) => ({ from: at(r, c), to: at(r + 1, c) }))));
    expect(stepsOf(steps, 'fill')[0].blocks.map((b) => b.cell)).toEqual([0, 1, 2]);
    const three = first(stateOf([[1, 0, P], [2, 0, P], [3, 1, P], [5, 3, P]]), at(3, 1), at(3, 0));
    expect(stepsOf(three.steps, 'fill')[0].blocks.map((b) => b.cell)).toEqual([at(0, 0), at(1, 0), at(2, 0)]);
  });
});

describe('잘못된 이동', () => {
  const state = stateOf([[4, 0, P], [4, 1, P], [5, 2, P], [2, 2, P, 'row']]);
  it.each([
    ['맞지 않는 교환', at(0, 0), at(0, 1)], ['특수와 일반', at(2, 2), at(1, 2)], ['대각선', at(4, 1), at(5, 2)], ['같은 칸', 3, 3], ['두 칸 떨어짐', 0, 2],
    ['줄이 바뀌는 옆 번호', 6, 7], ['판 밖', 0, -1], ['판 밖', 55, 56], ['소수', 0.5, 1.5], ['NaN', NaN, 1],
  ])('%s은 무효이고 이동 횟수를 쓰지 않는다', (_, from, to) => {
    const result = applyMove(state, from, to);
    expect(result).toEqual({ ok: false, state, steps: [] });
    expect(result.state).toBe(state);
  });
});

describe('얼음, 목표, 별', () => {
  it('얼음은 그 칸의 블록이 제거될 때만 깨지고, 얼음이 있어도 블록은 떨어진다', () => {
    const stage: Stage = { ...LONG, ice: 7 };
    const { remove, state } = first(stateOf([[4, 0, P], [4, 1, P], [3, 2, P], [6, 5, P]], stage), at(3, 2), at(4, 2));
    expect(remove.iceBroken).toEqual(line('row', 4, 0, 3));
    expect(state.ice[at(4, 6)]).toBe(state.ice[at(4, 5)]);
    expect(stage.ice - state.ice.filter(Boolean).length).toBeGreaterThanOrEqual(3);
  });

  const near = (goal: Stage['goal'], extra: Partial<GameState> = {}, stage: Partial<Stage> = {}): GameState =>
    ({ ...stateOf([[4, 0, P], [4, 1, P], [5, 2, P]], { ...LONG, moves: 10, stars: [2000, 3000], ...stage, goal }), ...extra });
  const play = (state: GameState) => applyMove(state, at(5, 2), at(4, 2)).state;

  it('목표를 채우면 남은 기본 이동마다 100점을 더한다', () => {
    const won = play(near({ collect: { 5: 3 } }));
    expect(won).toMatchObject({ status: 'won', moves: 9, bonus: 900 });
    expect(won.stars).toBe(won.score >= 3000 ? 3 : won.score >= 2000 ? 2 : 1);
  });

  it('점수 목표에는 보너스를 넣지 않는다', () => {
    const base = play(near({ score: 9_999_990 }));
    expect(play(near({ score: base.score }))).toMatchObject({ status: 'won', score: base.score + 900 });
    expect(play(near({ score: base.score + 10 }))).toMatchObject({ status: 'playing', score: base.score, bonus: 0 });
  });

  it('별은 보너스를 더한 점수로 정한다', () => {
    const total = play(near({ collect: { 5: 3 } })).score;
    for (const [stars, count] of [[[total + 1, total + 1], 1], [[total, total + 1], 2], [[1, total], 3]] as const) {
      expect(play(near({ collect: { 5: 3 } }, {}, { stars: [...stars] })).stars).toBe(count);
    }
  });

  it('여러 목표는 모두 채워야 한다', () => {
    const stage = { ice: 7 };
    const goal = { collect: { 5: 3 }, ice: 7 };
    expect(play(near(goal, {}, stage)).status).toBe('playing');
    expect(play(near(goal, { ice: ice(at(4, 1)) }, stage)).status).toBe('won');
  });

  it('마지막 이동으로 목표를 채우면 성공, 못 채우면 실패다', () => {
    expect(play(near({ collect: { 5: 3 } }, { moves: 1 }))).toMatchObject({ status: 'won', moves: 0, bonus: 0 });
    const lost = play(near({ score: 9_999_990 }, { moves: 1 }));
    expect(lost).toMatchObject({ status: 'lost', stars: 0 });
    expect(findHint(lost)).toBeNull();
    for (const r of [applyMove(lost, at(5, 2), at(4, 2)), useHammer(lost, 0), useShuffle(lost)]) expect(r).toEqual({ ok: false, state: lost, steps: [] });
  });
});

describe('섞기', () => {
  const bag = (board: Block[]) => board.map((b) => `${b.color}${b.special}`).sort();

  it('블록만 섞고 얼음과 이동 횟수는 그대로다', () => {
    const state = { ...stateOf([[0, 0, P, 'bomb'], [5, 5, 0, 'rainbow']], { ...LONG, ice: 12 }) };
    const { ok, state: next, steps } = useShuffle(state);
    expect(ok).toBe(true);
    expect(steps).toEqual([{ type: 'shuffle', board: next.board, rebuilt: false }]);
    expect(bag(next.board)).toEqual(bag(state.board));
    expect(next.board).not.toEqual(state.board);
    expect(isPlayable(next.board)).toBe(true);
    expect([next.ice, next.moves, next.score]).toEqual([state.ice, state.moves, state.score]);
  });

  it('섞어서 풀 수 없으면 얼음은 두고 새 판을 만든다', () => {
    const state = { ...createGame({ ...LONG, ice: 12 }, 3), board: Array<Block>(CELLS).fill({ color: 0, special: null }) };
    const { state: next, steps } = useShuffle(state);
    expect(steps).toMatchObject([{ type: 'shuffle', rebuilt: true }]);
    expect(isPlayable(next.board)).toBe(true);
    expect(next.ice).toEqual(state.ice);
  });

  it('차례가 끝났을 때 가능한 이동이 없으면 저절로 섞는다', () => {
    const board: Block[] = Array.from({ length: CELLS }, (_, c) => ({ color: (Math.floor(c / 7) * 2 + (c % 7)) % 6, special: null }));
    expect(findMove(board)).toBeNull();
    let shuffled = 0;
    for (let seed = 0; seed < 30; seed++) {
      const { state, steps } = useHammer({ ...createGame(LONG, seed), board }, 6);
      expect(findMove(state.board)).not.toBeNull();
      if (steps.at(-1)!.type === 'shuffle') shuffled++;
    }
    expect(shuffled).toBeGreaterThan(0);
  });
});

describe('아이템', () => {
  it('망치는 고른 칸만 제거하고 이동 횟수를 쓰지 않는다', () => {
    const state = stateOf([]);
    const { state: next, steps } = useHammer(state, at(3, 3));
    expect(steps[0]).toMatchObject({ type: 'remove', chain: 1, cells: [at(3, 3)], score: 10 });
    expect(next.moves).toBe(state.moves);
    expect(next.collected[state.board[at(3, 3)].color]).toBeGreaterThan(0);
  });

  it.each(['row', 'col', 'bomb'] as const)('망치로 고른 %s 블록은 발동한다', (kind) => {
    const { steps } = useHammer(stateOf([[3, 3, P, kind]]), at(3, 3));
    expect(stepsOf(steps, 'remove')[0].cells).toEqual(sorted(area[kind](3, 3)));
  });

  it('망치로 목표를 채워도 성공한다', () => {
    const state = stateOf([[3, 3, P]], { ...LONG, moves: 10, goal: { collect: { 5: 1 } } });
    expect(useHammer(state, at(3, 3)).state).toMatchObject({ status: 'won', moves: 10, bonus: 1000 });
  });

  it.each([-1, 56, 1.5, NaN])('판 밖의 칸(%d)에는 망치를 쓸 수 없다', (cell) => {
    expect(useHammer(stateOf([]), cell).ok).toBe(false);
  });

  it('이동 +3은 실패했을 때 한 번만 쓰고, 늘어난 이동은 보너스에서 뺀다', () => {
    const playing = stateOf([[4, 0, P], [4, 1, P], [5, 2, P]], { ...LONG, moves: 5, goal: { collect: { 5: 3 } } });
    expect(addMoves(playing).ok).toBe(false);
    const { state: more } = addMoves({ ...playing, moves: 0, status: 'lost' });
    expect(more).toMatchObject({ moves: 3, movesAdded: true, status: 'playing' });
    expect(applyMove(more, at(5, 2), at(4, 2)).state).toMatchObject({ status: 'won', moves: 2, bonus: 0 });
    expect(addMoves({ ...more, moves: 0, status: 'lost' }).ok).toBe(false);
    expect(addMoves(applyMove(more, at(5, 2), at(4, 2)).state).ok).toBe(false);
  });

  it('움직일 곳이 없는 판에 이동 +3을 쓰면 섞어 준다', () => {
    const board: Block[] = Array.from({ length: CELLS }, (_, c) => ({ color: (Math.floor(c / 7) * 2 + (c % 7)) % 6, special: null }));
    const { state, steps } = addMoves({ ...createGame(LONG, 1), board, moves: 0, status: 'lost' });
    expect(steps).toMatchObject([{ type: 'shuffle' }]);
    expect(findHint(state)).not.toBeNull();
  });
});

describe('힌트와 저장', () => {
  it('바뀐 칸만 보는 검사가 판 전체 검사와 같다', () => {
    for (let seed = 0; seed < 50; seed++) {
      const { board } = createGame(LONG, seed);
      for (let a = 0; a < CELLS; a++) {
        for (const b of [a + 1, a + 7]) if (areNeighbors(a, b)) expect(swapMakesLine(board, a, b)).toBe(findLines(swapped(board, a, b)).length > 0);
      }
    }
  });

  it('힌트대로 움직이면 언제나 유효하다', () => {
    for (let seed = 0; seed < 100; seed++) {
      const game = createGame(LONG, seed);
      const hint = findHint(game)!;
      expect(applyMove(game, hint.from, hint.to).ok).toBe(true);
    }
  });

  const saved = () => JSON.parse(JSON.stringify(serialize(createGame(STAGES[8], 5))));

  it('JSON을 거쳐 되살린 판이 같고, 저장값과 이어져 있지 않다', () => {
    const game = createGame(STAGES[8], 5);
    expect(restore(saved())).toEqual(game);
    const value = serialize(game);
    value.board[0].color = 99;
    value.stage.goal.collect!['4'] = 1;
    expect(restore(saved())).toEqual(game);
    expect(restore({ ...saved(), extra: 1 })).toEqual(game);
  });

  it.each<[string, (s: ReturnType<typeof saved>) => unknown]>([
    ['null', () => null], ['문자열', () => '{}'], ['숫자', () => 1], ['배열', () => []], ['빈 객체', () => ({})], ['배열에 붙인 값', (s) => Object.assign([], s)], ['별 기준이 빈 배열', (s) => ({ ...s, stage: { ...s.stage, stars: Array(2) } })],
    ['다른 버전', (s) => ({ ...s, version: 2 })], ['스테이지 없음', (s) => ({ ...s, stage: undefined })],
    ['목표 없음', (s) => ({ ...s, stage: { ...s.stage, goal: {} } })], ['얼음보다 큰 목표', (s) => ({ ...s, stage: { ...s.stage, goal: { ice: 13 } } })],
    ['난수 상태', (s) => ({ ...s, rng: -1 })], ['소수 난수', (s) => ({ ...s, rng: 1.5 })],
    ['블록 부족', (s) => ({ ...s, board: s.board.slice(1) })], ['빈칸', (s) => ({ ...s, board: s.board.with(3, null) })],
    ['없는 색', (s) => ({ ...s, board: s.board.with(3, { color: 6, special: null }) })], ['없는 특수', (s) => ({ ...s, board: s.board.with(3, { color: 1, special: 'x' }) })],
    ['색 있는 무지개', (s) => ({ ...s, board: s.board.with(3, { color: 1, special: 'rainbow' }) })],
    ['이미 맞은 줄', (s) => ({ ...s, board: s.board.map((b: Block, i: number) => (i < 3 ? { color: 0, special: null } : b)) })],
    ['움직일 곳 없음', (s) => ({ ...s, board: s.board.map((_: Block, c: number) => ({ color: (Math.floor(c / 7) * 2 + (c % 7)) % 6, special: null })) })],
    ['얼음이 없던 칸의 얼음', (s) => ({ ...s, ice: s.ice.with(0, true) })], ['얼음 값', (s) => ({ ...s, ice: s.ice.with(0, 0) })],
    ['점수 없이 깨진 얼음', (s) => ({ ...s, ice: s.ice.map(() => false) })],
    ['점수 없이 쓴 이동', (s) => ({ ...s, moves: 27 })], ['너무 많은 이동', (s) => ({ ...s, moves: 29 })], ['음수 이동', (s) => ({ ...s, moves: -1 })], ['문자 이동', (s) => ({ ...s, moves: '28' })],
    ['+3 뒤의 이동', (s) => ({ ...s, movesAdded: true })], ['음수 점수', (s) => ({ ...s, score: -10 })], ['10의 배수가 아닌 점수', (s) => ({ ...s, score: 15 })],
    ['점수보다 많은 제거', (s) => ({ ...s, collected: [5, 0, 0, 0, 0, 0] })], ['제거 수', (s) => ({ ...s, collected: [0, 0, 0] })],
    ['거짓 성공', (s) => ({ ...s, status: 'won', stars: 3 })], ['이동이 남은 실패', (s) => ({ ...s, status: 'lost' })], ['이동 없는 진행', (s) => ({ ...s, moves: 0 })],
    ['진행 중 보너스', (s) => ({ ...s, score: 100, bonus: 100 })], ['진행 중 별', (s) => ({ ...s, stars: 1 })],
  ])('손상된 저장값(%s)은 null이다', (_, damage) => {
    expect(restore(damage(saved()))).toBeNull();
  });
});

it('맞는 줄이 없는 판에서만 테스트를 시작한다', () => expect(findLines(plainBoard())).toEqual([]));
