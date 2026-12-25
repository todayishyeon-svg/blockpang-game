// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RankingEntry } from '../src/services/local';
import { fakeStorage, run, saveOf } from './save.helpers';

type Row = Record<string, unknown>;
const server = vi.hoisted(() => ({ docs: new Map<string, Row>(), user: null as { uid: string; isAnonymous: boolean } | null, fail: '', hang: false, log: [] as string[], counts: { reads: 0, lists: 0, counts: 0 } }));
vi.mock('../src/services/firebase', () => ({ db: {}, auth: { get currentUser() { return server.user; } } }));
vi.mock('firebase/firestore/lite', async () => {
  const { fakeQueries } = await import('./firestore.mock');
  const check = async () => { if (server.hang) await new Promise(() => {}); if (server.fail) throw Object.assign(new Error('비밀 내용'), { code: server.fail }); };
  const { api, counts } = fakeQueries(server.docs, check);
  server.counts = counts;
  const read = async (path: string) => { await check(); server.log.push(`get ${path}`); const data = server.docs.get(path); return { exists: () => data !== undefined, data: () => data }; };
  return {
    ...api,
    doc: (_: unknown, ...path: string[]) => path.join('/'), serverTimestamp: () => 'NOW', getDoc: read,
    // 보안 규칙처럼 이미 있거나 대상이 없으면 거절한다.
    setDoc: async (path: string, data: Row) => {
      await check();
      if (server.docs.has(path) || !server.docs.has(`rankings/${String(data.target)}`)) throw Object.assign(new Error('비밀 내용'), { code: 'permission-denied' });
      server.docs.set(path, data);
    },
    runTransaction: async (_: unknown, work: (tx: object) => Promise<unknown>) => {
      const writes: (() => void)[] = [];
      const result = await work({
        get: (path: string) => { if (writes.length) throw new Error('쓰기 뒤에 읽었다'); return read(path); },
        set: (path: string, data: Row) => writes.push(() => { server.log.push(`set ${path}`); server.docs.set(path, structuredClone(data)); }),
      });
      await check();
      writes.forEach((write) => write());
      return result;
    },
  };
});

const stops: (() => void)[] = [];
let storage = fakeStorage();
async function open(uid = 'me', guest = false) {
  vi.stubGlobal('localStorage', storage);
  vi.resetModules();
  server.user = { uid, isAnonymous: guest };
  const api = { ...(await import('../src/services/ranking')), ...(await import('../src/services/save')), ...(await import('../src/services/local')) };
  Object.assign(server.counts, { reads: 0, lists: 0, counts: 0 });
  return { ...api, load: async () => { const loaded = api.loadSave(uid); stops.push(loaded.stop); await loaded.synced; server.log = []; } };
}
const rank = (id: string, totalScore: number, patch: Row = {}) => server.docs.set(`rankings/${id}`, { nickname: id, totalScore, clearedStages: 1, comment: '', hidden: false, isSample: false, updatedAt: { toMillis: () => 5 }, ...patch });
const me = (total = 0, guest = false) => ({ uid: 'me', guest, total });
const STAGE = { 1: { best: 2000, stars: 2 as const } };
const putSave = (patch: object = {}) => server.docs.set('saves/me', { ...saveOf({ stages: STAGE, replayClears: 1 }), updatedAt: 'OLD', ...patch });

