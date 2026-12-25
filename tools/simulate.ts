/**
 * 스테이지마다 자동 사용자가 여러 판을 해 보고 성공률과 점수를 표로 보여 준다.
 * 실행: npm run simulate [판 수]. 같은 판 수면 결과도 항상 같다.
 */
import { STAGES } from '../src/data/stages';
import type { GameState } from '../src/game/rules';
import { applyMove, createGame } from '../src/game/rules';
import { CELLS, COLS, areNeighbors, findLines, isCombo, swapMakesLine, swapped } from '../src/game/rules/grid';
import { randomInt } from '../src/game/rules/random';

const SMART_PERCENT = 60;
/** PRD의 예상 성공률(%). */
const EXPECTED = [99, 95, 86, 79, 77, 75, 65, 60, 55, 44];
const MAX_GAP = 6;
/** 보안 규칙이 받는 스테이지 점수의 상한. 90%부터 가깝다고 본다. */
const SCORE_LIMIT = 15_000;

interface Move { from: number; to: number; value: number }

/** 맞춘 블록 수(조합은 8) + 모자란 목표 색이면 4 + 얼음 목표가 있을 때 두 칸의 얼음 수 * 2. 할 수 없는 이동이면 null. */
function valueOf(state: GameState, from: number, to: number): number | null {
  const { board, ice, collected, stage: { goal } } = state;
  const combo = isCombo(board[from], board[to]);
  if (!combo && !swapMakesLine(board, from, to)) return null;
  const next = swapped(board, from, to);
  const matched = combo ? [from, to] : [...new Set(findLines(next).flatMap((line) => line.cells))];
  const wanted = matched.some((cell) => {
    const { color } = next[cell];
    return (goal.collect?.[color] ?? 0) > (collected[color] ?? 0);
  });
  const iceCount = goal.ice ? Number(ice[from]) + Number(ice[to]) : 0;
  return (combo ? 8 : matched.length) + (wanted ? 4 : 0) + iceCount * 2;
}

function chooseMove(state: GameState, dice: { rng: number }): Move {
  const moves: Move[] = [];
  for (let from = 0; from < CELLS; from++) {
    for (const to of [from + 1, from + COLS]) {
      const value = areNeighbors(from, to) ? valueOf(state, from, to) : null;
      if (value !== null) moves.push({ from, to, value });
    }
  }
  const best = Math.max(...moves.map((move) => move.value));
  const pool = randomInt(dice, 100) < SMART_PERCENT ? moves.filter((move) => move.value === best) : moves;
  return pool[randomInt(dice, pool.length)];
}

const games = Number(process.argv[2] ?? 800);
if (!Number.isInteger(games) || games < 1) throw new Error('판 수는 1 이상의 정수로 적어 주세요');

const warnings: string[] = [];
const rows = STAGES.map((stage, i) => {
  const scores: number[] = [];
  let wins = 0;
  for (let n = 0; n < games; n++) {
    const seed = stage.id * 1_000_000 + n;
    // 판의 난수와 자동 사용자의 난수를 나눈다.
    const dice = { rng: Math.imul(seed, 0x9e3779b1) >>> 0 };
    let state = createGame(stage, seed);
    while (state.status === 'playing') {
      const { from, to } = chooseMove(state, dice);
      state = applyMove(state, from, to).state;
    }
    if (state.status === 'won') wins++;
    scores.push(state.score);
  }
  scores.sort((a, b) => a - b);
  const rate = (wins / games) * 100;
  const gap = rate - EXPECTED[i];
  const top = scores[games - 1];
  if (Math.abs(gap) > MAX_GAP) warnings.push(`${stage.id}번: 성공률이 예상과 ${gap.toFixed(1)}%p 달라요`);
  if (top >= SCORE_LIMIT * 0.9) warnings.push(`${stage.id}번: 최고 점수 ${top}점이 상한 ${SCORE_LIMIT}점에 가까워요`);
  return {
    스테이지: stage.id, '성공률(%)': Number(rate.toFixed(1)), '예상(%)': EXPECTED[i], '차이(%p)': Number(gap.toFixed(1)),
    '점수 중앙값': scores[Math.floor((games - 1) / 2)], '상위 10% 점수': scores[Math.ceil(games * 0.9) - 1], '최고 점수': top,
  };
});

console.log(`스테이지마다 ${games}판. 점수는 실패한 판도 넣고, 성공하면 남은 이동 보너스를 더한 값이에요.`);
console.table(rows);
console.log(warnings.length ? `확인할 것\n- ${warnings.join('\n- ')}` : '예상 성공률과의 차이가 모두 6%p 안이고, 최고 점수도 상한에서 멀어요.');
