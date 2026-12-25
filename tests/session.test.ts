import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findMove, findRuns, gridOf, seededRng } from '../src/game/rules/board';
import type { GameOptions } from '../src/game/session';
import { GameSession } from '../src/game/session';
import { STAGES } from '../src/game/stages';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function open(options: Partial<GameOptions> = {}) {
  const events = { onItemUsed: vi.fn(), onTurnEnd: vi.fn(), onWin: vi.fn(), onAutoShuffle: vi.fn() };
  const session = new GameSession({ stage: 2, rng: seededRng(5), events, ...options });
  session.start();
  return { session, events };
}

const tileAt = (s: GameSession, [r, k]: [number, number]) => s.getView().tiles.findIndex((t) => t.row === r && t.col === k);
const playHint = (s: GameSession) => {
  const [a, b] = findMove(gridOf(s.getView().tiles))!;
  s.tap(tileAt(s, a));
  s.tap(tileAt(s, b));
};
const settle = () => vi.advanceTimersByTimeAsync(20_000);
const expectFull = (s: GameSession) => {
  const { tiles } = s.getView();
  expect(new Set(tiles.map((t) => `${t.row},${t.col}`)).size).toBe(56);
  expect(tiles.every((t) => t.row >= 0 && t.row < 8 && !t.popping && !t.jumping)).toBe(true);
  expect(findRuns(gridOf(tiles))).toEqual([]);
};

describe('차례', () => {
  it('맞추면 이동이 줄고 점수가 오르며, 끝난 판을 저장한다', async () => {
    const { session, events } = open();
    playHint(session);
    await settle();
    const { moves, score, combo } = session.getView();
    expect(moves).toBe(STAGES[1].moves - 1);
    expect(score).toBeGreaterThanOrEqual(180);
    expect(combo).toBe(0);
    expectFull(session);
    expect(events.onTurnEnd).toHaveBeenCalledExactlyOnceWith(session.toRun());
  });

  it('맞지 않는 자리는 되돌리고 이동을 쓰지 않는다', async () => {
    const { session, events } = open();
    const before = session.getView().tiles;
    const bad = before.findIndex((t, i) => {
      if (t.col === 6) return false;
      const g = gridOf(before);
      const row = g[t.row];
      [row[t.col], row[t.col + 1]] = [row[t.col + 1], row[t.col]];
      return i >= 0 && !findRuns(g).length;
    });
    session.swipe(bad, 0, 1);
    await settle();
    expect(session.getView().moves).toBe(STAGES[1].moves);
    expect(session.getView().tiles.map((t) => [t.row, t.col])).toEqual(before.map((t) => [t.row, t.col]));
    expect(events.onTurnEnd).not.toHaveBeenCalled();
  });

  it('움직이는 동안과 멈춘 동안에는 누르기를 받지 않는다', async () => {
    const { session } = open();
    playHint(session);
    const { moves } = session.getView();
    playHint(session);
    await settle();
    expect(session.getView().moves).toBe(moves - 1);
    session.setPaused(true);
    session.tap(0);
    expect(session.getView().selected).toBe(-1);
  });

  it('5초 동안 가만히 있으면 힌트를 보여 준다', async () => {
    const { session } = open();
    await vi.advanceTimersByTimeAsync(4000);
    expect(session.getView().hint).toBeNull();
    await vi.advanceTimersByTimeAsync(3000);
    expect(session.getView().hint).not.toBeNull();
  });

  it('도중에 화면을 떠나도 차례를 끝까지 계산해 저장한다', async () => {
    const { session, events } = open();
    playHint(session);
    session.stop();
    await vi.advanceTimersByTimeAsync(200);
    expect(events.onTurnEnd).toHaveBeenCalledTimes(1);
    expectFull(session);
  });
});

describe('판의 끝', () => {
  it('목표를 다 모으면 이기고, 이동을 다 쓰면 진다', async () => {
    const base = open().session.toRun();
    const winning = open({ run: { ...base, goals: base.goals.map((g) => ({ ...g, count: 0 })) } });
    playHint(winning.session);
    await settle();
    expect(winning.session.getView().status).toBe('won');
    expect(winning.events.onWin).toHaveBeenCalledTimes(1);
    expect(winning.events.onTurnEnd).not.toHaveBeenCalled();

    const losing = open({ run: { ...base, moves: 1, goals: base.goals.map((g) => ({ ...g, count: 99 })) } });
    playHint(losing.session);
    await settle();
    expect(losing.session.getView().status).toBe('lost');
    expect(losing.events.onTurnEnd.mock.lastCall![0].moves).toBe(0);
  });

  it('저장한 판을 그대로 이어서 한다', async () => {
    const { session } = open();
    playHint(session);
    await settle();
    const run = session.toRun();
    expect(open({ run }).session.toRun()).toEqual(run);
  });
});

describe('아이템', () => {
  it('망치는 고른 블록만 없애고 이동을 쓰지 않는다', async () => {
    const { session, events } = open();
    session.toggleHammer();
    expect(session.getView().hammerArmed).toBe(true);
    expect(events.onItemUsed).not.toHaveBeenCalled();
    session.tap(10);
    await settle();
    expect(events.onItemUsed).toHaveBeenCalledExactlyOnceWith('hammer');
    expect(session.getView().moves).toBe(STAGES[1].moves);
    expect(session.getView().score).toBeGreaterThanOrEqual(60);
    expectFull(session);
  });

  it('섞기는 이동을 쓰지 않는다', async () => {
    const { session, events } = open();
    void session.shuffle();
    await settle();
    expect(events.onItemUsed).toHaveBeenCalledExactlyOnceWith('shuffle');
    expect(session.getView().moves).toBe(STAGES[1].moves);
    expectFull(session);
  });
});