beforeEach(() => {
  storage = fakeStorage();
  server.docs.clear();
  Object.assign(server, { fail: '', hang: false, log: [] });
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
});
afterEach(() => { stops.splice(0).forEach((stop) => stop()); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('총점 순서로 50명까지, 숨긴 글을 빼고 읽는다. 읽기는 51번이다', async () => {
  const app = await open();
  for (let i = 1; i <= 60; i++) rank(`u${i}`, i * 100);
  rank('hidden', 99_999, { hidden: true });
  const { rows, mine } = await app.loadRankings(me(5550));
  expect(rows).toHaveLength(50);
  expect(rows[0]).toEqual({ id: 'u60', nickname: 'u60', totalScore: 6000, clearedStages: 1, comment: '', isSample: false, updatedAt: 5 });
  expect(rows.some(({ id }) => id === 'hidden')).toBe(false);
  // 5,600점부터 6,000점까지 5명이 위에 있다. 숨긴 사람은 세지 않는다.
  expect(mine).toEqual({ uid: 'me', total: 5550, rank: 6 });
  expect(server.counts).toEqual({ reads: 51, lists: 1, counts: 1 });
});

it('동점은 같은 순위이고, 내 순위도 같은 기준이다', async () => {
  const app = await open();
  for (const [id, total] of [['a', 300], ['b', 200], ['me', 200], ['c', 100]] as const) rank(id, total);
  const { rows, mine } = await app.loadRankings(me(200));
  expect(app.withRanks(rows).map((row) => row.rank)).toEqual([1, 2, 2, 4]);
  expect(mine?.rank).toBe(2);
});

it('5분 동안은 다시 열어도 서버를 읽지 않는다. 총점이 바뀌면 내 순위만 다시 센다', async () => {
  rank('a', 300);
  let app = await open();
  const first = await app.loadRankings(me(200));
  vi.advanceTimersByTime(5 * 60_000 - 1);
  app = await open();
  expect(await app.loadRankings(me(200))).toEqual(first);
  expect(server.counts).toEqual({ reads: 0, lists: 0, counts: 0 });
  expect(await app.loadRankings(me(400))).toEqual({ ...first, mine: { uid: 'me', total: 400, rank: 1 } });
  expect(server.counts).toMatchObject({ lists: 0, counts: 1 });
  vi.advanceTimersByTime(1);
  expect((await app.loadRankings(me(400))).savedAt).toBeGreaterThan(first.savedAt);
  expect(server.counts).toMatchObject({ lists: 1, counts: 2 });
});

it('다른 계정이 이 기기의 순위를 이어받지 않고, 시계가 거꾸로 가면 다시 읽는다', async () => {
  rank('a', 300);
  const app = await open();
  await app.loadRankings(me(200));
  expect((await app.loadRankings({ uid: 'other', guest: false, total: 500 })).mine).toEqual({ uid: 'other', total: 500, rank: 1 });
  expect(server.counts.lists).toBe(1);
  vi.setSystemTime(Date.now() - 60_000);
  await app.loadRankings(me(200));
  expect(server.counts.lists).toBe(2);
});

it('새로고침은 30초에 한 번만 다시 읽는다. 동시에 두 번 불러도 한 번이다', async () => {
  rank('a', 300);
  const app = await open();
  await Promise.all([app.loadRankings(me(200)), app.loadRankings(me(200))]);
  expect(server.counts).toMatchObject({ lists: 1, counts: 1 });
  expect(app.refreshWait()).toBe(30);
  vi.advanceTimersByTime(29_000);
  await app.loadRankings(me(200), true);
  expect([app.refreshWait(), server.counts.lists]).toEqual([1, 1]);
  vi.advanceTimersByTime(1000);
  await app.loadRankings(me(200), true);
  expect([app.refreshWait(), server.counts.lists, server.counts.counts]).toEqual([30, 2, 2]);
});

it('게스트와 0점은 순위를 세지 않는다', async () => {
  rank('a', 300);
  const app = await open('me', true);
  expect((await app.loadRankings(me(200, true))).mine).toBeNull();
  expect((await app.loadRankings(me(0))).mine).toBeNull();
  expect(server.counts).toEqual({ reads: 1, lists: 1, counts: 0 });
});

it('읽기에 실패하거나 8초를 넘으면 예외를 던지고 보관본은 그대로다', async () => {
  rank('a', 300);
  const app = await open();
  const first = await app.loadRankings(me());
  vi.advanceTimersByTime(31_000);
  server.fail = 'unavailable';
  await expect(app.loadRankings(me(), true)).rejects.toMatchObject({ code: 'unavailable' });
  Object.assign(server, { fail: '', hang: true });
  const late = expect(app.loadRankings(me(), true)).rejects.toMatchObject({ code: 'timeout' });
  await vi.advanceTimersByTimeAsync(8000);
  await late;
  expect(app.localRankings.read()).toEqual(first);
});

it('총점이 바뀌면 세이브와 랭킹을 한 트랜잭션에서 쓴다. 그대로면 랭킹은 쓰지 않는다', async () => {
  const app = await open();
  await app.load();
  await app.finishRun(run());
  expect(server.log).toEqual(['get saves/me', 'get rankings/me', 'set saves/me', 'set rankings/me']);
  expect(server.docs.get('rankings/me')).toEqual({ nickname: (server.docs.get('saves/me') as Row).nickname, totalScore: 2000, clearedStages: 1, comment: '', hidden: false, isSample: false, updatedAt: 'NOW' });
  server.log = [];
  await app.finishRun(run({ runId: 'run-2', score: 1000 }));
  expect(server.log.filter((each) => each.startsWith('set'))).toEqual(['set saves/me']);
});

it('게스트는 랭킹을 읽지도 쓰지도 않고, 소감은 이 기기에 둔다', async () => {
  const app = await open('me', true);
  await app.load();
  await app.finishRun(run());
  expect(await app.saveComment('재밌다')).toMatchObject({ pending: false });
  expect(server.docs.has('rankings/me')).toBe(false);
  expect(server.log.join()).not.toContain('rankings');
  expect(app.localComment('me').read()).toEqual({ text: '재밌다', pending: true });
});

it('연결한 직후에는 총점이 그대로여도 게스트 때 적은 소감과 함께 올린다', async () => {
  const app = await open('me', true);
  await app.load();
  await app.finishRun(run());
  await app.saveComment('재밌다');
  server.user = { uid: 'me', isAnonymous: false };
  expect(await app.saveNow()).toMatchObject({ pending: false, notice: null });
  expect(server.docs.get('rankings/me')).toMatchObject({ totalScore: 2000, comment: '재밌다' });
  expect(app.localComment('me').read()?.pending).toBe(false);
});

it('숨긴 글은 점수, 이름, 소감을 고쳐도 숨긴 채로 남는다', async () => {
  putSave();
  rank('me', 2000, { hidden: true, comment: '옛 소감' });
  const app = await open();
  await app.load();
  await app.finishRun(run({ stage: 2, score: 3000 }));
  expect(server.docs.get('rankings/me')).toMatchObject({ hidden: true, totalScore: 5000, comment: '옛 소감' });
  await app.renameSave('새이름');
  await app.saveComment('새 소감');
  expect(server.docs.get('rankings/me')).toMatchObject({ hidden: true, totalScore: 5000, nickname: '새이름', comment: '새 소감' });
});

it('소감을 보내지 못하면 이 기기에 남기고 다시 열었을 때 보낸다. 보내는 동안 고친 소감도 남는다', async () => {
  putSave();
  let app = await open();
  await app.load();
  server.fail = 'unavailable';
  expect(await app.saveComment('첫 소감')).toMatchObject({ pending: true, notice: { message: '이 기기에 저장했어요. 연결되면 서버에도 저장할게요' } });
  stops.splice(0).forEach((stop) => stop());
  server.fail = '';
  app = await open();
  await app.load();
  expect(server.docs.get('rankings/me')).toMatchObject({ comment: '첫 소감', totalScore: 2000 });
  expect(app.getSaveState().pending).toBe(false);
  await Promise.all([app.saveComment('둘째'), app.saveComment('셋째')]);
  await app.flush();
  expect(server.docs.get('rankings/me')).toMatchObject({ comment: '셋째' });
  expect([app.getSaveState().pending, app.localComment('me').read()]).toEqual([false, { text: '셋째', pending: false }]);
});

it('금지어와 연락처는 서버에 보내기 전에 막는다', async () => {
  putSave();
  const app = await open();
  await app.load();
  await expect(app.saveComment('010-1234-5678')).rejects.toThrow(RangeError);
  await expect(app.renameSave('ㅅㅂ')).rejects.toThrow(RangeError);
  expect(server.log).toEqual([]);
});

it('신고는 한 번만 한다. 다른 기기에서 이미 했거나 대상이 없으면 구분해서 알린다', async () => {
  rank('a', 300);
  rank('b', 200);
  server.docs.set('reports/me_b', { from: 'me' });
  const app = await open();
  expect(await app.reportRanking('me', 'a', 'spam')).toBe('sent');
  expect(server.docs.get('reports/me_a')).toEqual({ from: 'me', target: 'a', reason: 'spam', createdAt: 'NOW' });
  expect(await app.reportRanking('me', 'a', 'abuse')).toBe('already');
  expect(await app.reportRanking('me', 'b', 'abuse')).toBe('already');
  expect(await app.reportRanking('me', 'ghost', 'abuse')).toBe('gone');
  server.fail = 'unavailable';
  rank('c', 100);
  await expect(app.reportRanking('me', 'c', 'other')).rejects.toMatchObject({ code: 'unavailable' });
  server.fail = '';
  expect(await app.reportRanking('me', 'c', 'other')).toBe('sent');
});

it('내 글과 예시 글은 신고할 수 없다', async () => {
  const app = await open();
  const row = (id: string, isSample = false): RankingEntry => ({ id, nickname: id, totalScore: 1, clearedStages: 1, comment: '', isSample, updatedAt: 0 });
  expect([row('me'), row('sample-01', true), row('a')].map((each) => app.canReport('me', each))).toEqual([false, false, true]);
});
