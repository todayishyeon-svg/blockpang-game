// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveState } from '../src/services/save';
import type { Save } from '../src/services/saveData';
import { fakeStorage, items, run, saveOf } from './save.helpers';

/** 서버 흉내. 트랜잭션이 읽고 쓴 횟수를 센다. */
const server = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(), reads: 0, writes: 0,
  /** 던질 오류 코드 */
  error: '' as string,
  /** 값이 있으면 이것이 끝난 뒤에 저장한다 */
  gate: null as Promise<void> | null,
  /** 값이 있으면 이것이 끝난 뒤에 오류를 던진다 */
  failAfter: null as Promise<void> | null,
}));
vi.mock('../src/services/firebase', () => ({ db: {}, auth: { currentUser: null } }));
vi.mock('firebase/firestore/lite', () => ({
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  serverTimestamp: () => 'SERVER_TIME',
  runTransaction: async (_db: unknown, work: (tx: object) => Promise<unknown>) => {
    if (server.error) await Promise.resolve();
    if (server.error) await server.failAfter;
    if (server.error) throw Object.assign(new Error('비밀 내용'), { code: server.error });
    if (server.gate) await server.gate;
    let write = () => {};
    const result = await work({
      get: async (path: string) => { server.reads++; const data = server.docs.get(path); return { exists: () => data !== undefined, data: () => data }; },
      set: (path: string, data: Record<string, unknown>) => { write = () => { server.writes++; server.docs.set(path, structuredClone(data)); }; },
    });
    write();
    return result;
  },
}));

type Api = typeof import('../src/services/save');
/** 테스트가 끝나면 모든 브라우저의 online 이벤트를 해제한다. */
const stops: (() => void)[] = [];
/** 브라우저 하나를 새로 연다. 같은 저장소로 다시 열면 새로고침과 같다. */
async function open(storage = fakeStorage()): Promise<Api & { storage: ReturnType<typeof fakeStorage> }> {
  vi.stubGlobal('localStorage', storage);
  vi.resetModules();
  const api = await import('../src/services/save');
  const loadSave: Api['loadSave'] = (owner) => {
    const loaded = api.loadSave(owner);
    stops.push(loaded.stop);
    return loaded;
  };
  return { ...api, loadSave, storage };
}
const stored = (uid = 'me') => server.docs.get(`saves/${uid}`) as unknown as Save;
const put = (save: Save, uid = 'me') => server.docs.set(`saves/${uid}`, { ...save, updatedAt: 'OLD' });
const counts = () => { const now = [server.reads, server.writes]; server.reads = server.writes = 0; return now; };
const localRecord = (storage: ReturnType<typeof fakeStorage>, uid = 'me') => JSON.parse(storage.data.get(`blockpang:v2:${uid}:save`)!);

