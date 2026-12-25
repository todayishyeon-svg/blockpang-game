// @vitest-environment jsdom
/**
 * 계정 연결과 합치기를 진짜 Auth, Firestore 에뮬레이터와 보안 규칙으로 확인한다.
 * 로그인 창만 같은 Google 계정의 인증 정보로 대신한다. 새로고침은 앱을 지우고 모듈을 새로 읽어 흉내 낸다.
 */
import type { User } from 'firebase/auth';
import { deleteApp, getApps } from 'firebase/app';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGame } from '../../src/game/rules';
import { STAGES } from '../../src/data/stages';
import type { Session } from '../../src/services/local';
import type { Save } from '../../src/services/saveData';
import { coinsOf } from '../../src/services/saveData';
import { fakeStorage, items, saveOf } from '../save.helpers';

// 에뮬레이터를 막 켰을 때의 첫 요청은 느리다.
vi.setConfig({ testTimeout: 20_000 });

const PORTS = { auth: 9199, firestore: 8180 };
const EMAIL = 'someone@example.com';
/** google은 창에서 고를 계정. popup에 오류를 넣으면 창이 그 오류로 끝난다. cut에 넣은 일이 끝나면 앱이 멈춘다. */
const world = vi.hoisted(() => ({ google: 'g', popups: [] as string[], popup: null as string | null, credential: false, cut: null as string | null, stopped: () => {} }));
const done = vi.hoisted(() => async (work: string) => {
  if (world.cut !== work) return;
  world.stopped();
  await new Promise(() => {});
});

