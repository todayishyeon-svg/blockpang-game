// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Save } from '../src/services/saveData';
import { PRICES } from '../src/services/saveData';
import { fakeStorage, items, run, saveOf } from './save.helpers';

/**
 * 진짜 SDK처럼 저장하는 서버. 읽은 뒤에 문서가 바뀌었으면 거절하고, 답을 못 받으면 처음부터 다시 한다.
 * commits에 넣은 순서대로 저장을 처리한다. 비면 바로 저장한다.
 */
type Commit = 'lost' | 'denied' | Promise<void>;
const server = vi.hoisted(() => ({ docs: new Map<string, { data: Record<string, unknown>; version: number }>(), version: 0, writes: 0, down: false, hang: false, commits: [] as Commit[] }));
vi.mock('../src/services/firebase', () => ({ db: {}, auth: { currentUser: null } }));
vi.mock('firebase/firestore/lite', () => ({
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  serverTimestamp: () => 'NOW',
  runTransaction: async (_db: unknown, work: (tx: object) => Promise<unknown>) => {
    const fail = (code: string) => Object.assign(new Error('비밀 내용'), { code });
    for (let left = 5; ; left--) {
      let seen = 0;
      const writes: (() => void)[] = [];
      let path = '';
      try {
        const result = await work({
          get: async (at: string) => {
            if (server.hang) await new Promise(() => {});
            if (server.down) throw fail('unavailable');
            path = at;
            const doc = server.docs.get(at);
            seen = doc?.version ?? 0;
            return { exists: () => doc !== undefined, data: () => doc?.data };
          },
          set: (at: string, data: Record<string, unknown>) => writes.push(() => { server.writes++; server.docs.set(at, { data: structuredClone(data), version: ++server.version }); }),
        });
        const how = writes.length ? server.commits.shift() : undefined;
        if (how instanceof Promise) await how;
        if (how === 'denied') throw fail('permission-denied');
        if ((server.docs.get(path)?.version ?? 0) !== seen) throw fail('aborted');
        writes.forEach((write) => write());
        if (how === 'lost') throw fail('unavailable');
        return result;
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (left <= 1 || (code !== 'aborted' && code !== 'unavailable')) throw error;
      }
    }
  },
}));

const stops: (() => void)[] = [];
async function open(save: Partial<Save>, storage = fakeStorage()) {
  vi.stubGlobal('localStorage', storage);
  vi.resetModules();
  if (!server.docs.has('saves/me')) put(save);
  const api = { ...(await import('../src/services/save')), ...(await import('../src/services/shop')) };
  const loaded = api.loadSave('me');
  stops.push(loaded.stop);
  await loaded.synced;
  server.writes = 0;
  return { ...api, storage, coins: () => api.coinsOf(api.getSaveState().save!), bought: () => api.getSaveState().save!.bought };
}
const put = (save: Partial<Save>) => server.docs.set('saves/me', { data: { ...saveOf(save), updatedAt: 'OLD' }, version: ++server.version });
const stored = () => server.docs.get('saves/me')!.data as unknown as Save;
const RICH = { stages: { 1: { best: 2000, stars: 3 as const } }, replayClears: 10 }; // 450코인
const late = () => vi.advanceTimersByTimeAsync(8000);
const gate = () => { let release = () => {}; server.commits.push(new Promise<void>((done) => { release = done; })); return () => release(); };

beforeEach(() => {
  Object.assign(server, { version: 0, writes: 0, down: false, hang: false, commits: [] });
  server.docs.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});
