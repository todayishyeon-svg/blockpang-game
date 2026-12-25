import { expect, it } from 'vitest';
import type { Block, GameState, Result, Step } from '../src/game/rules';
import { addMoves, applyMove, createGame, findHint, restore, serialize, useHammer, useShuffle } from '../src/game/rules';
import { CELLS, COLS, findLines } from '../src/game/rules/grid';
import { randomInt } from '../src/game/rules/random';
import { STAGES } from '../src/data/stages';

const GAMES = 1000;
const freeze = (value: unknown): void => {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return;
  Object.freeze(value);
  Object.values(value).forEach(freeze);
};

/** 수십만 번 부르므로 expect 대신 쓴다. */
const check = (ok: boolean, what: string) => {
  if (!ok) throw new Error(`어긋남: ${what}`);
};

type Action = (state: GameState) => Result;
/** 60%는 힌트, 나머지는 아무 이동이나 아이템을 고른다. */
function pick(dice: { rng: number }, state: GameState): Action {
  if (state.status === 'lost') return addMoves;
  const roll = randomInt(dice, 20);
  if (roll === 0) return useShuffle;
  const cell = randomInt(dice, CELLS);
  if (roll < 3) return (s) => useHammer(s, cell);
  if (roll < 8) return (s) => applyMove(s, cell, cell + (randomInt({ rng: cell + roll }, 2) ? 1 : COLS));
  const { from, to } = findHint(state)!;
  return (s) => applyMove(s, from, to);
}

/** 기록만 보고 판을 따라 움직인다. 애니메이션이 이 기록으로 최종 판에 닿는지 확인한다. */
function replay(start: GameState, steps: Step[]) {
  let board: (Block | null)[] = [...start.board];
  const ice = [...start.ice];
  let { score } = start;
  let maxChain = 0;
  for (const step of steps) {
    if (step.type === 'swap') [board[step.from], board[step.to]] = [board[step.to], board[step.from]];
    if (step.type === 'remove') {
      check(step.chain === maxChain + 1, '연쇄 단계');
      check(step.score === step.cells.length * 10 * Math.min(step.chain, 5), '연쇄 점수');
      maxChain = step.chain;
      for (const cell of step.cells) board[cell] = null;
      for (const cell of step.iceBroken) ice[cell] = false;
      score += step.score;
    }
    if (step.type === 'create') score += step.score;
    if (step.type === 'fall') for (const { from, to } of step.blocks) [board[to], board[from]] = [board[from], null];
    if (step.type === 'create' || step.type === 'fill') {
      for (const { cell, block } of step.blocks) {
        check(board[cell] === null, '빈칸에만 놓는다');
        board[cell] = block;
      }
    }
    if (step.type === 'shuffle') board = [...step.board];
  }
  return { board, ice, score, maxChain };
}

it(`무작위 ${GAMES}판: 중간에 저장하고 되살려도 끝까지 같고, 기록을 따라가면 최종 판이 된다`, { timeout: 60_000 }, () => {
  const seen = { won: 0, lost: 0, restores: 0, maxChain: 0, autoShuffle: 0, created: new Set<string>() };
  for (let seed = 0; seed < GAMES; seed++) {
    const dice = { rng: seed * 7919 };
    let plain = createGame(STAGES[seed % STAGES.length], seed);
    let saved = plain;
    for (let turn = 0; turn < 300 && plain.status !== 'won' && !(plain.status === 'lost' && plain.movesAdded); turn++) {
      if (randomInt(dice, 4) === 0) {
        const back = restore(JSON.parse(JSON.stringify(serialize(saved))));
        check(back !== null, '되살리기');
        saved = back!;
        seen.restores++;
      }
      const action = pick(dice, plain);
      if (seed < 100) freeze(plain);
      const a = action(plain);
      const b = action(saved);
      if (JSON.stringify(a) !== JSON.stringify(b)) expect(b).toEqual(a);

      const { board, ice, score, maxChain } = replay(plain, a.steps);
      if (JSON.stringify([board, ice]) !== JSON.stringify([a.state.board, a.state.ice])) expect([board, ice]).toEqual([a.state.board, a.state.ice]);
      check(a.state.score - a.state.bonus === score, '점수 합계');
      check(findLines(a.state.board).length === 0, '차례가 끝난 판에 맞는 줄이 없다');
      check(a.state.status !== 'playing' || findHint(a.state) !== null, '가능한 이동이 있다');
      seen.maxChain = Math.max(seen.maxChain, maxChain);
      if (a.steps.length > 1 && a.steps.at(-1)!.type === 'shuffle') seen.autoShuffle++;
      for (const step of a.steps) if (step.type === 'create') step.blocks.forEach((c) => seen.created.add(c.block.special!));
      plain = a.state;
      saved = b.state;
    }
    check(plain.status !== 'playing', '판이 끝난다');
    expect(restore(serialize(plain))).toEqual(plain);
    seen[plain.status as 'won' | 'lost']++;
  }
  // 이 검사가 모든 경우를 실제로 지나갔는지 확인한다. 연쇄 6단계부터 배수가 5에서 멈춘다.
  expect(seen.maxChain).toBeGreaterThan(5);
  expect([...seen.created].sort()).toEqual(['bomb', 'col', 'rainbow', 'row']);
  expect(seen.won).toBeGreaterThan(0);
  expect(seen.lost).toBeGreaterThan(0);
  expect(seen.restores).toBeGreaterThan(GAMES);
});