vi.mock('../../src/app/env', () => ({
  env: { missing: [], emulator: { host: '127.0.0.1', auth: 9199, firestore: 8180 }, firebase: { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-block-pang', messagingSenderId: 'demo', appId: 'demo' } },
}));
vi.mock('firebase/auth', async (original) => {
  const real = await original<typeof import('firebase/auth')>();
  const chosen = (kind: string) => {
    world.popups.push(kind);
    if (world.popup) throw Object.assign(new Error('비밀 내용'), { code: world.popup });
    return real.GoogleAuthProvider.credential(JSON.stringify({ sub: world.google, email: `${world.google}-someone@example.com`, email_verified: true, name: '홍길동', picture: 'https://example.com/me.png' }));
  };
  class GoogleAuthProvider extends real.GoogleAuthProvider {
    static override credentialFromError(error: Parameters<typeof real.GoogleAuthProvider.credentialFromError>[0]) {
      return world.credential ? chosen('credential') : real.GoogleAuthProvider.credentialFromError(error);
    }
  }
  return {
    // Node용 SDK에는 로그인 창을 여는 기능이 없다.
    ...real, GoogleAuthProvider, browserPopupRedirectResolver: undefined,
    signInWithPopup: async (auth: import('firebase/auth').Auth) => real.signInWithCredential(auth, chosen(`signIn ${auth.app.name.replace(/^merge-.*/, 'merge')}`)),
    linkWithPopup: async (user: User) => real.linkWithCredential(user, chosen('link')),
    reauthenticateWithPopup: async (user: User) => real.reauthenticateWithCredential(user, chosen('again')),
    deleteUser: async (user: User) => { if (world.cut === 'no account') throw Object.assign(new Error('비밀 내용'), { code: 'auth/network-request-failed' }); await real.deleteUser(user); await done('account'); },
    updateCurrentUser: async (auth: import('firebase/auth').Auth, user: User) => { await done('before switch'); await real.updateCurrentUser(auth, user); await done('switch'); },
  };
});
vi.mock('firebase/firestore/lite', async (original) => {
  const real = await original<typeof import('firebase/firestore/lite')>();
  return {
    ...real,
    runTransaction: async (db: import('firebase/firestore/lite').Firestore, work: Parameters<typeof real.runTransaction>[1]) => {
      let deleted = false;
      const result = await real.runTransaction(db, (transaction) => {
        const remove = transaction.delete.bind(transaction);
        transaction.delete = (ref) => { deleted = true; return remove(ref); };
        return work(transaction);
      });
      if (db.app.name.startsWith('merge-')) await done('merge');
      if (deleted) await done('guest save');
      return result;
    },
  };
});

const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const AUTH = `http://127.0.0.1:${PORTS.auth}`;
const DOCS = `http://127.0.0.1:${PORTS.firestore}/v1/projects/demo-block-pang/databases/(default)/documents`;
const accounts = async () => ((await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/demo-block-pang/accounts:query`, { method: 'POST', headers: OWNER, body: '{}' })).json()).userInfo ?? []).map((user: { localId: string }) => user.localId) as string[];
type Value = { integerValue?: string; stringValue?: string; timestampValue?: string; mapValue?: { fields?: Record<string, Value> } };
const plain = (value: Value): unknown => (value.integerValue !== undefined ? Number(value.integerValue) : value.mapValue ? Object.fromEntries(Object.entries(value.mapValue.fields ?? {}).map(([key, each]) => [key, plain(each)])) : value.stringValue ?? value.timestampValue);
async function read<T>(path: string) {
  const response = await fetch(`${DOCS}/${path}`, { headers: OWNER });
  return response.status === 404 ? null : plain({ mapValue: await response.json() }) as T;
}
const stored = (uid: string) => read<Save & { updatedAt: string }>(`saves/${uid}`);
const ranked = (uid: string) => read<{ nickname: string; totalScore: number; clearedStages: number; comment: string }>(`rankings/${uid}`);

type App = Awaited<ReturnType<typeof launch>>;
let storage = fakeStorage();
let app: App;
/** 앱을 연다. saved는 브라우저가 기억하던 로그인이다. 지워진 계정이면 실제 SDK처럼 로그아웃된 채로 열린다. */
async function launch(saved: User | null = null) {
  vi.stubGlobal('localStorage', storage);
  vi.resetModules();
  const [firebase, auth, link, save, local, real] = await Promise.all([import('../../src/services/firebase'), import('../../src/services/auth'), import('../../src/services/link'), import('../../src/services/save'), import('../../src/services/local'), vi.importActual<typeof import('firebase/auth')>('firebase/auth')]);
  if (saved) await saved.reload().then(() => real.updateCurrentUser(firebase.auth, saved), () => {});
  // PlayerGate처럼 로그인한 계정이 바뀔 때 세이브를 불러온다.
  let owner: string | undefined;
  let loaded: ReturnType<typeof save.loadSave> | undefined;
  const follow = () => {
    const uid = auth.getAuthState().user?.uid;
    if (uid === owner) return;
    owner = uid;
    loaded?.stop();
    loaded = uid === undefined ? undefined : save.loadSave(uid);
  };
  const offs = [link.watchLink(), auth.subscribeAuth(follow), auth.watchAuth()];
  await vi.waitFor(() => expect(auth.getAuthState().status).not.toBe('checking'));
  await loaded?.synced;
  return {
    ...auth, ...link, ...save, ...local, primary: firebase.auth, uid: () => auth.getAuthState().user?.uid ?? null, synced: () => loaded?.synced,
    close() { offs.forEach((off) => off()); loaded?.stop(); },
  };
}
async function reload() {
  const saved = app.primary.currentUser;
  app.close();
  await Promise.all(getApps().map((each) => deleteApp(each)));
  app = await launch(saved);
}
/** 이 기기에 기록을 넣고 서버에도 보낸다. */
async function give(uid: string, save: Partial<Save>) {
  app.localSave(uid).write({ save: saveOf(save), pending: true, runId: `last-${uid}`, tempName: false });
  await app.refreshSave();
}
const playing = (stage: number, seed: number): Session => ({ runId: `run-${seed}`, seed, rev: 1, status: 'playing', game: createGame(STAGES[stage - 1], seed), used: { hammer: 0, shuffle: 0 }, reward: null });

const THEIRS = { nickname: '구글이', stages: { 1: { best: 1000, stars: 1 as const }, 2: { best: 3000, stars: 3 as const } }, replayClears: 6, bought: items(1), used: items(1) };
const MINE = { nickname: '게스트', stages: { 1: { best: 2500, stars: 3 as const } }, replayClears: 2, bought: items(0, 1), used: items() };
const MERGED = { nickname: '구글이', stages: { 1: { best: 2500, stars: 3 }, 2: { best: 3000, stars: 3 } }, replayClears: 6, bought: items(1, 1), used: items(1) };
const COINS = 200 + 50 * 6 + 60 - 180;
/** 다른 기기에서 쓰던 Google 계정을 만들고, 이 기기에서는 게스트로 놀던 상태로 만든다. */
async function prepare(theirs: Partial<Save> | null = THEIRS, mine: Partial<Save> = MINE) {
  let google = '';
  if (theirs) {
    await app.startWithGoogle();
    await vi.waitFor(() => expect(app.uid()).not.toBeNull());
    google = app.uid()!;
    await app.synced();
    await give(google, theirs);
    await app.leave();
    await vi.waitFor(() => expect(app.uid()).toBeNull());
    storage.data.clear();
  }
  await app.startAsGuest();
  await vi.waitFor(() => expect(app.uid()).not.toBeNull());
  const guest = app.uid()!;
  await app.synced();
  await give(guest, mine);
  world.popups = [];
  return { guest, google };
}
/** 합치기까지 가는 버튼을 차례로 누른다. */
async function toCompare() {
  if (app.getLinkState().phase === 'offer') await app.startLink();
  if (app.getLinkState().phase === 'confirm') await app.confirmExisting();
  expect(app.getLinkState()).toMatchObject({ phase: 'compare', busy: false, notice: null });
}
async function expectMerged(guest: string, google: string) {
  await vi.waitFor(() => expect(app.getSaveState()).toMatchObject({ pending: false, syncing: false, save: MERGED }));
  expect(app.uid()).toBe(google);
  expect(app.getAuthState().user!.guest).toBe(false);
  expect(await stored(google)).toMatchObject(MERGED);
  expect(await ranked(google)).toMatchObject({ nickname: '구글이', totalScore: 5500, clearedStages: 2 });
  expect(await ranked(guest)).toBeNull();
  expect(coinsOf((await stored(google))!)).toBe(COINS);
  expect(await stored(guest)).toBeNull();
  expect(await accounts()).toEqual([google]);
  expect(app.localPendingMerge.read()).toBeNull();
  expect([...storage.data.keys()].filter((key) => key.includes(guest))).toEqual([]);
}

beforeEach(async () => {
  await Promise.all([fetch(`${AUTH}/emulator/v1/projects/demo-block-pang/accounts`, { method: 'DELETE', headers: OWNER }), fetch(`http://127.0.0.1:${PORTS.firestore}/emulator/v1/projects/demo-block-pang/databases/(default)/documents`, { method: 'DELETE' })]);
  Object.assign(world, { google: 'g', popups: [], popup: null, credential: false, cut: null, stopped: () => {} });
  storage = fakeStorage();
  app = await launch();
});
afterEach(async () => {
  // 어떤 경로로든 이메일, 이름, 사진은 저장하지 않는다.
  const kept = JSON.stringify([...storage.data]) + JSON.stringify(await (await fetch(`${DOCS}/saves`, { headers: OWNER })).json());
  expect(kept).not.toMatch(new RegExp(`${EMAIL}|홍길동|me\\.png`));
  app.close();
  await Promise.all(getApps().map((each) => deleteApp(each)));
  vi.unstubAllGlobals();
});

describe('연결', () => {
  it('새 Google 계정에 연결하면 uid가 그대로고, 토큰을 갱신하고, 세이브를 저장한다', async () => {
    const { guest } = await prepare(null);
    const before = (await stored(guest))!.updatedAt;
    await app.saveComment('게스트 때 적은 말');
    expect(await ranked(guest)).toBeNull();
    await app.startLink();
    expect(app.getLinkState().phase).toBe('linked');
    expect(await ranked(guest)).toMatchObject({ nickname: '게스트', totalScore: 2500, clearedStages: 1, comment: '게스트 때 적은 말' });
    expect(app.getAuthState().user).toEqual({ uid: guest, guest: false });
    expect(app.primary.currentUser!.uid).toBe(guest);
    const { claims } = await app.primary.currentUser!.getIdTokenResult();
    expect((claims.firebase as { identities: object }).identities).toHaveProperty(['google.com']);
    expect(await stored(guest)).toMatchObject(MINE);
    expect((await stored(guest))!.updatedAt).not.toBe(before);
    expect(app.localPendingMerge.read()).toBeNull();
    expect(world.popups).toEqual(['link']);
    await reload();
    expect(app.uid()).toBe(guest);
    expect(app.getSaveState().save).toMatchObject(MINE);
  });

  it.each(['auth/popup-blocked', 'auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/network-request-failed'])('%s이면 게스트로 남고 pendingMerge도 남기지 않는다', async (code) => {
    const { guest } = await prepare(null);
    world.popup = code;
    await app.startLink();
    expect(app.getLinkState()).toMatchObject({ phase: 'offer', busy: false, blocked: code === 'auth/popup-blocked', notice: code === 'auth/network-request-failed' ? expect.stringContaining('연결하지 못했어요') : null });
    expect([app.uid(), app.localPendingMerge.read()]).toEqual([guest, null]);
    world.popup = null;
    await app.startLink();
    expect(app.getLinkState().phase).toBe('linked');
  });
});

describe('이미 쓰는 계정', () => {
  it('인증 정보가 있으면 창을 다시 열지 않고 비교한 뒤 합친다. 하던 판은 게스트의 것을 옮긴다', async () => {
    world.credential = true;
    const { guest, google } = await prepare();
    app.localSession(guest).write(playing(2, 7));
    app.localSession(google).write(playing(1, 9));
    await app.startLink();
    expect(app.getLinkState()).toMatchObject({ phase: 'compare', mine: MINE, theirs: THEIRS });
    expect(app.uid()).toBe(guest);
    expect(world.popups).toEqual(['link', 'credential']);
    await app.mergeNow();
    expect(app.getLinkState().phase).toBe('merged');
    await expectMerged(guest, google);
    expect(app.localSession(google).read()).toMatchObject({ runId: 'run-7', game: { stage: { id: 2 } } });
    expect(getApps()).toHaveLength(1);
  });

  it('인증 정보가 null이면 버튼을 눌러 한 번 더 로그인한다. 게스트의 판이 없으면 기존 판을 남긴다', async () => {
    const { guest, google } = await prepare();
    app.localSession(google).write(playing(1, 9));
    await app.startLink();
    expect(app.getLinkState()).toMatchObject({ phase: 'confirm', busy: false });
    expect(world.popups).toEqual(['link']);
    world.popup = 'auth/popup-blocked';
    await app.confirmExisting();
    expect(app.getLinkState()).toMatchObject({ phase: 'confirm', blocked: true });
    world.popup = 'auth/popup-closed-by-user';
    await app.confirmExisting();
    expect(app.getLinkState()).toMatchObject({ phase: 'confirm', busy: false, blocked: false, notice: null });
    world.popup = null;
    await toCompare();
    expect(world.popups.at(-1)).toBe('signIn merge');
    expect(app.uid()).toBe(guest);
    await app.mergeNow();
    await expectMerged(guest, google);
    expect(app.localSession(google).read()).toMatchObject({ runId: 'run-9' });
  });

  it('비교한 뒤 취소하면 두 기록이 모두 그대로다', async () => {
    const { guest, google } = await prepare();
    await toCompare();
    await app.cancelMerge();
    expect([app.uid(), app.localPendingMerge.read(), app.getLinkState().phase, getApps().length]).toEqual([guest, null, 'offer', 1]);
    expect(await stored(guest)).toMatchObject(MINE);
    expect(await stored(google)).toMatchObject(THEIRS);
    expect((await accounts()).sort()).toEqual([guest, google].sort());
    await reload();
    expect([app.uid(), app.getSaveState().save]).toMatchObject([guest, MINE]);
  });

  it('합치면 코인이 음수가 되는 기록도 규칙을 통과하고, 다시 합쳐도 같다', async () => {
    const { guest, google } = await prepare({ nickname: '구글이', bought: items(2) }, { nickname: '게스트', bought: items(0, 0, 1), used: items(0, 0, 1) });
    await toCompare();
    await app.mergeNow();
    expect(app.getLinkState().phase).toBe('merged');
    const saved = (await stored(google))!;
    expect(saved).toMatchObject({ bought: items(2), used: items() });
    expect(coinsOf(saved)).toBe(0);
    await vi.waitFor(() => expect(app.getSaveState().pending).toBe(false));
    expect(await stored(google)).toMatchObject({ bought: items(2), used: items() });
    expect(await stored(guest)).toBeNull();
  });

  it('게스트를 지우지 못하면 게스트로 남고, 다시 누르면 끝난다', async () => {
    const { guest, google } = await prepare();
    await toCompare();
    world.cut = 'no account';
    await app.mergeNow();
    world.cut = null;
    expect(app.getLinkState()).toMatchObject({ phase: 'compare', busy: false, notice: expect.stringContaining('다시 시도') });
    expect(app.uid()).toBe(guest);
    await app.mergeNow();
    await expectMerged(guest, google);
  });
});

describe('다른 탭과 다음 계정', () => {
  const signedOut = async () => { await app.primary.signOut(); await vi.waitFor(() => expect(app.uid()).toBeNull()); };
  const newGuest = async () => { await app.startAsGuest(); await vi.waitFor(() => expect(app.uid()).not.toBeNull()); await app.synced(); };

  it('비교하는 중에 다른 탭에서 로그아웃하면 비교 화면과 Google 로그인이 다음 게스트에 남지 않는다', async () => {
    const { google } = await prepare();
    await toCompare();
    // 다른 탭의 로그아웃은 onAuthStateChanged로만 들어온다.
    await signedOut();
    expect(app.getLinkState()).toMatchObject({ phase: 'offer', busy: false, mine: null, theirs: null });
    await vi.waitFor(() => expect(getApps()).toHaveLength(1));
    await newGuest();
    await app.mergeNow();
    expect(await stored(google)).toMatchObject(THEIRS);
  });

  it('합친 뒤 로그아웃하고 새 게스트로 시작하면 완료 화면이 남지 않는다', async () => {
    await prepare();
    await toCompare();
    await app.mergeNow();
    expect(app.getLinkState().phase).toBe('merged');
    await signedOut();
    await newGuest();
    expect(app.getLinkState().phase).toBe('offer');
  });

  it('다른 탭에서 취소했으면 합치지 않는다', async () => {
    const { guest, google } = await prepare();
    await toCompare();
    app.localPendingMerge.remove();
    await app.mergeNow();
    expect(app.getLinkState()).toMatchObject({ phase: 'offer', notice: '다른 창에서 합치기를 취소했어요' });
    expect(app.uid()).toBe(guest);
    expect(await stored(google)).toMatchObject(THEIRS);
  });

  it('비교하다가 나가서 더 놀고 돌아오면 이 기기의 기록이 새 값이다', async () => {
    await prepare();
    await toCompare();
    await app.finishRun({ runId: 'later', stage: 2, cleared: true, score: 4500, stars: 3 });
    app.resumeLink();
    expect(app.getLinkState()).toMatchObject({ phase: 'compare', mine: { stages: { 1: { best: 2500 }, 2: { best: 4500 } } } });
  });
});

describe('중간에 끊겼을 때', () => {
  /** 그 일이 끝난 직후에 앱을 닫고 다시 연다. */
  async function cutAfter(work: string) {
    const users = await prepare();
    app.localSession(users.guest).write(playing(2, 7));
    await toCompare();
    world.cut = work;
    const stopped = new Promise<void>((resolve) => { world.stopped = resolve; });
    void app.mergeNow();
    await stopped;
    world.cut = null;
    await reload();
    return users;
  }
  const pendingOf = () => app.localPendingMerge.read()?.uid ?? null;

  it('비교하는 중: 게스트로 열리고, 2번부터 다시 한다', async () => {
    const { guest, google } = await prepare();
    await toCompare();
    await reload();
    expect([app.uid(), pendingOf()]).toEqual([guest, guest]);
    expect(world.popups).toHaveLength(2);
    app.resumeLink();
    expect(app.getLinkState().phase).toBe('confirm');
    await toCompare();
    await app.mergeNow();
    await expectMerged(guest, google);
  });

  it.each([['6번 저장 직후', 'merge'], ['7번 게스트 세이브만 지운 직후', 'guest save']])('%s: 게스트로 열리고, 다시 합쳐도 한 번 합친 것과 같다', async (_, work) => {
    const { guest, google } = await cutAfter(work);
    expect([app.uid(), pendingOf()]).toEqual([guest, guest]);
    expect(app.getSaveState().save).toMatchObject(MINE);
    app.resumeLink();
    await toCompare();
    await app.mergeNow();
    await expectMerged(guest, google);
    expect(app.localSession(google).read()).toMatchObject({ runId: 'run-7' });
  });

  it('6번 저장 직후에 열어 취소하면 게스트 기록은 그대로다', async () => {
    const { guest, google } = await cutAfter('merge');
    app.resumeLink();
    await app.cancelMerge();
    expect([app.uid(), pendingOf()]).toEqual([guest, null]);
    expect(await stored(guest)).toMatchObject(MINE);
    expect(await stored(google)).toMatchObject(MERGED);
  });

  it('7번 게스트 계정까지 지운 직후: 로그인이 풀려 있고, Google로 로그인하면 이어서 합쳐진다', async () => {
    const { guest, google } = await cutAfter('account');
    expect([app.uid(), pendingOf()]).toEqual([null, guest]);
    await app.signInWithGoogle();
    expect(app.getLinkState().phase).toBe('merged');
    await expectMerged(guest, google);
    expect(app.localSession(google).read()).toMatchObject({ runId: 'run-7' });
  });

  it('7번 뒤에 다른 Google 계정으로 로그인하면 합치지 않고, 원래 계정으로 로그인하면 합친다', async () => {
    const { guest, google } = await cutAfter('account');
    world.google = 'other';
    await app.signInWithGoogle();
    await vi.waitFor(() => expect(app.uid()).not.toBeNull());
    const other = app.uid()!;
    await app.synced();
    expect(other).not.toBe(google);
    expect(app.getLinkState().phase).toBe('offer');
    expect((await stored(other))!.stages).toEqual({});
    expect(app.localPendingMerge.read()).toMatchObject({ uid: guest, to: google });
    await app.leave();
    await vi.waitFor(() => expect(app.uid()).toBeNull());
    world.google = 'g';
    await app.signInWithGoogle();
    await vi.waitFor(() => expect(app.getSaveState()).toMatchObject({ pending: false, syncing: false, save: MERGED }));
    expect([app.uid(), app.getLinkState().phase, pendingOf()]).toEqual([google, 'merged', null]);
    expect(await stored(google)).toMatchObject(MERGED);
  });

  it.each([['6번 뒤의 게스트', 'merge'], ['7번 뒤의 새 게스트', 'account']])('%s가 다른 Google 계정을 고르면 막고, 원래 계정으로는 끝낸다', async (_, work) => {
    const { google } = await cutAfter(work);
    if (!app.uid()) { await app.startAsGuest(); await vi.waitFor(() => expect(app.uid()).not.toBeNull()); await app.synced(); }
    const guest = app.uid()!;
    app.resumeLink();
    world.google = 'other';
    await app.confirmExisting();
    expect(app.getLinkState()).toMatchObject({ phase: 'confirm', busy: false, notice: '처음 합치려던 Google 계정으로 로그인해 주세요' });
    world.google = 'g';
    await app.confirmExisting();
    expect(app.getLinkState().phase).toBe('compare');
    await app.mergeNow();
    await vi.waitFor(() => expect(app.getSaveState()).toMatchObject({ pending: false, syncing: false, save: MERGED }));
    expect([app.uid(), await stored(guest)]).toEqual([google, null]);
  });

  it('7번 뒤에 새 게스트로 시작해도 기록을 이어받고, 나중에 합칠 수 있다', async () => {
    const { google } = await cutAfter('account');
    await app.startAsGuest();
    await vi.waitFor(() => expect(app.uid()).not.toBeNull());
    const guest = app.uid()!;
    await app.synced();
    expect([pendingOf(), app.getSaveState().save]).toMatchObject([guest, MINE]);
    app.resumeLink();
    await toCompare();
    await app.mergeNow();
    await expectMerged(guest, google);
    expect(app.localSession(google).read()).toMatchObject({ runId: 'run-7' });
  });

  it('8번에서 계정을 바꾼 직후, 로컬 값을 옮기기 전: 열자마자 저절로 끝난다', async () => {
    const { guest, google } = await prepare();
    app.localSession(guest).write(playing(2, 7));
    await toCompare();
    world.cut = 'before switch';
    const stopped = new Promise<void>((resolve) => { world.stopped = resolve; });
    void app.mergeNow();
    await stopped;
    world.cut = null;
    // 계정은 바뀌었지만 알림을 받기 전에 닫혔다.
    const [, second] = getApps();
    const { getAuth } = await vi.importActual<typeof import('firebase/auth')>('firebase/auth');
    const switched = getAuth(second).currentUser;
    app.close();
    app = await (async () => { await deleteApp(getApps()[0]); return launch(switched); })();
    await expectMerged(guest, google);
    expect(app.localSession(google).read()).toMatchObject({ runId: 'run-7' });
  });

  it('8번까지 끝난 직후: 기존 계정으로 열리고 더할 일이 없다', async () => {
    const { guest, google } = await prepare();
    await toCompare();
    await app.mergeNow();
    await reload();
    await expectMerged(guest, google);
    expect(app.getLinkState().phase).toBe('offer');
  });

  it('끊긴 뒤 게스트로 더 깬 기록도 합칠 때 함께 간다', async () => {
    const { guest, google } = await cutAfter('merge');
    await app.finishRun({ runId: 'later', stage: 2, cleared: true, score: 9000, stars: 3 });
    app.resumeLink();
    await toCompare();
    await app.mergeNow();
    await vi.waitFor(() => expect(app.getSaveState()).toMatchObject({ pending: false }));
    expect(await stored(google)).toMatchObject({ stages: { 1: { best: 2500 }, 2: { best: 9000 } }, replayClears: 6 });
    expect(await stored(guest)).toBeNull();
  });
});
