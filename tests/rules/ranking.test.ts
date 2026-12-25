// @vitest-environment jsdom
/** 랭킹과 신고를 진짜 Firestore 에뮬레이터와 보안 규칙으로 확인한다. */
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteApp, initializeApp } from 'firebase/app';
import type { Firestore } from 'firebase/firestore';
import { doc as adminDoc, getDoc as adminGet, setDoc as adminSet } from 'firebase/firestore';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore/lite';
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { fakeStorage, run } from '../save.helpers';

const connection = vi.hoisted(() => ({ db: null as unknown, user: null as { uid: string; isAnonymous: boolean } | null }));
vi.mock('../../src/services/firebase', () => ({ get db() { return connection.db; }, auth: { get currentUser() { return connection.user; } } }));

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-block-pang', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
beforeEach(() => env.clearFirestore());
afterEach(() => { stops.splice(0).forEach((stop) => stop()); vi.unstubAllGlobals(); });
afterAll(async () => { await Promise.all(apps.map(deleteApp)); await env.cleanup(); });

const stops: (() => void)[] = [];
const apps: ReturnType<typeof initializeApp>[] = [];
async function device(uid = 'me', guest = false) {
  const app = initializeApp({ projectId: env.projectId, apiKey: 'demo-key' }, `ranking-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  const { host, port } = env.emulators.firestore!;
  connectFirestoreEmulator(db, host, port, { mockUserToken: { sub: uid, firebase: { sign_in_provider: guest ? 'anonymous' : 'google.com', identities: guest ? {} : { 'google.com': [uid] } } } });
  vi.stubGlobal('localStorage', fakeStorage());
  Object.assign(connection, { db, user: { uid, isAnonymous: guest } });
  vi.resetModules();
  const api = { ...(await import('../../src/services/save')), ...(await import('../../src/services/ranking')), ...(await import('../../src/services/text')) };
  const loaded = api.loadSave(uid);
  stops.push(loaded.stop);
  await loaded.synced;
  return api;
}
const asAdmin = async <T>(work: (db: Firestore) => Promise<T>): Promise<T> => {
  let result!: T;
  await env.withSecurityRulesDisabled(async (context) => { result = await work(context.firestore() as unknown as Firestore); });
  return result;
};
const read = (path: string) => asAdmin(async (db) => (await adminGet(adminDoc(db, path))).data());
const rank = (id: string, totalScore: number, patch: object = {}) => asAdmin((db) => adminSet(adminDoc(db, 'rankings', id), { nickname: id, totalScore, clearedStages: 1, comment: '', hidden: false, isSample: false, updatedAt: new Date(), ...patch }));

it('세이브와 랭킹이 함께 규칙을 통과한다. 스테이지 10개를 모두 깨도 된다', async () => {
  const me = await device();
  for (let stage = 1; stage <= 10; stage++) expect((await me.finishRun(run({ runId: `r${stage}`, stage, score: 99_999, stars: 3 }))).notice).toBeNull();
  expect(await read('rankings/me')).toMatchObject({ totalScore: 150_000, clearedStages: 10, hidden: false });
});

it('게스트는 세이브만 쓰고, 목록과 순위는 규칙을 통과해 읽는다', async () => {
  await Promise.all([rank('a', 9000), rank('b', 3000), rank('secret', 99_999, { hidden: true })]);
  const guest = await device('me', true);
  expect((await guest.finishRun(run())).notice).toBeNull();
  expect(await read('rankings/me')).toBeUndefined();
  expect((await guest.loadRankings({ uid: 'me', guest: true, total: 2000 })).rows.map(({ id }) => id)).toEqual(['a', 'b']);
  const google = await device('you');
  expect((await google.loadRankings({ uid: 'you', guest: false, total: 3000 })).mine?.rank).toBe(2);
});

it('관리자가 숨긴 글을 고쳐도 규칙을 통과하고 숨긴 채로 남는다', async () => {
  const me = await device();
  await me.finishRun(run());
  await asAdmin((db) => adminSet(adminDoc(db, 'rankings/me'), { hidden: true }, { merge: true }));
  expect((await me.saveComment('소감')).notice).toBeNull();
  expect((await me.finishRun(run({ runId: 'r2', stage: 2 }))).notice).toBeNull();
  expect(await read('rankings/me')).toMatchObject({ hidden: true, comment: '소감', totalScore: 4000 });
});

/** 화면이 허용하는 가장 긴 글은 규칙도 받고, 한 칸이라도 길면 규칙도 거절해야 한다. */
it.each([
  ['한글', '가'], ['이모지', '😀'], ['피부색 이모지', '👍🏽'], ['가족 이모지', '👨‍👩‍👧‍👦'], ['국기', '🇰🇷'], ['한글과 이모지', '가😀'],
])('글자 수 기준이 규칙과 같다: %s', async (_, unit) => {
  const me = await device();
  await me.finishRun(run());
  const name = me.clip(unit.repeat(20), me.NICKNAME_MAX);
  const comment = me.clip(unit.repeat(30), me.COMMENT_MAX);
  if (name.length >= 2) expect((await me.renameSave(name)).notice, name).toBeNull();
  expect((await me.saveComment(comment)).notice, comment).toBeNull();
  expect(await read('rankings/me')).toMatchObject({ comment, ...(name.length >= 2 ? { nickname: name } : {}) });
  // 검사를 건너뛰고 한 글자 더 보낸다.
  const { doc, serverTimestamp, updateDoc } = await import('firebase/firestore/lite');
  const db = connection.db as Parameters<typeof doc>[0];
  const long = '가'.repeat(me.COMMENT_MAX - comment.length) + comment;
  await updateDoc(doc(db, 'rankings/me'), { comment: long, updatedAt: serverTimestamp() });
  await expect(updateDoc(doc(db, 'rankings/me'), { comment: `${long}가`, updatedAt: serverTimestamp() })).rejects.toMatchObject({ code: 'permission-denied' });
});

it('신고 네 가지 이유가 규칙을 통과하고, 두 번째와 사라진 대상을 구분한다', async () => {
  await Promise.all(['a', 'b', 'c', 'd'].map((id) => rank(id, 100)));
  let me = await device('me', true);
  expect(await Promise.all((['abuse', 'privacy', 'spam', 'other'] as const).map((reason, i) => me.reportRanking('me', 'abcd'[i], reason)))).toEqual(['sent', 'sent', 'sent', 'sent']);
  expect(await read('reports/me_a')).toMatchObject({ from: 'me', target: 'a', reason: 'abuse' });
  // 다른 기기라서 이 기기의 기억이 없다.
  me = await device('me', true);
  expect(await me.reportRanking('me', 'a', 'spam')).toBe('already');
  expect(await me.reportRanking('me', 'ghost', 'spam')).toBe('gone');
  await rank('b', 100, { hidden: true });
  expect(await me.reportRanking('me', 'b', 'spam')).toBe('gone');
  // 신고한 적이 없어도 이미 숨긴 기록은 받지 않는다.
  await rank('e', 100, { hidden: true });
  expect(await me.reportRanking('me', 'e', 'spam')).toBe('gone');
  expect(await read('reports/me_e')).toBeUndefined();
});