beforeEach(() => { server.docs.clear(); server.error = ''; server.gate = server.failAfter = null; counts(); });
afterEach(() => { stops.splice(0).forEach((stop) => stop()); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('loadSave', () => {
  it('서버에 없으면 새 세이브를 만든다. 코인은 저장하지 않는다', async () => {
    const app = await open();
    const loaded = app.loadSave('me');
    expect(loaded.save).toBeNull();
    const { save, pending, notice, syncing } = await loaded.synced;
    expect(save).toMatchObject({ nickname: expect.stringMatching(/^블록\d{4}$/), stages: {}, replayClears: 0 });
    expect({ pending, notice, syncing }).toEqual({ pending: false, notice: null, syncing: false });
    expect(stored()).toEqual({ ...save, updatedAt: 'SERVER_TIME' });
    expect(Object.keys(stored()).sort()).toEqual(['bought', 'nickname', 'replayClears', 'stages', 'updatedAt', 'used', 'version']);
    expect(counts()).toEqual([1, 1]);
  });

  it('로컬 값을 먼저 돌려주고, 서버와 합친 뒤 다시 알린다. 바뀐 것이 없으면 쓰지 않는다', async () => {
    const app = await open();
    put(saveOf({ stages: { 1: { best: 100, stars: 1 } }, replayClears: 1 }));
    await app.loadSave('me').synced;
    put(saveOf({ nickname: '다른기기', stages: { 1: { best: 100, stars: 1 }, 2: { best: 200, stars: 2 } }, replayClears: 2 }));
    const again = await open(app.storage);
    const heard: SaveState[] = [];
    again.subscribeSave(() => heard.push(again.getSaveState()));
    counts();
    const loaded = again.loadSave('me');
    expect(loaded.save?.stages).toEqual({ 1: { best: 100, stars: 1 } });
    expect(heard[0].save).toEqual(loaded.save);
    expect((await loaded.synced).save).toMatchObject({ nickname: '다른기기', stages: { 2: { best: 200, stars: 2 } }, replayClears: 2 });
    expect(heard.at(-1)).toBe(again.getSaveState());
    expect(counts()).toEqual([1, 0]);
  });

  it('두 번 불러도 서버는 한 번만 읽는다(StrictMode)', async () => {
    const app = await open();
    app.loadSave('me').stop();
    const { synced } = app.loadSave('me');
    expect(app.getSaveState().syncing).toBe(true);
    await synced;
    expect(app.getSaveState().syncing).toBe(false);
    expect(counts()).toEqual([1, 1]);
  });

  it.each([[true, '로컬이름'], [false, '서버이름']])('미전송이 %s면 닉네임은 %s', async (pending, nickname) => {
    const app = await open();
    put(saveOf({ nickname: '서버이름' }));
    app.storage.data.set('blockpang:v2:me:save', JSON.stringify({ save: saveOf({ nickname: '로컬이름' }), pending, runId: null, tempName: false }));
    expect((await app.loadSave('me').synced).save?.nickname).toBe(nickname);
    expect(stored().nickname).toBe(nickname);
    expect(counts()).toEqual([1, pending ? 1 : 0]);
  });

  it('읽지 못하면 안내하고, 임시 닉네임으로 서버의 이름을 덮지 않는다', async () => {
    const app = await open();
    put(saveOf({ nickname: '원래이름', replayClears: 3 }));
    server.error = 'unavailable';
    expect(await app.loadSave('me').synced).toMatchObject({ save: null, notice: { kind: 'unavailable', message: '기록을 불러오지 못했어요. 다시 시도해 주세요', retryable: true } });
    expect(await app.finishRun(run())).toMatchObject({ pending: true, save: { stages: { 1: { best: 2000, stars: 2 } } } });
    server.error = '';
    expect(await app.flush()).toMatchObject({ pending: false, notice: null });
    expect(stored()).toMatchObject({ nickname: '원래이름', stages: { 1: { best: 2000 } }, replayClears: 3 });
  });

  it('모르는 형식의 서버 세이브는 덮어쓰지 않는다', async () => {
    const app = await open();
    server.docs.set('saves/me', { version: 2 });
    expect((await app.loadSave('me').synced).notice?.kind).toBe('unknown');
    await app.finishRun(run());
    expect(stored()).toEqual({ version: 2 });
  });
});

describe('finishRun', () => {
  it('로컬에 먼저 반영하고 서버에 저장한다. 한 판에 읽기 1번, 쓰기 1번', async () => {
    const app = await open();
    await app.loadSave('me').synced;
    counts();
    const done = app.finishRun(run());
    expect(app.getSaveState()).toMatchObject({ pending: true, save: { stages: { 1: { best: 2000, stars: 2 } }, replayClears: 1 } });
    expect(localRecord(app.storage)).toMatchObject({ pending: true, runId: 'run-1' });
    expect(await done).toMatchObject({ pending: false, notice: null });
    expect(stored()).toMatchObject({ stages: { 1: { best: 2000, stars: 2 } }, replayClears: 1 });
    expect(localRecord(app.storage)).toMatchObject({ pending: false, runId: 'run-1' });
    expect(counts()).toEqual([1, 1]);
  });

  it('같은 runId는 동시에, 다시, 새로고침한 뒤에 불러도 한 번만 반영한다', async () => {
    const app = await open();
    await app.loadSave('me').synced;
    counts();
    await Promise.all([app.finishRun(run()), app.finishRun(run())]);
    await app.finishRun(run());
    expect(counts()).toEqual([1, 1]);
    const again = await open(app.storage);
    await again.loadSave('me').synced;
    await again.finishRun(run());
    expect(stored().replayClears).toBe(1);
    await again.finishRun(run({ runId: 'run-2' }));
    expect(stored().replayClears).toBe(2);
  });

  it('바뀐 것이 없는 실패한 판은 서버를 부르지 않는다. 아이템을 썼으면 저장한다', async () => {
    const app = await open();
    put(saveOf({ bought: items(1) }));
    await app.loadSave('me').synced;
    counts();
    await app.finishRun(run({ cleared: false, stars: 0 }));
    expect(counts()).toEqual([0, 0]);
    // 쓴 아이템은 이 기기에 바로 남고, 새로고침해도 판이 끝나기 전에는 서버에 쓰지 않는다.
    app.spendItems(items(1));
    expect(app.getSaveState()).toMatchObject({ pending: false, save: { used: items(1) } });
    expect(localRecord(app.storage)).toMatchObject({ pending: false, save: { used: items(1) } });
    await app.loadSave('me').synced;
    await app.flush();
    expect(counts()).toEqual([1, 0]);
    expect(app.getSaveState()).toMatchObject({ pending: false, save: { used: items(1) } });
    await app.finishRun(run({ runId: 'run-2', cleared: false, stars: 0, usedItem: true }));
    expect(counts()).toEqual([1, 1]);
    expect(stored()).toMatchObject({ used: items(1), replayClears: 0, stages: {} });
  });

  it('서버가 실패하면 미전송으로 남고, flush가 한 번에 보낸다', async () => {
    const app = await open();
    await app.loadSave('me').synced;
    server.error = 'resource-exhausted';
    expect(await app.finishRun(run())).toMatchObject({ pending: true, syncing: false, notice: { kind: 'resource-exhausted' } });
    await app.finishRun(run({ runId: 'run-2', stage: 2 }));
    expect(stored().replayClears).toBe(0);
    server.error = '';
    counts();
    expect(await app.flush()).toMatchObject({ pending: false, notice: null });
    expect(stored()).toMatchObject({ replayClears: 2, stages: { 1: { best: 2000 }, 2: { best: 2000 } } });
    expect(counts()).toEqual([1, 1]);
    await app.flush();
    expect(counts()).toEqual([0, 0]);
  });

  it('오프라인에서 깬 기록은 새로고침해도 남고, 인터넷이 연결되면 저장된다. stop 뒤에는 보내지 않는다', async () => {
    const first = await open();
    await first.loadSave('me').synced;
    server.error = 'unavailable';
    await first.finishRun(run());
    first.loadSave('me').stop();
    const app = await open(first.storage);
    const loaded = app.loadSave('me');
    expect(loaded.save?.stages[1].best).toBe(2000);
    expect(await loaded.synced).toMatchObject({ pending: true, notice: { message: '이 기기에 저장했어요. 연결되면 서버에도 저장할게요' } });
    server.error = '';
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(app.getSaveState()).toMatchObject({ pending: false, notice: null }));
    expect(stored().stages[1].best).toBe(2000);
    server.error = 'unavailable';
    await app.finishRun(run({ runId: 'run-2' }));
    loaded.stop();
    server.error = '';
    counts();
    window.dispatchEvent(new Event('online'));
    await Promise.resolve();
    expect(counts()).toEqual([0, 0]);
  });

  it('8초를 넘으면 안내하고, 늦게 성공해도 결과가 같다', async () => {
    const app = await open();
    await app.loadSave('me').synced;
    vi.useFakeTimers();
    let release = () => {};
    server.gate = new Promise((resolve) => { release = resolve; });
    const done = app.finishRun(run());
    let settled = false;
    void done.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(7999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await done).toMatchObject({ pending: true, syncing: false, notice: { kind: 'timeout', message: '이 기기에 저장했어요. 연결되면 서버에도 저장할게요' } });
    // 다시 보낸 요청이 먼저 끝나고, 처음 요청이 나중에 끝난다
    server.gate = null;
    expect(await app.flush()).toMatchObject({ pending: false, notice: null });
    const after = structuredClone(stored());
    counts();
    release();
    await vi.advanceTimersByTimeAsync(10);
    expect(counts()).toEqual([1, 0]);
    expect(stored()).toEqual(after);
    expect(app.getSaveState()).toMatchObject({ pending: false, notice: null, save: { replayClears: 1 } });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('다른 탭이 미전송으로 남긴 기록을 보내지 못하면 미전송이라고 알린다', async () => {
    const app = await open();
    await app.loadSave('me').synced;
    const local = JSON.parse(app.storage.data.get('blockpang:v2:me:save')!);
    app.storage.data.set('blockpang:v2:me:save', JSON.stringify({ ...local, save: { ...local.save, replayClears: 3 }, pending: true }));
    server.error = 'unavailable';
    expect(await app.flush()).toMatchObject({ pending: true });
  });
  it('다시 보내지 않아도 늦은 성공이 미전송 표시를 지운다', async () => {
    const app = await open();
    await app.loadSave('me').synced;
    vi.useFakeTimers();
    let release = () => {};
    server.gate = new Promise((resolve) => { release = resolve; });
    const done = app.finishRun(run());
    await vi.advanceTimersByTimeAsync(8000);
    await done;
    release();
    await vi.advanceTimersByTimeAsync(10);
    expect(app.getSaveState()).toMatchObject({ pending: false, notice: null });
    expect(localRecord(app.storage).pending).toBe(false);
  });

  it('저장하는 동안 깬 다음 판도 빠지지 않는다', async () => {
    const app = await open();
    await app.loadSave('me').synced;
    let release = () => {};
    server.gate = new Promise((resolve) => { release = resolve; });
    const first = app.finishRun(run());
    const second = app.finishRun(run({ runId: 'run-2', stage: 2 }));
    release();
    await Promise.all([first, second]);
    expect(app.getSaveState()).toMatchObject({ pending: false, syncing: false });
    expect(stored()).toMatchObject({ replayClears: 2, stages: { 1: { best: 2000 }, 2: { best: 2000 } } });
  });

  it('앞 요청이 다음 판까지 저장했으면, 뒤 요청이 실패해도 안내가 남지 않는다', async () => {
    const app = await open();
    await app.loadSave('me').synced;
    let release = () => {};
    server.gate = new Promise((resolve) => { release = resolve; });
    const first = app.finishRun(run());
    server.error = 'unavailable';
    const second = app.finishRun(run({ runId: 'run-2', stage: 2 }));
    // 뒤 요청은 앞 요청이 끝난 다음에 실패한다
    server.failAfter = first.then(() => {});
    release();
    await Promise.all([first, second]);
    expect(stored().replayClears).toBe(2);
    expect(app.getSaveState()).toMatchObject({ pending: false, syncing: false, notice: null });
  });

  it('잘못된 결과와 loadSave 전의 호출은 거절한다', async () => {
    const app = await open();
    await expect(app.finishRun(run())).rejects.toThrow('loadSave');
    await app.loadSave('me').synced;
    await expect(app.finishRun(null as never)).rejects.toThrow(RangeError);
    for (const patch of [{ cleared: 'false' as never }, { cleared: undefined }, { stars: 0 as const }, { stage: 11 }, { stage: 0 }, { score: NaN }, { score: -1 }, { stars: 4 as 3 }, { runId: '' }, { usedItem: 1 as never }]) {
      await expect(app.finishRun(run(patch))).rejects.toThrow(RangeError);
    }
    expect(app.getSaveState().pending).toBe(false);
  });
});

it('두 기기가 서로 다른 스테이지를 깨면 모두 남는다', async () => {
  put(saveOf());
  const phone = await open();
  await phone.loadSave('me').synced;
  const laptop = await open();
  await laptop.loadSave('me').synced;
  vi.stubGlobal('localStorage', phone.storage);
  await phone.finishRun(run({ runId: 'p', stage: 1, score: 1500 }));
  vi.stubGlobal('localStorage', laptop.storage);
  await laptop.finishRun(run({ runId: 'l', stage: 2, score: 2500 }));
  expect(stored().stages).toEqual({ 1: { best: 1500, stars: 2 }, 2: { best: 2500, stars: 2 } });
  expect(laptop.getSaveState().save?.stages).toEqual(stored().stages);
  const phoneAgain = await open(phone.storage);
  expect((await phoneAgain.loadSave('me').synced).save?.stages).toEqual(stored().stages);
});

it('계정을 바꾸면 앞 계정의 늦은 결과가 섞이지 않는다', async () => {
  const app = await open();
  let release = () => {};
  server.gate = new Promise((resolve) => { release = resolve; });
  const old = app.loadSave('me');
  server.gate = null;
  await app.loadSave('other').synced;
  const { save } = app.getSaveState();
  release();
  await old.synced;
  expect(app.getSaveState().save).toEqual(save);
  expect(app.getSaveState().save).toEqual(localRecord(app.storage, 'other').save);
});

it('stop 뒤에 늦게 온 결과가 지운 기록을 되살리지 않는다', async () => {
  const app = await open();
  let release = () => {};
  server.gate = new Promise((resolve) => { release = resolve; });
  const loaded = app.loadSave('me');
  loaded.stop();
  app.storage.data.clear();
  release();
  await loaded.synced;
  expect(app.storage.data.size).toBe(0);
});

it('기록을 지우기 전에 보낸 저장은, 지우기에 실패한 뒤에 도착해도 세이브를 되살리지 않는다', async () => {
  const app = await open();
  await app.loadSave('me').synced;
  let release = () => {};
  server.gate = new Promise((resolve) => { release = resolve; });
  void app.renameSave('늦은이름');
  app.holdSave(true);
  server.docs.clear();
  app.storage.data.clear();
  app.holdSave(false);
  expect(app.getSaveState().syncing).toBe(false);
  release();
  await new Promise((resolve) => setTimeout(resolve, 5));
  expect([server.docs.size, app.storage.data.size]).toEqual([0, 0]);
  // 그만두면 새 기록으로 다시 시작할 수 있다
  server.gate = null;
  expect(await app.refreshSave()).toMatchObject({ pending: false, notice: null });
  expect(stored().replayClears).toBe(0);
});

it('이 기기에 기록이 없으면 사용량을 넘겨도 저장했다고 말하지 않는다', async () => {
  const app = await open();
  server.error = 'resource-exhausted';
  expect((await app.loadSave('me').synced).notice).toMatchObject({ kind: 'resource-exhausted', message: '기록을 불러오지 못했어요. 다시 시도해 주세요' });
});

it('localStorage를 못 써도 판을 반영하고 서버에 저장한다. 실패하면 이 기기에 저장했다고 말하지 않는다', async () => {
  const app = await open();
  app.storage.broken = true;
  await app.loadSave('me').synced;
  expect(await app.finishRun(run())).toMatchObject({ pending: false, notice: null });
  expect(stored().replayClears).toBe(1);
  server.error = 'unavailable';
  const { notice, save } = await app.finishRun(run({ runId: 'run-2' }));
  expect(notice?.message).toBe('기록을 저장하지 못했어요. 창을 닫지 말고 다시 시도해 주세요');
  expect(save?.replayClears).toBe(2);
});

it('손상된 로컬 세이브는 무시하고 서버 값을 쓴다', async () => {
  const app = await open();
  put(saveOf({ replayClears: 4 }));
  app.storage.data.set('blockpang:v2:me:save', '{"save":{"version":1');
  const loaded = app.loadSave('me');
  expect(loaded.save).toBeNull();
  expect((await loaded.synced).save?.replayClears).toBe(4);
});
