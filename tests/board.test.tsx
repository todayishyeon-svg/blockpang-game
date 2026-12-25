// @vitest-environment jsdom
import './canvas.helpers';
import { cleanup, render } from '@testing-library/react';
import { StrictMode } from 'react';
import type { MockInstance } from 'vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { STAGES } from '../src/data/stages';
import type { BusEvents, GameEnd, GameStart, Hud, Turn } from '../src/game/bus';
import { bus } from '../src/game/bus';
import { GameCanvas } from '../src/game/GameCanvas';
import type { GameState } from '../src/game/rules';
import { applyMove, createGame, findHint, goalLeft } from '../src/game/rules';
import { BoardScene } from '../src/game/scenes/BoardScene';

const EVENTS: (keyof BusEvents)[] = ['game:start', 'game:use-item', 'game:pause', 'game:resume', 'hud:changed', 'turn:ended', 'game:cleared', 'game:failed'];
const heard = { huds: [] as Hud[], turns: [] as Turn[], ends: [] as [string, GameEnd][] };
let start: GameStart;
let scene: BoardScene;
let time = 0;
let audio: { state: string; made: number; notes: number };

let created: MockInstance<BoardScene['create']>;
beforeEach(() => {
  Object.assign(heard, { huds: [], turns: [], ends: [] });
  time = 0;
  start = { game: createGame(STAGES[0], 1), used: { hammer: 0, shuffle: 0 }, sounds: { bgm: true, sfx: true, vibration: true }, guide: false };
  created = vi.spyOn(BoardScene.prototype, 'create');
  audio = { state: 'none', made: 0, notes: 0 };
  const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
  vi.stubGlobal('AudioContext', class {
    constructor() { audio.made++; audio.state = 'running'; }
    currentTime = 0;
    destination = {};
    get state() { return audio.state; }
    async suspend() { audio.state = 'suspended'; }
    async resume() { audio.state = 'running'; }
    async close() { audio.state = 'closed'; }
    createGain() { return { gain: param, connect: (to: unknown) => to }; }
    createOscillator() { audio.notes++; return { frequency: param, connect: (to: unknown) => to, start() {}, stop() {} }; }
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const canvas = () => (
  <StrictMode>
    <GameCanvas
      onReady={() => start} onHud={(hud) => heard.huds.push(hud)} onTurn={(turn) => heard.turns.push(turn)}
      onCleared={(end) => heard.ends.push(['cleared', end])} onFailed={(end) => heard.ends.push(['failed', end])}
    />
  </StrictMode>
);
const frames = (count = 4) => new Promise<void>((done) => {
  const next = (left: number) => (left ? requestAnimationFrame(() => next(left - 1)) : done());
  next(count);
});
/** 게임을 켜고, 그 뒤로는 테스트가 시간을 직접 흘린다. */
async function open() {
  const view = render(canvas());
  await frames();
  scene = created.mock.contexts.at(-1) as BoardScene;
  scene.game.loop.stop();
  time = performance.now();
  // 트윈은 Date로 시간을 잰다. 프레임과 함께 흘린다.
  vi.useFakeTimers({ toFake: ['Date'] });
  await pass(16);
  return view;
}
/** ms만큼 게임 시간을 흘린다. */
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 16) {
    vi.setSystemTime(Date.now() + 16);
    scene.game.step(time += 16, 16);
    // 재생은 약속(Promise)으로 이어진다.
    for (let i = 0; i < 8; i++) await Promise.resolve();
  }
}
async function settle() {
  for (let i = 0; i < 2000 && scene.locked; i++) await pass(16);
  expect(scene.locked).toBe(false);
}
const at = (cell: number, id = 1) => ({ id, x: 19.5 + (cell % 7 + 0.5) * 48, y: 10 + (Math.floor(cell / 7) + 0.5) * 48 });
const down = (cell: number) => scene.input.emit('pointerdown', at(cell));
const up = (cell: number) => scene.input.emit('pointerup', at(cell));
const swipe = (from: number, to: number) => { down(from); scene.input.emit('pointermove', at(to)); up(to); };
const tap = (cell: number) => { down(cell); up(cell); };
const load = (patch: Partial<GameStart>) => bus.emit('game:start', { ...start, ...patch });
const expectSame = (game: GameState) => {
  expect(scene.readBoard()).toEqual(game.board);
  expect(scene.readIce()).toEqual(game.ice);
  expect(heard.huds.at(-1)).toEqual({ score: game.score, moves: game.moves, left: goalLeft(game) });
};

it('어떤 판이든 재생이 끝난 화면의 판, 얼음, 점수가 규칙과 같다', async () => {
  await open();
  const seen = new Set<string>();
  let turns = 0;
  for (const [stage, seed] of [[1, 5], [4, 6], [8, 7], [10, 8]]) {
    let game = createGame(STAGES[stage - 1], seed);
    // 특수 블록과 섞기까지 빠르게 나오도록 몇 칸을 바꿔 둔다.
    game.board = game.board.map((block, cell) => (cell === 45 ? { color: -1, special: 'rainbow' } : cell % 11 === 3 ? { ...block, special: (['row', 'col', 'bomb'] as const)[cell % 3] } : block));
    load({ game });
    expectSame(game);
    for (let turn = 0; game.status === 'playing'; turn++) {
      if (turn % 6 === 2) bus.emit('game:use-item', 'shuffle');
      else if (turn % 6 === 4) {
        bus.emit('game:use-item', 'hammer');
        tap(31);
      } else {
        const { from, to } = turn ? findHint(game)! : { from: 45, to: 46 };
        for (const step of applyMove(game, from, to).steps) {
          seen.add(step.type);
          if (step.type === 'remove') step.effects.forEach(({ special }) => seen.add(special));
        }
        swipe(from, to);
      }
      expect(heard.turns).toHaveLength(++turns);
      game = heard.turns.at(-1)!.game;
      await settle();
      expectSame(game);
    }
    expect(heard.ends.at(-1)).toEqual([game.status === 'won' ? 'cleared' : 'failed', { score: game.score, stars: game.stars, used: heard.turns.at(-1)!.used }]);
  }
  expect(heard.ends).toHaveLength(4);
  for (const each of ['swap', 'remove', 'create', 'fall', 'fill', 'row', 'col', 'bomb', 'rainbow']) expect(seen).toContain(each);
}, 60_000);

it('밀기와 두 칸 차례로 누르기가 같은 결과를 낸다', async () => {
  await open();
  const { from, to } = findHint(start.game)!;
  swipe(from, to);
  const first = heard.turns.at(-1)!.game;
  await settle();
  load({});
  tap(from);
  tap(to);
  expect(heard.turns.at(-1)!.game).toEqual(first);
  await settle();
  expectSame(first);
});

it('화면 배치가 밀려도 누르기 전에 캔버스 위치를 다시 잰다', async () => {
  await open();
  vi.spyOn(scene.game.canvas, 'getBoundingClientRect').mockReturnValue({ left: 12, top: 340, width: 375, height: 590 } as DOMRect);
  window.dispatchEvent(new Event('pointerdown'));
  expect(scene.scale.canvasBounds).toMatchObject({ x: 12, y: 340 });
});

it('맞지 않는 이동은 0.25초 뒤에 제자리로 돌아가고 이동 횟수가 줄지 않는다', async () => {
  await open();
  const cells = Array.from({ length: 55 }, (_, cell) => cell).find((cell) => cell % 7 < 6 && !applyMove(start.game, cell, cell + 1).ok)!;
  swipe(cells, cells + 1);
  expect(scene.locked).toBe(true);
  await pass(120);
  expect(scene.readBoard()).not.toEqual(start.game.board);
  await pass(200);
  expect(scene.locked).toBe(false);
  expectSame(start.game);
  expect(heard.turns).toEqual([]);
});

it('움직이는 동안에는 입력을 받지 않고, 판정은 바로 알리고, 끝나면 다시 받는다', async () => {
  await open();
  const { from, to } = findHint(start.game)!;
  swipe(from, to);
  expect(heard.turns).toHaveLength(1);
  const hint = findHint(heard.turns[0].game)!;
  swipe(hint.from, hint.to);
  bus.emit('game:use-item', 'shuffle');
  await pass(80);
  swipe(hint.from, hint.to);
  expect(heard.turns).toHaveLength(1);
  await settle();
  swipe(hint.from, hint.to);
  expect(heard.turns).toHaveLength(2);
});

it('재생하다 오류가 나도 판을 다시 그리고 입력을 푼다', async () => {
  await open();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(scene.tweens, 'add').mockImplementationOnce(() => { throw new Error('고장'); });
  const { from, to } = findHint(start.game)!;
  swipe(from, to);
  await settle();
  expectSame(heard.turns[0].game);
  const hint = findHint(heard.turns[0].game)!;
  swipe(hint.from, hint.to);
  expect(heard.turns).toHaveLength(2);
});

it('움직이는 도중에 새로 시작해도 새 판만 남는다', async () => {
  await open();
  const { from, to } = findHint(start.game)!;
  swipe(from, to);
  await pass(260);
  const fresh = createGame(STAGES[6], 9);
  load({ game: fresh });
  expect(scene.locked).toBe(false);
  await pass(1500);
  expectSame(fresh);
  expect(heard.ends).toEqual([]);
});

it('점수, 이동, 목표가 그대로면 알리지 않는다', async () => {
  await open();
  const before = heard.huds.length;
  await pass(3000);
  expect(heard.huds).toHaveLength(before);
  const { from, to } = findHint(start.game)!;
  swipe(from, to);
  await settle();
  const texts = heard.huds.map((hud) => JSON.stringify(hud));
  expect(texts.every((text, i) => i === 0 || text !== texts[i - 1])).toBe(true);
});

it('망치는 칸을 고를 때만 쓰고, 다시 누르면 취소된다. 섞기는 바로 쓴다', async () => {
  await open();
  bus.emit('game:use-item', 'hammer');
  bus.emit('game:use-item', 'hammer');
  tap(20);
  tap(20);
  expect(heard.turns).toEqual([]);
  bus.emit('game:use-item', 'hammer');
  expect(heard.turns).toEqual([]);
  tap(20);
  expect(heard.turns.at(-1)).toMatchObject({ used: { hammer: 1, shuffle: 0 }, game: { moves: start.game.moves } });
  await settle();
  bus.emit('game:use-item', 'shuffle');
  bus.emit('game:use-item', 'shuffle');
  expect(heard.turns).toHaveLength(2);
  expect(heard.turns.at(-1)!.used).toEqual({ hammer: 1, shuffle: 1 });
});

it('5초 동안 조작이 없으면 두 칸을 흔들고, 누르면 멈춘다', async () => {
  await open();
  const tilted = () => scene.children.list.filter((child) => child.getData('block') && (child as unknown as { angle: number }).angle !== 0).length;
  await pass(4800);
  expect(tilted()).toBe(0);
  await pass(500);
  expect(tilted()).toBe(2);
  down(0);
  expect(tilted()).toBe(0);
});

it('일시정지하면 게임과 소리가 멈추고, 다른 탭에 다녀와도 정지 상태를 지킨다', async () => {
  await open();
  expect(audio.made).toBe(0);
  window.dispatchEvent(new Event('pointerup'));
  expect(audio).toMatchObject({ made: 1, state: 'running' });
  const { from, to } = findHint(start.game)!;
  swipe(from, to);
  await pass(60);
  bus.emit('game:pause');
  const frozen = scene.children.list.map((child) => (child as unknown as { x: number }).x);
  await pass(2000);
  expect(scene.children.list.map((child) => (child as unknown as { x: number }).x)).toEqual(frozen);
  expect(audio.state).toBe('suspended');
  scene.game.events.emit('hidden');
  scene.game.events.emit('visible');
  expect(audio.state).toBe('suspended');
  bus.emit('game:resume');
  expect(audio.state).toBe('running');
  await settle();
  expectSame(heard.turns[0].game);
});

it('설정에서 끈 소리와 진동은 나오지 않는다', async () => {
  const vibrate = vi.fn();
  Object.assign(navigator, { vibrate });
  await open();
  const play = async (sounds: GameStart['sounds']) => {
    load({ sounds });
    window.dispatchEvent(new Event('pointerup'));
    audio.notes = 0;
    vibrate.mockClear();
    const { from, to } = findHint(start.game)!;
    swipe(from, to);
    await settle();
    return [audio.notes > 0, vibrate.mock.calls.length > 0];
  };
  expect(await play({ bgm: false, sfx: false, vibration: false })).toEqual([false, false]);
  expect(await play({ bgm: true, sfx: false, vibration: false })).toEqual([true, false]);
  expect(await play({ bgm: false, sfx: true, vibration: true })).toEqual([true, true]);
  Reflect.deleteProperty(navigator, 'vibrate');
});

it('동작 줄이기에서는 조각과 흔들림이 없고 한 단계가 0.1초를 넘지 않는다', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  await open();
  await pass(5300);
  const { from, to } = findHint(start.game)!;
  const result = applyMove(start.game, from, to);
  const chains = result.steps.filter(({ type }) => type === 'remove').length;
  const before = time;
  swipe(from, to);
  let shards = 0;
  while (scene.locked) {
    await pass(16);
    shards += scene.children.list.filter((child) => (child as unknown as { body: unknown }).body && child.active).length;
  }
  expect(shards).toBe(0);
  expect(time - before).toBeLessThan(100 + chains * 200 + 32 * (1 + chains * 3));
  expectSame(result.state);
});

it('StrictMode에서 10번 드나들어도 캔버스와 이벤트 등록이 하나씩만 남는다', async () => {
  const own = new Map<string, Set<unknown>>();
  const watch = (target: EventTarget, name: string) => {
    const [add, remove] = [target.addEventListener.bind(target), target.removeEventListener.bind(target)];
    const of = (type: string) => own.get(`${name} ${type}`) ?? own.set(`${name} ${type}`, new Set()).get(`${name} ${type}`)!;
    vi.spyOn(target, 'addEventListener').mockImplementation((type, listener, options) => { of(type).add(listener); add(type, listener, options); });
    vi.spyOn(target, 'removeEventListener').mockImplementation((type, listener, options) => { of(type).delete(listener); remove(type, listener, options); });
  };
  const counts = () => Object.fromEntries([...own].map(([name, { size }]) => [name, size]).filter(([, size]) => size));
  watch(window, 'window');
  watch(document, 'document');
  let once = {};
  for (let i = 0; i < 10; i++) {
    const view = render(canvas());
    await frames();
    expect(document.querySelectorAll('canvas')).toHaveLength(1);
    expect(EVENTS.map(bus.count)).toEqual(EVENTS.map(() => 1));
    window.dispatchEvent(new Event('pointerup'));
    expect(audio).toMatchObject({ made: i + 1, state: 'running' });
    if (i === 0) once = counts();
    else expect(counts()).toEqual(once);
    view.unmount();
    await frames();
    expect(counts()).toEqual({});
    expect(document.querySelectorAll('canvas')).toHaveLength(0);
    expect(EVENTS.map(bus.count)).toEqual(EVENTS.map(() => 0));
    expect(audio.state).toBe('closed');
  }
});

it('화면이 다시 그려져도 게임을 새로 만들지 않는다', async () => {
  const view = render(canvas());
  await frames();
  const before = document.querySelector('canvas');
  view.rerender(canvas());
  await frames();
  expect(document.querySelector('canvas')).toBe(before);
});