afterEach(() => { stops.splice(0).forEach((stop) => stop()); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('가격이 보안 규칙, PRD와 같다', () => {
  expect(PRICES).toEqual({ hammer: 100, shuffle: 80, moves: 150 });
  for (const file of ['firestore.rules', 'docs/PRD.md']) {
    const text = readFileSync(file, 'utf8');
    const found = [...text.matchAll(/(\d+) \* d\.bought\.(hammer|shuffle|moves)/g)].map(([, price, item]) => [item, Number(price)]);
    expect(Object.fromEntries(found), file).toEqual(PRICES);
    expect(found).toHaveLength(3);
  }
  const prd = readFileSync('docs/PRD.md', 'utf8');
  expect(['망치', '섞기', '이동 \\+3'].map((name) => Number(prd.match(new RegExp(`\\| ${name} \\| (\\d+) \\|`))?.[1]))).toEqual([100, 80, 150]);
});

it.each(['hammer', 'shuffle', 'moves'] as const)('%s을 사면 서버에 저장된 뒤에 코인과 개수가 바뀐다', async (item) => {
  const app = await open(RICH);
  const release = gate();
  const done = app.buy(item);
  await vi.advanceTimersByTimeAsync(100);
  expect([app.coins(), app.getShopState().phase]).toEqual([450, 'buying']);
  release();
  expect(await done).toBe('bought');
  expect([app.coins(), app.bought()]).toEqual([450 - PRICES[item], { ...items(), [item]: 1 }]);
  expect(stored().bought).toEqual({ ...items(), [item]: 1 });
  expect(JSON.parse(app.storage.data.get('blockpang:v2:me:save')!)).toMatchObject({ pending: false, save: { bought: { [item]: 1 } } });
  expect([app.getShopState().phase, server.writes]).toEqual(['idle', 1]);
});

it('두 번, 세 번 빠르게 눌러도 한 번만 산다. 잠시 뒤에는 또 살 수 있다', async () => {
  const app = await open(RICH);
  expect(await Promise.all([app.buy('hammer'), app.buy('hammer'), app.buy('shuffle')])).toEqual(['bought', null, null]);
  await vi.advanceTimersByTimeAsync(200);
  expect(await app.buy('hammer')).toBeNull();
  await vi.advanceTimersByTimeAsync(500);
  expect(await app.buy('hammer')).toBe('bought');
  expect(stored().bought).toEqual(items(2));
});

it('산 직후에도 다른 아이템은 바로 살 수 있다', async () => {
  const app = await open(RICH);
  expect([await app.buy('hammer'), await app.buy('shuffle')]).toEqual(['bought', 'bought']);
  expect(stored().bought).toEqual(items(1, 1));
});

it('서버의 코인으로 판단한다. 다른 기기에서 써서 모자라면 사지 않고 화면을 맞춘다', async () => {
  const app = await open({});
  put({ bought: items(0, 2) });
  expect(app.coins()).toBe(200);
  expect(await app.buy('hammer')).toBe('failed');
  await vi.advanceTimersByTimeAsync(10);
  expect([app.coins(), stored().bought, server.writes]).toEqual([40, items(0, 2), 0]);
});

it('아직 보내지 못한 판의 코인으로도 사고, 그 기록도 함께 저장한다', async () => {
  const app = await open({});
  server.down = true;
  await app.finishRun(run({ stars: 3 }));
  expect(app.getSaveState().pending).toBe(true);
  server.down = false;
  await app.buy('hammer');
  await vi.advanceTimersByTimeAsync(700);
  expect(await app.buy('moves')).toBe('bought');
  expect(stored()).toMatchObject({ replayClears: 1, bought: items(1, 0, 1) });
  expect(app.getSaveState()).toMatchObject({ pending: false, notice: null });
});

it.each(['오프라인', '연결 실패', '거절'])('%s: 사지 못하고, 다시 연결돼도 나중에 사지 않는다', async (why) => {
  const app = await open(RICH);
  if (why === '오프라인') vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  if (why === '연결 실패') server.down = true;
  if (why === '거절') server.commits.push('denied');
  const before = app.storage.data.get('blockpang:v2:me:save');
  expect(await app.buy('hammer')).toBe('failed');
  expect([app.coins(), app.getSaveState().pending, app.storage.data.get('blockpang:v2:me:save')]).toEqual([450, false, before]);
  vi.restoreAllMocks();
  server.down = false;
  window.dispatchEvent(new Event('online'));
  await vi.advanceTimersByTimeAsync(20_000);
  const again = await open({}, app.storage);
  expect([again.coins(), stored().bought, server.writes]).toEqual([450, items(), 0]);
});

it('저장됐는데 답만 놓치면 SDK가 다시 시도해도 두 번 사지 않는다', async () => {
  const app = await open(RICH);
  server.commits.push('lost');
  expect(await app.buy('hammer')).toBe('bought');
  expect([stored().bought, app.coins()]).toEqual([items(1), 350]);
});

it('8초를 넘으면 서버를 다시 읽는다. 이미 샀으면 샀다고 알린다', async () => {
  const app = await open(RICH);
  let answer = () => {};
  const { data } = server.docs.get('saves/me')!;
  server.commits.push(new Promise<void>((done) => { answer = done; }));
  const done = app.buy('hammer');
  await vi.advanceTimersByTimeAsync(5000);
  // 서버에는 저장됐지만 답이 오지 않는다.
  server.docs.set('saves/me', { data: { ...data, bought: items(1) }, version: ++server.version });
  expect(app.coins()).toBe(450);
  await vi.advanceTimersByTimeAsync(3000);
  expect(await done).toBe('bought');
  expect([app.coins(), app.bought(), server.writes]).toEqual([350, items(1), 0]);
  answer();
  await vi.advanceTimersByTimeAsync(100);
  expect(stored().bought).toEqual(items(1));
});

it('8초를 넘고 사지지 않았으면 실패라고 알리고, 늦게 도착한 구매도 사지지 않는다', async () => {
  const app = await open(RICH);
  const release = gate();
  const done = app.buy('hammer');
  await late();
  expect(await done).toBe('failed');
  release();
  await vi.advanceTimersByTimeAsync(100);
  expect([stored().bought, app.coins(), app.bought()]).toEqual([items(), 450, items()]);
  expect(await app.buy('hammer')).toBe('bought');
});

it('서버를 읽지도 못한 채 8초를 넘으면 실패다. 늦게 답이 와도 사지 않는다', async () => {
  const app = await open(RICH);
  server.hang = true;
  const done = app.buy('hammer');
  await late();
  expect(await done).toBe('failed');
  expect([app.getShopState().phase, stored().bought]).toEqual(['idle', items()]);
});

it('확인도 못 하면 샀다고도 못 샀다고도 하지 않는다. 다시 확인하면 알 수 있다', async () => {
  const app = await open(RICH);
  gate();
  const done = app.buy('hammer');
  await vi.advanceTimersByTimeAsync(100);
  server.hang = true;
  await late();
  expect(app.getShopState().phase).toBe('checking');
  await late();
  expect(await done).toBe('unknown');
  expect(app.getShopState()).toEqual({ phase: 'unknown', owner: 'me', item: 'hammer', result: null });
  expect(await app.buy('shuffle')).toBeNull();
  server.hang = false;
  expect(await app.recheck()).toBe('failed');
  expect([app.getShopState().phase, app.coins(), stored().bought]).toEqual(['idle', 450, items()]);
  expect(await app.recheck()).toBeNull();
});

it('확인하지 못한 구매가 늦게 되면 코인을 맞추고 안내를 거둔다', async () => {
  const app = await open(RICH);
  const release = gate();
  const done = app.buy('hammer');
  await vi.advanceTimersByTimeAsync(100);
  server.hang = true;
  await late();
  await late();
  expect(await done).toBe('unknown');
  release();
  await vi.advanceTimersByTimeAsync(100);
  expect([app.getShopState().phase, app.coins(), stored().bought]).toEqual(['idle', 350, items(1)]);
});

it('구매를 확인하는 사이에 끝난 판도 서버에 남는다', async () => {
  const app = await open(RICH);
  const { data } = server.docs.get('saves/me')!;
  gate();
  const done = app.buy('hammer');
  await vi.advanceTimersByTimeAsync(5000);
  server.docs.set('saves/me', { data: { ...data, bought: items(1) }, version: ++server.version });
  server.down = true;
  await app.finishRun(run({ stage: 2 }));
  expect(app.getSaveState().pending).toBe(true);
  server.down = false;
  await vi.advanceTimersByTimeAsync(3000);
  expect(await done).toBe('bought');
  expect(stored()).toMatchObject({ bought: items(1), replayClears: 11, stages: { 2: { stars: 2 } } });
  expect(app.getSaveState().pending).toBe(false);
});
