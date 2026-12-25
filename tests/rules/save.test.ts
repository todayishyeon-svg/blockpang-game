// @vitest-environment jsdom
/** 저장 기능을 진짜 Firestore 에뮬레이터와 보안 규칙으로 확인한다. */
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import type { Firestore } from 'firebase/firestore';
import { doc, getDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { fakeStorage, items, run, saveOf } from '../save.helpers';

const connection = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/services/firebase', () => ({ get db() { return connection.db; } }));

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-block-pang', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
beforeEach(() => env.clearFirestore());
afterEach(() => { stops.splice(0).forEach((stop) => stop()); vi.unstubAllGlobals(); });
afterAll(() => env.cleanup());

const stops: (() => void)[] = [];
/** 게스트 me로 로그인한 새 기기 */
async function device(uid = 'me') {
  const storage = fakeStorage();
  const db = env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous', identities: {} } }).firestore() as unknown as Firestore;
  /** localStorage는 전역 하나뿐이라, 기기를 바꿀 때 부르고 한 번에 한 기기만 움직인다. */
  const use = () => { vi.stubGlobal('localStorage', storage); connection.db = db; };
  use();
  vi.resetModules();
  const api = await import('../../src/services/save');
  return { ...api, use, storage, open: () => { const loaded = api.loadSave('me'); stops.push(loaded.stop); return loaded; }, read: () => getDoc(doc(db, 'saves/me')) };
}
const updatedAt = async (d: Awaited<ReturnType<typeof device>>) => (await d.read()).data()?.updatedAt.toMillis() as number;

it('새 세이브 만들기, 판 끝내기, 바뀐 것이 없으면 쓰지 않기', async () => {
  const phone = await device();
  expect(await phone.open().synced).toMatchObject({ pending: false, notice: null });
  expect(await phone.finishRun(run())).toMatchObject({ pending: false, notice: null });
  expect((await phone.read()).data()).toMatchObject({ stages: { 1: { best: 2000, stars: 2 } }, replayClears: 1 });
  const time = await updatedAt(phone);
  expect(await phone.open().synced).toMatchObject({ pending: false, notice: null });
  expect(await updatedAt(phone)).toBe(time);
});

it('스테이지 10개를 모두 깨도 저장된다', async () => {
  const phone = await device();
  await phone.open().synced;
  for (let stage = 1; stage <= 10; stage++) expect((await phone.finishRun(run({ runId: `run-${stage}`, stage, score: 99_999, stars: 3 }))).notice).toBeNull();
  expect((await phone.read()).data()).toMatchObject({ replayClears: 10, stages: { 10: { best: 15_000, stars: 3 } } });
});

it('두 기기가 서로 다른 스테이지를 깨도 모두 남는다', async () => {
  const phone = await device();
  await phone.open().synced;
  const laptop = await device();
  await laptop.open().synced;
  phone.use();
  await phone.finishRun(run({ runId: 'p', stage: 1, score: 1500 }));
  laptop.use();
  await laptop.finishRun(run({ runId: 'l', stage: 2, score: 2500 }));
  expect((await laptop.read()).data()?.stages).toEqual({ 1: { best: 1500, stars: 2 }, 2: { best: 2500, stars: 2 } });
});

it('코인이 음수가 되는 두 기록도 규칙을 통과하게 합친다', async () => {
  const phone = await device();
  await env.withSecurityRulesDisabled(async (context) => { await context.firestore().doc('saves/me').set({ ...saveOf({ bought: items(0, 2), used: items(0, 1) }), updatedAt: new Date() }); });
  phone.storage.data.set('blockpang:v2:me:save', JSON.stringify({ save: saveOf({ bought: items(2) }), pending: true, runId: null, tempName: false }));
  expect(await phone.open().synced).toMatchObject({ pending: false, notice: null, save: { bought: items(2), used: items() } });
  expect((await phone.read()).data()).toMatchObject({ bought: items(2), used: items() });
});

it('권한이 없으면 로그인 안내를 하고 기록은 이 기기에 남긴다', async () => {
  const other = await device('other');
  expect((await other.open().synced).notice).toEqual({ kind: 'permission-denied', message: '로그인이 풀렸어요. 다시 로그인해 주세요', retryable: false });
  expect(await other.finishRun(run())).toMatchObject({ pending: true, save: { replayClears: 1 } });
});
