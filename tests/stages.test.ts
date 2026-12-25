import { describe, expect, it } from 'vitest';
import data from '../src/data/stages.json';
import { STAGES, parseStages } from '../src/data/stages';

/** PRD "스테이지 10개" */
const PRD = [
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

describe('스테이지 데이터', () => {
  it('PRD 표와 같다', () => expect(STAGES).toEqual(PRD));

  const change = (patch: object) => [{ ...data[0], ...patch }, ...data.slice(1)];
  it.each<[string, unknown]>([
    ['배열이 아님', {}], ['비어 있음', []], ['빈 값', [null]], ['번호가 차례대로가 아님', [...data].reverse()], ['번호 중복', change({ id: 2 })],
    ['색 수', change({ kinds: 4 })], ['이동 0번', change({ moves: 0 })], ['글자로 된 이동', change({ moves: '15' })],
    ['너무 많은 얼음', change({ ice: 22 })], ['목표 없음', change({ goal: {} })], ['목표 이름 오타', change({ goal: { score: 1000, colect: { 0: 1 } } })],
    ['쓰지 않는 색을 모으는 목표', change({ goal: { collect: { 5: 10 } } })], ['깔린 것보다 많은 얼음 목표', change({ goal: { ice: 1 } })],
    ['별 기준이 거꾸로', change({ stars: [2300, 1900] })], ['별 기준 부족', change({ stars: [1900] })], ['모르는 이름', change({ move: 15 })],
  ])('%s: 잘못된 파일은 거절한다', (_, value) => expect(() => parseStages(value)).toThrow(/스테이지/));
});
