import { describe, expect, it } from 'vitest';
import type { Save } from '../src/services/saveData';
import { addRun, addUsed, coinsOf, mergeSaves, newSave, parseSave } from '../src/services/saveData';
import { items, run, saveOf } from './save.helpers';

describe('코인', () => {
  it('처음에는 200개다', () => expect(coinsOf(newSave())).toBe(200));
  it('별 50, 깬 횟수 10, 산 것은 100·80·150', () => {
    expect(coinsOf(saveOf({ stages: { 1: { best: 1, stars: 3 }, 2: { best: 1, stars: 2 } }, replayClears: 7, bought: items(1, 2, 1) }))).toBe(200 + 250 + 70 - 100 - 160 - 150);
  });
  it('쓴 아이템은 코인과 관계없다', () => expect(coinsOf(saveOf({ bought: items(1), used: items(1) }))).toBe(100));
});

it('첫 닉네임은 블록과 숫자 4자리다', () => {
  for (let i = 0; i < 200; i++) expect(newSave().nickname).toMatch(/^블록\d{4}$/);
});

describe('mergeSaves', () => {
  it('항목마다 큰 값을 남긴다', () => {
    const a = saveOf({ stages: { 1: { best: 3000, stars: 1 }, 2: { best: 10, stars: 1 } }, replayClears: 5, bought: items(1, 0, 0), used: items(1, 0, 0) });
    const b = saveOf({ stages: { 1: { best: 2000, stars: 3 }, 3: { best: 7, stars: 2 } }, replayClears: 9, bought: items(0, 1, 0), used: items(0, 0, 0) });
    expect(mergeSaves(a, b)).toEqual({
      stages: { 1: { best: 3000, stars: 3 }, 2: { best: 10, stars: 1 }, 3: { best: 7, stars: 2 } }, replayClears: 9, bought: items(1, 1, 0), used: items(1, 0, 0),
    });
  });

  it('코인이 음수가 되면 금액을 더 많이 산 쪽으로 통일한다', () => {
    const cheap = saveOf({ bought: items(0, 2), used: items(0, 2) }); // 160
    const costly = saveOf({ bought: items(2), used: items(1) }); // 200. 개수는 같고 금액이 크다
    for (const merged of [mergeSaves(cheap, costly), mergeSaves(costly, cheap)]) {
      expect(merged).toMatchObject({ bought: items(2), used: items(1) });
      expect(coinsOf(merged)).toBe(0);
    }
  });

  it('개수가 많아도 금액이 작으면 고르지 않는다', () => {
    const many = saveOf({ replayClears: 4, bought: items(0, 3) }); // 240
    const few = saveOf({ replayClears: 5, bought: items(1, 0, 1) }); // 250
    expect(mergeSaves(many, few).bought).toEqual(items(1, 0, 1));
  });

  it('금액이 같아도 순서와 관계없이 한쪽을 고른다', () => {
    const a = saveOf({ replayClears: 100, bought: items(12) }); // 1,200
    const b = saveOf({ replayClears: 100, bought: items(0, 0, 8) }); // 1,200
    expect(mergeSaves(a, b)).toEqual(mergeSaves(b, a));
    expect([items(12), items(0, 0, 8)]).toContainEqual(mergeSaves(a, b).bought);
  });

  it('무작위 3,000쌍: 순서를 바꾸거나 다시 합쳐도 같고, 결과는 늘 올바른 세이브다', () => {
    const int = (max: number) => Math.floor(Math.random() * (max + 1));
    const random = (): Save => {
      for (;;) {
        const stages: Save['stages'] = {};
        for (let id = 1; id <= 10; id++) if (int(1)) stages[id] = { best: int(15_000), stars: int(3) as 0 };
        const bought = items(int(5), int(5), int(5));
        const save = saveOf({ stages, replayClears: int(30), bought, used: items(int(bought.hammer), int(bought.shuffle), int(bought.moves)) });
        if (coinsOf(save) >= 0) return save;
      }
    };
    let unified = 0;
    for (let i = 0; i < 3000; i++) {
      const [a, b] = [random(), random()];
      const before = JSON.stringify([a, b]);
      const merged = mergeSaves(a, b);
      const whole = { ...saveOf(), ...merged };
      if (merged.bought.hammer < Math.max(a.bought.hammer, b.bought.hammer)) unified++;
      expect(mergeSaves(b, a)).toEqual(merged);
      expect(mergeSaves(merged, a)).toEqual(merged);
      expect(mergeSaves(b, merged)).toEqual(merged);
      expect(mergeSaves(merged, merged)).toEqual(merged);
      expect(parseSave(whole)).toEqual(whole);
      expect(JSON.stringify([a, b])).toBe(before);
    }
    expect(unified).toBeGreaterThan(20);
  });
});

describe('판 반영', () => {
  it('성공하면 더 좋은 점수와 별을 남기고 깬 횟수를 1 올린다', () => {
    const save = addRun(saveOf({ stages: { 1: { best: 3000, stars: 1 } }, replayClears: 1 }), run({ score: 2500, stars: 3 }));
    expect(save).toMatchObject({ stages: { 1: { best: 3000, stars: 3 } }, replayClears: 2 });
  });
  it('실패하면 쓴 아이템만 센다', () => {
    const before = saveOf({ bought: items(2), used: items(0) });
    expect(addRun(before, run({ cleared: false, score: 900, stars: 0, usedItem: true }))).toEqual(before);
    expect(addUsed(before, { hammer: 1 })).toEqual({ ...before, used: items(1) });
    expect(addUsed(before, items(5, 1))).toEqual({ ...before, used: items(2) });
    expect(addRun(before, run({ cleared: false }))).toEqual(before);
  });
  it('서버가 거절하는 값은 만들지 않는다', () => {
    const save = addRun(saveOf({ replayClears: 10_000, bought: items(1) }), run({ score: 99_999 }));
    expect(save).toMatchObject({ stages: { 1: { best: 15_000 } }, replayClears: 10_000 });
  });
});

describe('parseSave', () => {
  it('아는 항목만 남긴다', () => expect(parseSave({ ...saveOf(), token: 'x', updatedAt: 1 })).toEqual(saveOf()));
  it.each<[string, unknown]>([
    ['빈 값', null], ['글자', 'x'], ['배열', []], ['다른 버전', saveOf({ version: 2 as 1 })], ['11자 닉네임', saveOf({ nickname: '가'.repeat(11) })], ['공백 닉네임', saveOf({ nickname: '   ' })], ['짧은 닉네임', saveOf({ nickname: '가' })], ['닉네임 없음', { ...saveOf(), nickname: undefined }],
    ['11번 스테이지', saveOf({ stages: { 11: { best: 1, stars: 1 } } })], ['상한을 넘는 점수', saveOf({ stages: { 1: { best: 15_001, stars: 1 } } })],
    ['별 4개', saveOf({ stages: { 1: { best: 1, stars: 4 as 3 } } })], ['스테이지가 배열', { ...saveOf(), stages: [] }], ['음수 횟수', saveOf({ replayClears: -1 })],
    ['NaN', saveOf({ replayClears: NaN })], ['소수 개수', saveOf({ bought: items(0.5) })], ['산 것보다 많은 사용', saveOf({ used: items(1) })],
    ['빠진 아이템', { ...saveOf(), bought: { hammer: 0 } }], ['음수 코인', saveOf({ bought: items(3) })],
  ])('손상된 값은 무시한다: %s', (_, value) => expect(parseSave(value)).toBeNull());
});
