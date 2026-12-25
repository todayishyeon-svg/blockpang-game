import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { assertFails as assertDenied, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import type { Firestore } from 'firebase/firestore';
import {
  collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-block-pang', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
beforeEach(() => env.clearFirestore());
afterAll(() => env.cleanup());

/** 계산 횟수 제한에 걸려서 거부된 것은 규칙이 막은 것이 아니므로 실패로 본다. */
const assertFails = async (request: Promise<unknown>) => {
  expect(String(await assertDenied(request))).not.toContain('maximum of 1000 expressions');
};

const asFirestore = (context: { firestore(): unknown }) => context.firestore() as Firestore;
/** Google을 연결한 사용자 */
const google = (uid: string) => asFirestore(env.authenticatedContext(uid, { firebase: { sign_in_provider: 'google.com', identities: { 'google.com': [uid] } } }));
const guest = (uid: string) => asFirestore(env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous', identities: {} } }));
const nobody = () => asFirestore(env.unauthenticatedContext());
/** 규칙을 건너뛰고 미리 넣어 둔다. 콘솔에서 고친 것과 같다. */
const given = (path: string, data: object) => env.withSecurityRulesDisabled((context) => setDoc(doc(asFirestore(context), path), data));

const items = (hammer = 0, shuffle = 0, moves = 0) => ({ hammer, shuffle, moves });
/** 처음 만든 세이브. 코인 200 */
const save = (patch: object = {}) => ({
  version: 1, nickname: '블록팡', stages: {}, replayClears: 0, bought: items(), used: items(), updatedAt: serverTimestamp(), ...patch,
});
const stagesOf = (count: number, best = 15_000, stars = 3) => Object.fromEntries(Array.from({ length: count }, (_, i) => [String(i + 1), { best, stars }]));
/** 스테이지 10개를 모두 최고로 깨고 아이템도 산 세이브. 총점 150,000 */
const fullSave = (patch: object = {}) => save({ stages: stagesOf(10), replayClears: 10_000, bought: items(10, 10, 10), used: items(9, 9, 9), ...patch });
const ranking = (patch: object = {}) => ({
  nickname: '블록팡', totalScore: 0, clearedStages: 0, comment: '', hidden: false, isSample: false, updatedAt: serverTimestamp(), ...patch,
});
const fullRanking = (patch: object = {}) => ranking({ totalScore: 150_000, clearedStages: 10, comment: '가'.repeat(20), ...patch });
const report = (patch: object = {}) => ({ from: 'me', target: 'other', reason: 'abuse', createdAt: serverTimestamp(), ...patch });

/** 세이브와 랭킹을 한 번에 쓴다. */
const writeBoth = (db: Firestore, saveData: object, rankingData: object, uid = 'me') =>
  writeBatch(db).set(doc(db, 'saves', uid), saveData).set(doc(db, 'rankings', uid), rankingData).commit();
/** 랭킹 화면이 쓰는 목록 */
const topRankings = (db: Firestore) => getDocs(query(collection(db, 'rankings'), where('hidden', '==', false), orderBy('totalScore', 'desc'), limit(50)));

describe('허용: 세이브', () => {
  it('내 세이브를 만들고 읽고 고치고 지운다', async () => {
    const mine = doc(guest('me'), 'saves/me');
    await assertSucceeds(setDoc(mine, save()));
    expect((await assertSucceeds(getDoc(mine))).data()).toMatchObject({ nickname: '블록팡', bought: items() });
    await assertSucceeds(updateDoc(mine, { 'stages.1': { best: 1970, stars: 2 }, replayClears: 1, updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(mine));
  });

  it('아직 없는 내 세이브를 읽는다', async () => {
    expect((await assertSucceeds(getDoc(doc(guest('me'), 'saves/me')))).exists()).toBe(false);
  });

  it.each<[string, object]>([
    ['망치 2개(200)', { bought: items(2) }],
    ['섞기 2개(160)', { bought: items(0, 2) }],
    ['이동 +3 1개(150)', { bought: items(0, 0, 1) }],
    ['별 3개와 한 판(360) 안에서 360', { stages: stagesOf(1), replayClears: 1, bought: items(2, 2) }],
    ['산 만큼 모두 사용', { bought: items(2), used: items(2) }],
  ])('코인 안에서 산다: %s', async (_, patch) => {
    const db = guest('me');
    await given('saves/me', save());
    await assertSucceeds(runTransaction(db, async (tx) => {
      const mine = doc(db, 'saves/me');
      await tx.get(mine);
      tx.set(mine, save(patch));
    }));
  });

  it.each(['가나', '가'.repeat(10), '가 나', ' a', '😀😀', '1!'])('쓸 수 있는 닉네임: %s', async (nickname) => {
    await assertSucceeds(setDoc(doc(guest('me'), 'saves/me'), save({ nickname })));
  });

  it('스테이지 10개가 모두 있는 세이브를 쓴다', () => assertSucceeds(setDoc(doc(guest('me'), 'saves/me'), fullSave())));
});

describe('허용: 랭킹과 신고', () => {
  it('Google 연결 계정이 세이브와 랭킹을 한 번에 쓴다', () => assertSucceeds(
    writeBoth(google('me'), save({ stages: { 1: { best: 1970, stars: 2 } }, replayClears: 1 }), ranking({ totalScore: 1970, clearedStages: 1 })),
  ));

  it('계산 횟수 제한: 스테이지 10개가 모두 있는 세이브와 랭킹을 한 번에 만들고 고친다', async () => {
    await assertSucceeds(writeBoth(google('me'), fullSave(), fullRanking()));
    await assertSucceeds(writeBoth(google('me'), fullSave(), fullRanking({ comment: '다 깼어요' })));
  });

  it('이미 저장한 세이브로 랭킹만 고친다', async () => {
    await given('saves/me', fullSave());
    await given('rankings/me', fullRanking());
    await assertSucceeds(updateDoc(doc(google('me'), 'rankings/me'), { comment: '소감만 바꿔요', updatedAt: serverTimestamp() }));
  });

  it('게스트가 랭킹 목록을 본다. 숨긴 글은 빠지고 총점 순서다', async () => {
    await given('rankings/a', ranking({ totalScore: 100 }));
    await given('rankings/b', ranking({ totalScore: 300 }));
    await given('rankings/c', ranking({ totalScore: 900, hidden: true }));
    expect((await assertSucceeds(topRankings(guest('me')))).docs.map((d) => d.id)).toEqual(['b', 'a']);
    await assertSucceeds(getDoc(doc(guest('me'), 'rankings/a')));
  });

  it('아직 없는 내 랭킹 문서를 읽는다', async () => {
    expect((await assertSucceeds(getDoc(doc(guest('me'), 'rankings/me')))).exists()).toBe(false);
  });

  it('숨긴 내 랭킹을 읽고, 숨긴 채로 점수를 고친다', async () => {
    await given('saves/me', fullSave());
    await given('rankings/me', fullRanking({ totalScore: 0, hidden: true }));
    const mine = doc(google('me'), 'rankings/me');
    await assertSucceeds(getDoc(mine));
    await assertSucceeds(updateDoc(mine, { totalScore: 150_000, updatedAt: serverTimestamp() }));
  });

  it('내 랭킹을 지운다', async () => {
    await given('rankings/me', ranking());
    await assertSucceeds(deleteDoc(doc(google('me'), 'rankings/me')));
  });

  it('기록 삭제: 세이브와 랭킹을 한 번에 지운다. 랭킹이 없어도 된다', async () => {
    const db = google('me');
    const removeBoth = () => writeBatch(db).delete(doc(db, 'saves/me')).delete(doc(db, 'rankings/me')).commit();
    await given('saves/me', save());
    await assertSucceeds(removeBoth());
    await given('saves/me', save());
    await given('rankings/me', ranking());
    await assertSucceeds(removeBoth());
  });

  it.each(['abuse', 'privacy', 'spam', 'other'])('신고한다: %s', async (reason) => {
    await given('rankings/other', ranking());
    await assertSucceeds(setDoc(doc(guest('me'), 'reports/me_other'), report({ reason })));
  });
});

describe('거부: 남의 것과 로그인하지 않은 접근', () => {
  beforeEach(async () => {
    await given('saves/other', save());
    await given('rankings/other', ranking());
  });

  it.each<[string, (db: Firestore) => Promise<unknown>]>([
    ['세이브 읽기', (db) => getDoc(doc(db, 'saves/other'))],
    ['세이브 쓰기', (db) => setDoc(doc(db, 'saves/new'), save())],
    ['랭킹 문서 읽기', (db) => getDoc(doc(db, 'rankings/other'))],
    ['랭킹 목록 보기', topRankings],
    ['랭킹 쓰기', (db) => setDoc(doc(db, 'rankings/new'), ranking())],
    ['신고', (db) => setDoc(doc(db, 'reports/me_other'), report())],
  ])('로그인하지 않음: %s', (_, act) => assertFails(act(nobody())));

  it.each<[string, (db: Firestore) => Promise<unknown>]>([
    ['세이브 읽기', (db) => getDoc(doc(db, 'saves/other'))],
    ['세이브 목록 읽기', (db) => getDocs(collection(db, 'saves'))],
    ['세이브 고치기', (db) => setDoc(doc(db, 'saves/other'), save({ nickname: '바꿔요' }))],
    ['세이브 만들기', (db) => setDoc(doc(db, 'saves/new'), save())],
    ['세이브 지우기', (db) => deleteDoc(doc(db, 'saves/other'))],
    ['랭킹 고치기', (db) => setDoc(doc(db, 'rankings/other'), ranking({ comment: '바꿔요' }))],
    ['랭킹 지우기', (db) => deleteDoc(doc(db, 'rankings/other'))],
  ])('남의 것: %s', (_, act) => assertFails(act(google('me'))));
});

describe('거부: 잘못된 세이브', () => {
  it.each<[string, object]>([
    ['코인보다 비싼 구매: 200으로 250', save({ bought: items(1, 0, 1) })],
    ['1코인 단위까지: 360으로 380', save({ stages: stagesOf(1), replayClears: 1, bought: items(3, 1) })],
    ['산 것보다 많은 망치 사용', save({ bought: items(1), used: items(2) })],
    ['산 것보다 많은 섞기 사용', save({ used: items(0, 1) })],
    ['산 것보다 많은 이동 사용', save({ used: items(0, 0, 1) })],
    ['음수 구매로 코인 늘리기', save({ bought: items(-1), used: items(-1) })],
    ['소수 개수', save({ bought: items(0.5) })],
    ['산 개수 없이 음수만', save({ bought: items(0, -1) })],
    ['음수 사용', save({ used: items(-1) })],
    ['글자로 된 개수', save({ bought: { ...items(), hammer: '1' } })],
    ['빠진 아이템', save({ bought: { hammer: 0, shuffle: 0 } })],
    ['아이템 대신 다른 필드', save({ used: { hammer: 0, shuffle: 0, bomb: 0 } })],
    ['정해지지 않은 아이템', save({ bought: { ...items(), bomb: 1 } })],
    ['15,001점', save({ stages: { 1: { best: 15_001, stars: 3 } } })],
    ['10번 스테이지만 15,001점', fullSave({ stages: { ...stagesOf(10), 10: { best: 15_001, stars: 3 } } })],
    ['음수 점수', save({ stages: { 1: { best: -1, stars: 0 } } })],
    ['소수 점수', save({ stages: { 1: { best: 0.5, stars: 0 } } })],
    ['글자로 된 점수', save({ stages: { 1: { best: '100', stars: 0 } } })],
    ['별 4개', save({ stages: { 1: { best: 100, stars: 4 } } })],
    ['음수 별', save({ stages: { 1: { best: 100, stars: -1 } } })],
    ['글자로 된 별', save({ stages: { 1: { best: 100, stars: '1' } } })],
    ['비어 있는 별', save({ stages: { 1: { best: 100, stars: null } } })],
    ['소수 별', save({ stages: { 1: { best: 100, stars: 1.5 } } })],
    ['점수가 빠진 스테이지', save({ stages: { 1: { stars: 1 } } })],
    ['별 대신 다른 필드', save({ stages: { 1: { best: 100, time: 1 } } })],
    ['맵이 아닌 스테이지', save({ stages: { 1: [100, 1] } })],
    ['맵이 아닌 스테이지 묶음', save({ stages: [] })],
    ['별이 빠진 스테이지', save({ stages: { 1: { best: 100 } } })],
    ['11번 스테이지', save({ stages: stagesOf(11, 100, 1) })],
    ['0번 스테이지', save({ stages: { 0: { best: 100, stars: 1 } } })],
    ['스테이지 안의 정해지지 않은 필드', save({ stages: { 1: { best: 100, stars: 1, time: 3 } } })],
    ['정해지지 않은 필드', save({ coins: 9999 })],
    ['빠진 필드', { version: 1, stages: {}, replayClears: 0, bought: items(), used: items(), updatedAt: serverTimestamp() }],
    ['11자 닉네임', save({ nickname: '가'.repeat(11) })],
    ['1자 닉네임', save({ nickname: '가' })],
    ...['  ', '\n\t', '\u3000\u3000', '\u00a0\u00a0', '\u200b\u200b', '\u3164\u3164'].map((nickname): [string, object] => [`보이지 않는 닉네임 ${JSON.stringify(nickname)}`, save({ nickname })]),
    ['숫자 닉네임', save({ nickname: 12345 })],
    ['10,001번 깬 횟수', save({ replayClears: 10_001 })],
    ['다른 버전', save({ version: 2 })],
    ['기기가 정한 시각', save({ updatedAt: new Date(0) })],
  ])('%s', async (_, data) => {
    const mine = doc(google('me'), 'saves/me');
    await assertFails(setDoc(mine, data));
    await given('saves/me', save());
    await assertFails(setDoc(mine, data));
  });
});

describe('거부: 잘못된 랭킹', () => {
  it('게스트의 랭킹 등록', async () => {
    await assertFails(writeBoth(guest('me'), fullSave(), fullRanking()));
    await given('saves/me', fullSave());
    await assertFails(setDoc(doc(guest('me'), 'rankings/me'), fullRanking()));
  });

  it.each<[string, object]>([
    ['세이브 합계보다 1점 많은 총점', { totalScore: 150_001 }],
    ['세이브 합계보다 1점 적은 총점', { totalScore: 149_999 }],
    ['21자 소감', { comment: '가'.repeat(21) }],
    ['글이 아닌 소감', { comment: 1 }],
    ['11자 닉네임', { nickname: '가'.repeat(11) }],
    ['공백 닉네임', { nickname: '   ' }],
    ['11개 깬 스테이지', { clearedStages: 11 }],
    ['처음부터 숨긴 글', { hidden: true }],
    ['isSample을 true로 쓰기', { isSample: true }],
    ['정해지지 않은 필드', { photo: 'x' }],
    ['기기가 정한 시각', { updatedAt: new Date(0) }],
  ])('%s', async (_, patch) => {
    await assertFails(writeBoth(google('me'), fullSave(), fullRanking(patch)));
    await given('saves/me', fullSave());
    await given('rankings/me', fullRanking());
    await assertFails(setDoc(doc(google('me'), 'rankings/me'), fullRanking(patch)));
  });

  it('세이브 없이 랭킹만 쓰기', () => assertFails(setDoc(doc(google('me'), 'rankings/me'), ranking())));

  it('랭킹이 거부되면 함께 쓴 세이브도 남지 않는다', async () => {
    await assertFails(writeBoth(google('me'), fullSave(), fullRanking({ totalScore: 1 })));
    expect((await getDoc(doc(google('me'), 'saves/me'))).exists()).toBe(false);
  });

  it('남이 숨긴 글 읽기', async () => {
    await given('rankings/other', ranking({ hidden: true }));
    await assertFails(getDoc(doc(google('me'), 'rankings/other')));
    await assertFails(getDocs(collection(google('me'), 'rankings')));
    await assertFails(getDocs(query(collection(google('me'), 'rankings'), where('hidden', '==', true))));
  });

  it.each([[true, false], [false, true]])('사용자가 hidden을 %s에서 %s로 바꾸기', async (from, to) => {
    await given('saves/me', fullSave());
    await given('rankings/me', fullRanking({ hidden: from }));
    await assertFails(updateDoc(doc(google('me'), 'rankings/me'), { hidden: to, updatedAt: serverTimestamp() }));
  });

  it('숨긴 랭킹을 지우고 다시 만들어 숨김 풀기', async () => {
    await given('saves/me', fullSave());
    await given('rankings/me', fullRanking({ hidden: true }));
    await assertFails(deleteDoc(doc(google('me'), 'rankings/me')));
  });
});

describe('거부: 신고와 그 밖의 컬렉션', () => {
  // 대상이 없어서 거부된 것과 헷갈리지 않게 둘 다 랭킹에 넣어 둔다.
  beforeEach(async () => {
    await given('rankings/me', ranking());
    await given('rankings/other', ranking());
    await given('rankings/hidden', { ...ranking(), hidden: true });
    await given('rankings/sample', { ...ranking(), isSample: true });
  });
  it.each<[string, string, object]>([
    ['남의 이름으로 신고', 'other_me', { from: 'other', target: 'me' }],
    ['내 문서 이름에 남의 이름', 'me_other', { from: 'other' }],
    ['나를 신고', 'me_me', { target: 'me' }],
    ['랭킹에 없는 사람', 'me_ghost', { target: 'ghost' }],
    ['관리자가 숨긴 사람', 'me_hidden', { target: 'hidden' }],
    ['예시 기록', 'me_sample', { target: 'sample' }],
    ['빈 대상', 'me_', { target: '' }],
    ['다른 컬렉션을 가리키는 대상', 'me_other', { target: 'other/x/y' }],
    ['규칙에 맞지 않는 문서 이름', 'free', {}],
    ['정해지지 않은 이유', 'me_other', { reason: 'boring' }],
    ['정해지지 않은 필드', 'me_other', { memo: '글' }],
    ['기기가 정한 시각', 'me_other', { createdAt: new Date(0) }],
  ])('%s', (_, id, patch) => assertFails(setDoc(doc(google('me'), 'reports', id), report(patch))));

  it('신고 읽기, 고치기, 지우기, 같은 신고 두 번', async () => {
    await given('reports/me_other', report());
    const mine = doc(google('me'), 'reports/me_other');
    await assertFails(getDoc(mine));
    await assertFails(updateDoc(mine, { reason: 'spam' }));
    await assertFails(deleteDoc(mine));
    await assertFails(setDoc(mine, report()));
  });

  it.each(['users/me', 'stages/1', 'saves/me/private/a'])('규칙에 없는 곳: %s', async (path) => {
    await assertFails(getDoc(doc(google('me'), path)));
    await assertFails(setDoc(doc(google('me'), path), { a: 1 }));
  });
});
