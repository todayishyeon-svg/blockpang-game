// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnvError } from '../src/app/EnvError';
import { fitFrame } from '../src/components/Frame';
import type { Save } from '../src/services/saveData';
import type { Session } from '../src/services/local';
import { applyMove, createGame, findHint } from '../src/game/rules';
import { STAGES } from '../src/data/stages';
import { items, saveOf } from './save.helpers';

/** Firebase 흉내. fail에 넣은 일은 오류를 던진다. log에는 지운 순서가 남는다. */
const server = vi.hoisted(() => ({
  user: undefined as { uid: string; isAnonymous: boolean } | null | undefined,
  docs: new Map<string, Record<string, unknown>>(), fail: new Map<string, string>(), log: [] as string[], made: 0,
  hang: false, window: null as Promise<unknown> | null, gate: null as Promise<void> | null, heard: new Set<(user: unknown) => void>(),
  /** 로그인 창에서 고를 계정. 창을 연 순서는 log에 남는다. */
  google: { uid: 'google', isAnonymous: false }, taken: false,
}));
const attempt = vi.hoisted(() => (work: string) => {
  const code = server.fail.get(work);
  if (code) throw Object.assign(new Error('비밀 내용'), { code });
});
const emit = vi.hoisted(() => (user: typeof server.user) => { server.user = user; server.heard.forEach((hear) => hear(user)); });
vi.mock('../src/services/firebase', () => ({
  db: {}, auth: { get currentUser() { return server.user ?? null; } },
  openMergeApp: () => ({ auth: 'merge', db: {}, close: async () => { server.log.push('close'); } }),
}));
vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class { setCustomParameters() {} static credentialFromError() { return null; } },
  signInWithPopup: async (auth: unknown) => { server.log.push('popup'); attempt('popup'); if (server.window) await server.window; if (auth !== 'merge') emit(server.google); return { user: server.google }; },
  linkWithPopup: async (user: { uid: string }) => {
    server.log.push('popup'); attempt('popup');
    if (server.taken) throw Object.assign(new Error('비밀 내용'), { code: 'auth/credential-already-in-use' });
    server.user = { uid: user.uid, isAnonymous: false };
    return { user: { ...server.user, getIdToken: async () => 'token' } };
  },
  reauthenticateWithPopup: async () => { server.log.push('popup'); attempt('popup'); server.fail.delete('account'); },
  updateCurrentUser: async (_: unknown, user: typeof server.user) => emit(user),
  onAuthStateChanged: (_: unknown, hear: (user: unknown) => void) => {
    server.heard.add(hear);
    if (server.user !== undefined) void Promise.resolve().then(() => server.heard.has(hear) && hear(server.user));
    return () => void server.heard.delete(hear);
  },
  signInAnonymously: async () => { server.made++; if (server.hang) await new Promise(() => {}); attempt('start'); emit({ uid: 'me', isAnonymous: true }); },
  signOut: async () => { attempt('signOut'); server.log.push('signOut'); emit(null); },
  deleteUser: async () => { attempt('account'); server.log.push('account'); emit(null); },
}));
vi.mock('firebase/firestore/lite', async () => ({
  ...(await import('./firestore.mock')).fakeQueries(server.docs, async (work) => { if (server.gate) await server.gate; attempt(work); }).api,
  setDoc: async (path: string, data: Record<string, unknown>) => { attempt('report'); if (server.docs.has(path)) throw Object.assign(new Error('비밀 내용'), { code: 'permission-denied' }); server.docs.set(path, data); },
  doc: (_: unknown, ...path: string[]) => path.join('/'),
  serverTimestamp: () => 'NOW',
  getDoc: async (path: string) => { attempt(`get ${path}`); const data = server.docs.get(path); return { exists: () => data !== undefined, data: () => data }; },
  runTransaction: async (_: unknown, work: (tx: object) => Promise<unknown>) => {
    if (server.hang) await new Promise(() => {});
    if (server.gate) await server.gate;
    const writes: (() => void)[] = [];
    const result = await work({
      get: async (path: string) => { attempt(`get ${path}`); const data = server.docs.get(path); return { exists: () => data !== undefined, data: () => data }; },
      set: (path: string, data: Record<string, unknown>) => { attempt(`set ${path}`); writes.push(() => server.docs.set(path, structuredClone(data))); },
      delete: (path: string) => { attempt(`delete ${path}`); writes.push(() => { server.docs.delete(path); server.log.push(path); }); },
    });
    writes.forEach((write) => write());
    return result;
  },
}));

/** Phaser 대신 버튼으로 판을 움직인다. 실제 게임판은 board.test.tsx에서 확인한다. */
vi.mock('../src/game/GameCanvas', async () => {
  const { useEffect, useRef, useState } = await import('react');
  const { applyMove, goalLeft, useHammer: hit, useShuffle: mix } = await import('../src/game/rules');
  type Props = Parameters<typeof import('../src/game/GameCanvas').GameCanvas>[0];
  return {
    GameCanvas({ onReady, onHud, onTurn, onCleared, onFailed }: Props) {
      const [now, setNow] = useState(onReady);
      const show = ({ game }: typeof now) => onHud({ score: game.score, moves: game.moves, left: goalLeft(game) });
      const item = (kind: 'hammer' | 'shuffle') => {
        const { state: game } = kind === 'hammer' ? hit(now.game, 0) : mix(now.game);
        const used = { ...now.used, [kind]: now.used[kind] + 1 };
        setNow({ ...now, game, used });
        onTurn({ game, used });
      };
      const latest = useRef({ show, item });
      useEffect(() => { latest.current = { show, item }; });
      useEffect(() => {
        let off = () => {};
        let gone = false;
        // open()마다 모듈을 새로 읽어서, 지금 화면이 쓰는 통로를 가져온다.
        void import('../src/game/bus').then(({ bus }) => { if (!gone) {
            const offs = [
              bus.on('game:start', (next) => { setNow(next); latest.current.show(next); }),
              bus.on('game:use-item', (kind) => { if (kind === 'shuffle') latest.current.item(kind); }),
            ];
            off = () => offs.forEach((stop) => stop());
          } });
        return () => { gone = true; off(); };
      }, []);
      /** 재생이 끝나기 전에는 onCleared와 onFailed가 오지 않는다. */
      const move = (patch: object, played = true) => {
        const before = { ...now.game, ...patch };
        // 실패하려던 판이 큰 연쇄로 성공하지 않게, 원하는 결과가 나오는 이동을 고른다.
        const want = 'moves' in patch ? 'lost' : 'score' in patch ? 'won' : 'playing';
        const game = Array.from({ length: 55 }, (_, cell) => [cell + 1, cell + 7].map((to) => applyMove(before, cell, to))).flat().find(({ ok, state }) => ok && state.status === want)!.state;
        setNow({ ...now, game });
        onTurn({ game, used: now.used });
        show({ ...now, game });
        if (!played) return;
        const end = { score: game.score, stars: game.stars, used: now.used };
        if (game.status === 'won') onCleared(end);
        if (game.status === 'lost') onFailed(end);
      };
      return (
        <div>
          <button onClick={() => item('hammer')}>칸 고르기</button>
          <button onClick={() => move({})}>한 번 움직이기</button>
          <button onClick={() => move({ score: 990 })}>성공하기</button>
          <button onClick={() => move({ moves: 1, score: 400 })}>실패하기</button>
          <button onClick={() => move({ score: 990 }, false)}>성공 재생 중</button>
          <button onClick={() => move({ moves: 1, score: 400 }, false)}>실패 재생 중</button>
        </div>
      );
    },
  };
});

const user = userEvent.setup();
const GUEST = { uid: 'me', isAnonymous: true };
const GOOGLE = { uid: 'me', isAnonymous: false };
let where = '';
/** 새 창에서 주소를 연다. 실제 앱처럼 StrictMode로 그린다. */
async function open(path: string | { pathname: string; state: unknown }, { settle = true } = {}) {
  vi.resetModules();
  const { routes } = await import('../src/app/router');
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const track = () => { where = router.state.location.pathname + router.state.location.search; };
  router.subscribe(track);
  track();
  const tab = within(render(<StrictMode><RouterProvider router={router} useTransitions={false} /></StrictMode>).container);
  await tab.findByRole('main');
  if (settle) await waitFor(() => expect(tab.queryByRole('progressbar')).toBeNull());
  return Object.assign(router, { tab });
}
const press = (name: string | RegExp, role = 'button') => user.click(screen.getByRole(role, { name }));
const moves = (count: number) => within(screen.getByRole('region', { name: '목표' })).getByText(String(count));
const leave = async () => { await press('일시정지'); await press('저장하고 홈으로'); };
const dialog = () => within(screen.getByRole('dialog'));
const put = (patch: Partial<Save> = {}) => server.docs.set('saves/me', { ...saveOf(patch), updatedAt: 'OLD' });
const cleared = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [String(i + 1), { best: 2000, stars: 2 as const }]));
const SESSION = 'blockpang:v2:me:session';
const putSession = (value: unknown) => localStorage.setItem(SESSION, JSON.stringify(value));
const session = () => JSON.parse(localStorage.getItem(SESSION) ?? 'null') as Session | null;
/** 한 번 움직인 판. score를 주면 그 점수에서 움직인다. */
function sessionOf(stage: number, score = 0): object {
  const before = { ...createGame(STAGES[stage - 1], 7), score };
  const { from, to } = findHint(before)!;
  const { state } = applyMove(before, from, to);
  const won = state.status === 'won';
  return { runId: `s${stage}`, seed: 7, rev: 2, status: won ? 'cleared' : 'playing', game: { version: 1, ...state }, used: { hammer: 0, shuffle: 0 }, reward: won ? { coins: 60, newStars: 1, isBest: true } : null };
}
const saveDoc = () => server.docs.get('saves/me') as unknown as Save;
/** 지금 주소를 새 창에서 다시 연다. 메모리에만 있던 값은 사라진다. */
const reload = (path = where) => { cleanup(); return open(path); };
const READ_FAILED = '기록을 불러오지 못했어요. 다시 시도해 주세요';

beforeEach(() => {
  localStorage.clear();
  Object.assign(server, { user: null, window: null, made: 0, hang: false, gate: null, log: [], taken: false });
  server.docs.clear(); server.fail.clear(); server.heard.clear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); expect(server.heard.size).toBe(0); });

describe('로그인', () => {
  it('확인하는 동안 표지를 보여 주고 시작 화면으로 보내지 않는다', async () => {
    server.user = undefined;
    put();
    await open('/ranking', { settle: false });
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(where).toBe('/ranking');
    act(() => emit(GUEST));
    expect(await screen.findByRole('heading', { name: '랭킹' })).toBeTruthy();
    expect(where).toBe('/ranking');
  });

  it('확인이 8초를 넘으면 안내와 다시 시도 버튼을 보여 준다', async () => {
    server.user = undefined;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    await open('/', { settle: false });
    act(() => void vi.advanceTimersByTime(8000));
    expect(screen.getByRole('alert').textContent).toBe(READ_FAILED);
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeTruthy();
    expect(where).toBe('/');
  });

  it.each([['/ranking', '랭킹'], ['/settings', '설정'], ['/shop', '상점']])('로그인 전에 %s로 오면 시작한 뒤 돌아간다', async (path, title) => {
    await open(path);
    expect(where).toBe(`/start?next=${encodeURIComponent(path)}`);
    expect(server.made).toBe(0);
    await press('게스트로 시작');
    expect(await screen.findByRole('heading', { name: title })).toBeTruthy();
    expect(where).toBe(path);
    expect(server.made).toBe(1);
  });

  it.each(['//evil.example/x', 'https://evil.example', '/.//evil.example', '/start?next=/start', 'javascript:alert(1)', '/%'])('다른 사이트로는 돌려보내지 않는다: %s', async (next) => {
    server.user = GUEST;
    put();
    await open(`/start?next=${encodeURIComponent(next)}`);
    expect(await screen.findByRole('navigation', { name: '홈 메뉴' }).catch(() => screen.getByRole('heading', { name: '없는 화면이에요' }))).toBeTruthy();
    expect(where).toBe(next === '/%' ? '/%' : '/');
  });

  it('로그인한 적이 있으면 시작 화면을 건너뛴다', async () => {
    server.user = GUEST;
    put();
    await open('/start');
    await screen.findByRole('navigation', { name: '홈 메뉴' });
    expect(where).toBe('/');
    expect(server.made).toBe(0);
  });

  it('시작하지 못하면 안내하고 다시 시도한다', async () => {
    await open('/');
    expect(where).toBe('/start');
    server.fail.set('start', 'auth/network-request-failed');
    await press('게스트로 시작');
    expect(screen.getByRole('alert').textContent).toContain('시작하지 못했어요');
    server.fail.clear();
    await press('게스트로 시작');
    expect(await screen.findByRole('navigation', { name: '홈 메뉴' })).toBeTruthy();
  });

  it('Google로 시작한다. 창이 막히면 허용 방법을 알리고, 닫으면 조용히 돌아온다', async () => {
    await open('/start?next=/ranking');
    server.fail.set('popup', 'auth/popup-blocked');
    await press('Google로 계속하기');
    expect(screen.getByRole('alert').textContent).toContain('이 사이트의 팝업을 허용');
    for (const code of ['auth/popup-closed-by-user', 'auth/cancelled-popup-request']) {
      server.fail.set('popup', code);
      await press(/Google로 계속하기|다시 시도/);
      expect(screen.queryByRole('alert')).toBeNull();
    }
    server.fail.set('popup', 'auth/internal-error');
    await press('Google로 계속하기');
    expect(screen.getByRole('alert').textContent).toContain('시작하지 못했어요');
    server.fail.clear();
    await press('Google로 계속하기');
    expect(await screen.findByRole('heading', { name: '랭킹' })).toBeTruthy();
    expect(where).toBe('/ranking');
    expect(server.made).toBe(0);
  });

  it.each([
    'Mozilla/5.0 (Linux; Android 14; SM-S911N; wv) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36 KAKAOTALK/2410900',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0',
  ])('앱 속 브라우저에서는 Google 버튼 대신 여는 방법을 보여 준다: %s', async (agent) => {
    const agents = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent);
    await open('/start');
    expect(screen.queryByRole('button', { name: /Google/ })).toBeNull();
    expect(screen.getByRole('button', { name: '브라우저로 열기' })).toBeTruthy();
    await press('게스트로 시작');
    await screen.findByRole('navigation', { name: '홈 메뉴' });
    await open('/link');
    expect(screen.getAllByRole('button').map((each) => each.textContent)).not.toContain('Google 계정에 연결');
    agents.mockRestore();
  });

  it('답을 기다리는 동안 다시 눌러도 계정은 하나만 만든다', async () => {
    await open('/start');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    server.hang = true;
    const clicker = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await clicker.click(screen.getByRole('button', { name: '게스트로 시작' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '시작하는 중이에요' }).disabled).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(8000));
    await clicker.click(screen.getByRole('button', { name: '게스트로 시작' }));
    expect(server.made).toBe(1);
  });
});

describe('주소', () => {
  beforeEach(() => { server.user = GUEST; put({ stages: cleared(2), replayClears: 2 }); });

  it.each(['/stage/0', '/stage/11', '/stage/abc', '/stage/1.5', '/stage/01', '/play/99', '/result/x', '/fail/-1'])('잘못된 번호는 홈으로: %s', async (path) => {
    await open(path);
    await waitFor(() => expect(where).toBe('/'));
    expect(screen.queryByText('앞 스테이지를 먼저 깨 주세요')).toBeNull();
  });

  it.each(['/stage/4', '/play/4', '/result/10', '/fail/4'])('잠긴 스테이지는 홈에서 안내한다: %s', async (path) => {
    const router = await open(path);
    expect(await screen.findByText('앞 스테이지를 먼저 깨 주세요')).toBeTruthy();
    expect(where).toBe('/');
    expect(router.state.location.state).toBeNull();
  });

  it.each(['/result/1', '/fail/1'])('보여 줄 판이 없으면 홈으로: %s', async (path) => {
    await open(path);
    await waitFor(() => expect(where).toBe('/'));
  });

  it('다른 사람이나 다른 스테이지의 판으로는 결과를 열지 않는다', async () => {
    localStorage.setItem('blockpang:v2:other:session', JSON.stringify(sessionOf(1, 3000)));
    await open('/result/1');
    await waitFor(() => expect(where).toBe('/'));
    putSession(sessionOf(1, 3000));
    await open('/result/2');
    await waitFor(() => expect(where).toBe('/'));
  });

  it('없는 주소는 안내하고 홈으로 갈 수 있다. 로그인하지 않아도 보인다', async () => {
    server.user = null;
    await open('/nowhere/x');
    expect(screen.getByRole('heading', { name: '없는 화면이에요' })).toBeTruthy();
    await press('홈', 'link');
    await waitFor(() => expect(where).toBe('/start'));
  });

  it('화면이 고장 나면 원래 오류 대신 안내와 버튼 두 개를 보여 준다', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.doMock('../src/screens/PlayScreen', () => ({ PlayScreen: () => { throw new Error('비밀 내용'); } }));
    await open('/play/1');
    expect((await screen.findByRole('alert')).textContent).toContain('화면을 열지 못했어요');
    expect(document.body.textContent).not.toContain('비밀');
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeTruthy();
    await press('홈', 'link');
    expect(await screen.findByRole('navigation', { name: '홈 메뉴' })).toBeTruthy();
    vi.doUnmock('../src/screens/PlayScreen');
    quiet.mockRestore();
  });
});

describe('홈과 목표', () => {
  beforeEach(() => { server.user = GUEST; });

  it('서버의 기록으로 코인, 총점, 별을 보여 준다', async () => {
    put({ stages: cleared(2), replayClears: 3, bought: items(1) });
    await open('/');
    expect(screen.getByRole('link', { name: '상점, 가진 코인 330개' })).toBeTruthy();
    expect(screen.getByText('4,000')).toBeTruthy();
    expect(screen.getByRole('button', { name: '스테이지 2, 별 2개' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '스테이지 3, 지금 도전할 차례' })).toBeTruthy();
    await press('스테이지 4, 잠김');
    expect(screen.getByText('앞 스테이지를 먼저 깨 주세요')).toBeTruthy();
    await press('스테이지 3, 지금 도전할 차례');
    expect(where).toBe('/stage/3');
    expect(dialog().getByAltText('하늘 물방울')).toBeTruthy();
    expect(dialog().getByText('아직 없어요')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(where).toBe('/');
  });

  it('기록을 읽지 못하면 안내하고, 다시 시도하면 홈이 나온다', async () => {
    put({ stages: cleared(1), replayClears: 1 });
    server.fail.set('get saves/me', 'unavailable');
    await open('/');
    expect((await screen.findByRole('alert')).textContent).toBe(READ_FAILED);
    server.fail.clear();
    await press('다시 시도');
    expect(await screen.findByRole('button', { name: '스테이지 1, 별 2개' })).toBeTruthy();
  });

  it('이 기기에 기록이 있으면 서버가 실패해도 홈을 보여 주고 안내한다', async () => {
    localStorage.setItem('blockpang:v2:me:save', JSON.stringify({ save: saveOf({ stages: cleared(1), replayClears: 1 }), pending: false, runId: null, tempName: false }));
    server.fail.set('get saves/me', 'unavailable');
    await open('/');
    expect(screen.getByRole('button', { name: '스테이지 1, 별 2개' })).toBeTruthy();
    expect(await screen.findByText(READ_FAILED)).toBeTruthy();
    server.fail.clear();
    put({ stages: cleared(3), replayClears: 3 });
    await press('다시 시도');
    expect(await screen.findByRole('button', { name: '스테이지 3, 별 2개' })).toBeTruthy();
    expect(screen.queryByText(READ_FAILED)).toBeNull();
  });

  it('브라우저 저장소가 막히면 하던 판이 사라진다고 알린다', async () => {
    put();
    const broken = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('막힘'); });
    await open('/');
    expect(await screen.findByText(/새로고침하면 하던 판이 사라져요/)).toBeTruthy();
    broken.mockRestore();
  });
});

describe('한 판의 흐름', () => {
  beforeEach(() => { server.user = GUEST; put(); });

  it('하던 판은 홈과 목표 안내에서 이어서 하고, 일시정지에서 새로 시작한다', async () => {
    await open('/stage/1');
    await press('게임 시작');
    await user.click(await screen.findByRole('button', { name: '한 번 움직이기' }));
    expect(moves(14)).toBeTruthy();
    await leave();
    expect(screen.getByText('스테이지 1, 이동 14번 남음')).toBeTruthy();
    await press('이어하기');
    expect(where).toBe('/play/1');
    expect(await waitFor(() => moves(14))).toBeTruthy();
    await leave();
    await press('스테이지 1, 지금 도전할 차례');
    await press('이어하기');
    expect(await waitFor(() => moves(14))).toBeTruthy();
    await press('일시정지');
    await press('처음부터 다시 하기');
    expect(moves(15)).toBeTruthy();
    await leave();
    expect(screen.queryByText(/하던 판이 있어요/)).toBeNull();
  });

  it('성공하면 결과를 보여 주고 서버에 저장한 뒤 다음 스테이지로 간다', async () => {
    await open('/play/1');
    await press('성공하기');
    expect(await screen.findByRole('heading', { name: '스테이지 1 성공!' })).toBeTruthy();
    expect(where).toBe('/result/1');
    const saved = await waitFor(() => { const s = server.docs.get('saves/me') as unknown as Save; expect(s.replayClears).toBe(1); return s; });
    expect(screen.getByText(`+${10 + 50 * saved.stages[1].stars}`)).toBeTruthy();
    expect(screen.getByText('최고 기록')).toBeTruthy();
    await user.type(screen.getByLabelText(/한 줄 소감/), '가'.repeat(25));
    expect(screen.getByText('20/20')).toBeTruthy();
    await press('다음 스테이지');
    expect(where).toBe('/stage/2');
    expect(dialog().getByText('스테이지 2')).toBeTruthy();
  });

  it('저장하지 못하면 결과 화면에서 안내하고, 적은 소감은 남는다', async () => {
    await open('/play/1');
    server.fail.set('get saves/me', 'unavailable');
    await press('성공하기');
    const input = await screen.findByLabelText<HTMLInputElement>(/한 줄 소감/);
    await user.type(input, '재밌다{Enter}');
    expect(await screen.findByText('이 기기에 저장했어요. 연결되면 서버에도 저장할게요')).toBeTruthy();
    server.fail.clear();
    await press('다시 시도');
    await waitFor(() => expect(screen.queryByText(/이 기기에 저장했어요/)).toBeNull());
    expect((server.docs.get('saves/me') as unknown as Save).replayClears).toBe(1);
    expect(input.value).toBe('재밌다');
  });

  it('게스트가 별 3개를 받으면 연결을 권하고, 닫으면 다시 열어도 권하지 않는다', async () => {
    put({ stages: cleared(1), replayClears: 1 });
    const saved = sessionOf(1, 3000);
    putSession(saved);
    await open('/result/1');
    await press('다시 보지 않기');
    expect(screen.queryByText(/별 3개 기록/)).toBeNull();
    await reload();
    expect(screen.getByRole('heading', { name: '스테이지 1 성공!' })).toBeTruthy();
    expect(screen.queryByText(/별 3개 기록/)).toBeNull();
  });

  it('연결 권유는 처음 별 3개를 받은 판에서만 보인다', async () => {
    put({ stages: cleared(1), replayClears: 1 });
    putSession(sessionOf(1, 3000));
    await open('/result/1');
    await reload();
    expect(screen.getByText(/별 3개 기록/)).toBeTruthy();
    putSession({ ...sessionOf(1, 3000), runId: 'next' });
    await reload();
    expect(screen.queryByText(/별 3개 기록/)).toBeNull();
  });

  it('실패하면 남은 목표를 보여 준다. 상점에 다녀와도 그 판이 남고, 홈으로 가면 버린다', async () => {
    await open('/play/1');
    await press('실패하기');
    expect(where).toBe('/fail/1');
    expect(within(screen.getByRole('region', { name: '남은 목표' })).getByText(/점$/)).toBeTruthy();
    await press(/상점에서 이동 \+3 사기/);
    expect(where).toBe('/shop');
    await press('돌아가기');
    expect(where).toBe('/fail/1');
    await press('처음부터 다시 하기');
    expect(await waitFor(() => moves(15))).toBeTruthy();
    await press('실패하기');
    await press('홈');
    expect(where).toBe('/');
    expect(screen.queryByText(/하던 판이 있어요/)).toBeNull();
  });

  it('일시정지에서 계속하고, 처음부터 다시 하고, 포기할 수 있다', async () => {
    await open('/play/1');
    await press('한 번 움직이기');
    await press('일시정지');
    await press('계속하기');
    expect(moves(14)).toBeTruthy();
    await press('일시정지');
    await press('처음부터 다시 하기');
    expect(moves(15)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    await press('한 번 움직이기');
    await press('일시정지');
    await press('이 판 포기하기');
    expect(where).toBe('/');
    expect(screen.queryByText(/하던 판이 있어요/)).toBeNull();
  });

  it('첫 판의 안내는 한 번 움직이면 사라지고 다시 나오지 않는다', async () => {
    await open('/play/1');
    expect(screen.getByText(/같은 블록 3개를 맞춰 보세요/)).toBeTruthy();
    await press('한 번 움직이기');
    expect(screen.queryByText(/같은 블록 3개를/)).toBeNull();
    await press('일시정지');
    await press('처음부터 다시 하기');
    expect(screen.queryByText(/같은 블록 3개를/)).toBeNull();
    cleanup();
    localStorage.removeItem('blockpang:v2:me:session');
    await open('/play/1');
    expect(screen.queryByText(/같은 블록 3개를/)).toBeNull();
  });

  it('아이템이 없으면 상점을 안내하고, 다녀오면 하던 판이 이어진다', async () => {
    put({ stages: cleared(1), replayClears: 1, bought: items(1) });
    await open('/play/1');
    await press('한 번 움직이기');
    await press('섞기, 0개 남음');
    await press('상점으로 가기');
    expect(where).toBe('/shop');
    await press('돌아가기');
    await waitFor(() => moves(14));
    await press('망치, 1개 남음');
    expect(screen.getByText(/지울 블록을 하나 고르세요/)).toBeTruthy();
    await press('망치 쓰기 취소');
    expect(screen.queryByText(/지울 블록을/)).toBeNull();
  });

  it('이동 +3은 한 번만 쓰고, 판을 버려도 쓴 개수가 저장된다', async () => {
    put({ stages: { 1: { best: 2000, stars: 2 } }, replayClears: 1, bought: items(0, 0, 1) });
    await open('/play/1');
    await press('실패하기');
    await press(/이동 3번 더 하기/);
    expect(await waitFor(() => moves(3))).toBeTruthy();
    await leave();
    await press('스테이지 1, 별 2개');
    await press('이어하기');
    await waitFor(() => moves(3));
    await press('일시정지');
    await press('이 판 포기하기');
    await waitFor(() => expect((server.docs.get('saves/me') as unknown as Save).used.moves).toBe(1));
  });
});

describe('저장과 새로고침', () => {
  const LATER = '이 기기에 저장했어요. 연결되면 서버에도 저장할게요';
  const DAMAGED = '하던 판을 불러오지 못했어요';
  beforeEach(() => { server.user = GUEST; put(); });

  it('새 판은 시작하자마자 시드와 번호를 저장하고, 새로고침해도 같은 판이 열린다', async () => {
    await open('/play/1');
    const first = session()!;
    expect(first).toMatchObject({ status: 'playing', rev: 1, reward: null, game: { moves: 15 } });
    expect(first.game).toMatchObject(createGame(STAGES[0], first.seed));
    await reload();
    expect(session()).toEqual(first);
  });

  it('움직인 직후에 새로고침해도 그 자리에서 이어지고, 서버에는 쓰지 않는다', async () => {
    await open('/play/1');
    const before = structuredClone(saveDoc());
    await press('한 번 움직이기');
    await press('한 번 움직이기');
    const saved = session()!;
    expect(saved).toMatchObject({ rev: 3, game: { moves: 13 } });
    await reload();
    expect(where).toBe('/play/1');
    expect(moves(13)).toBeTruthy();
    expect(session()).toEqual(saved);
    expect(saveDoc()).toEqual(before);
  });

  it.each(['성공하기', '성공 재생 중'])('%s: 새로고침해도 같은 결과가 나오고 코인은 한 번만 오른다', async (button) => {
    await open('/play/1');
    await press(button);
    const saved = session()!;
    expect(saved.status).toBe('cleared');
    for (let i = 0; i < 3; i++) {
      await reload();
      expect(where).toBe('/result/1');
      expect(screen.getByText(`+${saved.reward!.coins}`)).toBeTruthy();
      expect(screen.getByText('최고 기록')).toBeTruthy();
      expect(screen.getByRole('img', { name: `별 3개 중 ${saved.game.stars}개` })).toBeTruthy();
    }
    expect(saveDoc()).toMatchObject({ replayClears: 1, stages: { 1: { best: saved.game.score, stars: saved.game.stars } } });
    await press('홈', 'link');
    expect(session()).toBeNull();
    expect(screen.getByRole('link', { name: `상점, 가진 코인 ${200 + saved.reward!.coins}개` })).toBeTruthy();
  });

  it.each(['실패하기', '실패 재생 중'])('%s: 새로고침해도 실패 화면이 나오고, 바뀐 것이 없으면 서버에 쓰지 않는다', async (button) => {
    await open('/play/1');
    const before = structuredClone(saveDoc());
    await press(button);
    const saved = session()!;
    expect(saved.status).toBe('failed');
    await reload();
    expect(where).toBe('/fail/1');
    expect(saveDoc()).toEqual(before);
    await press('처음부터 다시 하기');
    expect(await waitFor(() => moves(15))).toBeTruthy();
    expect(session()!.runId).not.toBe(saved.runId);
    expect(session()!.seed).not.toBe(saved.seed);
  });

  it('끝난 판으로는 뒤로 가기로 돌아가지 않는다. 다음을 누르면 판을 지운다', async () => {
    const router = await open('/stage/1');
    await press('게임 시작');
    await user.click(await screen.findByRole('button', { name: '성공하기' }));
    expect(where).toBe('/result/1');
    await act(() => router.navigate(-1));
    expect(where).not.toMatch(/play/);
    cleanup();
    await open('/result/1');
    await press('다음 스테이지');
    expect(session()).toBeNull();
    await press('게임 시작');
    await waitFor(() => expect(session()?.game.stage.id).toBe(2));
  });

  it('끝난 판이 남아 있어도 같은 스테이지를 새로 시작할 수 있다', async () => {
    put({ stages: cleared(1), replayClears: 1 });
    putSession(sessionOf(1, 3000));
    await open('/stage/1');
    await press('게임 시작');
    expect(await waitFor(() => moves(15))).toBeTruthy();
    expect(where).toBe('/play/1');
  });

  it('인터넷 없이 깨고 새로고침한 뒤 다시 연결되면 한 번만 저장한다', async () => {
    await open('/play/1');
    server.fail.set('get saves/me', 'unavailable');
    await press('성공하기');
    expect(await screen.findByText(LATER)).toBeTruthy();
    const { reward } = session()!;
    await reload();
    expect(screen.getByText(`+${reward!.coins}`)).toBeTruthy();
    expect(await screen.findByText(LATER)).toBeTruthy();
    expect(saveDoc().replayClears).toBe(0);
    await press('다음 스테이지');
    await press('게임 시작');
    await user.click(await screen.findByRole('button', { name: '한 번 움직이기' }));
    server.fail.clear();
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(saveDoc().replayClears).toBe(1));
    expect(where).toBe('/play/2');
    window.dispatchEvent(new Event('online'));
    await reload('/');
    expect(saveDoc().replayClears).toBe(1);
  });

  it('서버가 8초 넘게 답하지 않아도 결과를 바로 보여 주고 안내한다', async () => {
    await open('/play/1');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    server.hang = true;
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: '성공하기' }));
    expect(screen.getByRole('heading', { name: '스테이지 1 성공!' })).toBeTruthy();
    expect(screen.queryByText(LATER)).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(8000));
    expect(screen.getByText(LATER)).toBeTruthy();
  });

  it.each(['{', JSON.stringify({ runId: 'x' })])('손상된 판은 그 판만 지우고 알린다: %s', async (text) => {
    const settings = JSON.stringify({ bgm: false, sfx: true, vibration: true });
    localStorage.setItem('blockpang:v2:settings', settings);
    localStorage.setItem(SESSION, text);
    await open('/play/1');
    expect(dialog().getByText(DAMAGED)).toBeTruthy();
    expect(dialog().getByText('새로 시작해 주세요')).toBeTruthy();
    expect(session()).toBeNull();
    expect(localStorage.getItem('blockpang:v2:settings')).toBe(settings);
    expect(localStorage.getItem('blockpang:v2:me:save')).not.toBeNull();
    await press('새로 시작하기');
    expect(moves(15)).toBeTruthy();
    localStorage.setItem(SESSION, text);
    await reload('/result/1');
    await waitFor(() => expect(where).toBe('/'));
    expect(screen.getByText(`${DAMAGED}. 새로 시작해 주세요`)).toBeTruthy();
    await reload();
    expect(screen.queryByText(new RegExp(DAMAGED))).toBeNull();
  });

  it('다른 스테이지의 하던 판이 있으면 새로 시작하기 전에 묻는다', async () => {
    put({ stages: cleared(2), replayClears: 2, bought: items(1) });
    await open('/play/3');
    await press('망치, 1개 남음');
    await press('칸 고르기');
    const { runId } = session()!;
    cleanup();
    await open('/stage/1');
    await press('게임 시작');
    expect(await screen.findByText(/스테이지 3, 이동 \d+번 남음/)).toBeTruthy();
    expect(session()!.game.stage.id).toBe(3);
    await press('홈으로');
    expect(session()!.game.stage.id).toBe(3);
    await reload('/play/1');
    await press('하던 판 이어서 하기');
    expect(where).toBe('/play/3');
    expect(await screen.findByRole('button', { name: '한 번 움직이기' })).toBeTruthy();
    expect(session()!.runId).toBe(runId);
    await reload('/play/1');
    await press('스테이지 1 새로 시작하기');
    expect(moves(15)).toBeTruthy();
    expect(session()!.game.stage.id).toBe(1);
    // 버린 판에서 쓴 망치는 남는다.
    await waitFor(() => expect(saveDoc().used.hammer).toBe(1));
  });

  it('한 번도 움직이지 않은 판은 묻지 않고 바꾼다', async () => {
    put({ stages: cleared(1), replayClears: 1 });
    await open('/play/1');
    await reload('/play/2');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(session()!.game.stage.id).toBe(2);
  });

  describe('두 탭', () => {
    const ELSEWHERE = '다른 창에서 게임을 하고 있어요';
    const heard = () => act(() => void window.dispatchEvent(new StorageEvent('storage', { key: SESSION })));
    type Tab = Awaited<ReturnType<typeof open>>['tab'];
    const click = (tab: Tab, name: string) => user.click(tab.getByRole('button', { name }));

    it('다른 탭이 움직이면 이 탭은 멈추고, 여기서 이어하면 저장된 곳부터 한다', async () => {
      const { tab: a } = await open('/play/1');
      const { tab: b } = await open('/play/1');
      await click(b, '한 번 움직이기');
      heard();
      expect(a.getByText(ELSEWHERE)).toBeTruthy();
      expect(b.queryByText(ELSEWHERE)).toBeNull();
      await click(a, '여기서 이어하기');
      expect(within(a.getByRole('region', { name: '목표' })).getByText('14')).toBeTruthy();
      await click(a, '한 번 움직이기');
      heard();
      expect(b.getByText(ELSEWHERE)).toBeTruthy();
      expect(session()!.game.moves).toBe(13);
    });

    it('소식을 늦게 들어도 다른 탭의 판을 덮어쓰지 않는다. 같은 판을 둘 다 깨도 한 번만 오른다', async () => {
      const { tab: a } = await open('/play/1');
      const { tab: b } = await open('/play/1');
      await click(b, '성공하기');
      const saved = session()!;
      await click(a, '성공 재생 중');
      expect(a.getByText(ELSEWHERE)).toBeTruthy();
      expect(session()).toEqual(saved);
      await waitFor(() => expect(saveDoc().replayClears).toBe(1));
      await click(a, '여기서 이어하기');
      expect(await a.findByRole('heading', { name: '스테이지 1 성공!' })).toBeTruthy();
      expect(a.getByText(`+${saved.reward!.coins}`)).toBeTruthy();
      expect(saveDoc().replayClears).toBe(1);
    });

    it('결과 화면의 홈은 다른 탭이 새로 시작한 판을 지우지 않는다', async () => {
      const { tab: a } = await open('/play/1');
      await click(a, '성공하기');
      const { tab: b } = await open('/stage/1');
      await click(b, '게임 시작');
      await user.click(await b.findByRole('button', { name: '한 번 움직이기' }));
      const saved = session();
      expect(saved?.status).toBe('playing');
      await user.click(a.getByRole('link', { name: '홈' }));
      expect(session()).toEqual(saved);
    });
  });
});

describe('설정', () => {
  const nameInput = () => screen.getByLabelText<HTMLInputElement>('닉네임');
  beforeEach(() => { server.user = GUEST; put(); });

  it('닉네임을 저장한다. 짧거나 보이지 않는 이름은 막는다', async () => {
    await open('/settings');
    expect(nameInput().value).toBe('블록팡');
    for (const bad of ['콩', '\u3164\u3164']) {
      await user.clear(nameInput());
      await user.type(nameInput(), `${bad}{Enter}`);
      expect(nameInput().getAttribute('aria-invalid')).toBe('true');
    }
    await user.clear(nameInput());
    await user.type(nameInput(), ' 콩이 {Enter}');
    expect(await screen.findByText('닉네임을 저장했어요')).toBeTruthy();
    expect(server.docs.get('saves/me')?.nickname).toBe('콩이');
  });

  it('저장하지 못해도 적은 닉네임을 지우지 않고 다시 시도한다', async () => {
    await open('/settings');
    server.fail.set('set saves/me', 'unavailable');
    await user.clear(nameInput());
    await user.type(nameInput(), '새이름{Enter}');
    expect(await screen.findByText('이 기기에 저장했어요. 연결되면 서버에도 저장할게요')).toBeTruthy();
    expect(nameInput().value).toBe('새이름');
    server.fail.clear();
    await press('다시 시도');
    await waitFor(() => expect(server.docs.get('saves/me')?.nickname).toBe('새이름'));
  });

  it('문의를 누르면 메일을 쓸 수 있다', async () => {
    await open('/settings');
    expect(screen.getByRole('link', { name: /^문의/ }).getAttribute('href')).toMatch(/^mailto:[^@?]+@[^@?]+\?subject=/);
  });

  it('스위치 설정은 다시 열어도 남는다', async () => {
    await open('/settings');
    await press('배경음', 'switch');
    cleanup();
    await open('/settings');
    expect(screen.getByRole('switch', { name: '배경음' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('switch', { name: '진동' }).getAttribute('aria-checked')).toBe('true');
  });

  it('게스트는 경고를 거쳐 로그아웃하고 이 기기의 기록도 지운다', async () => {
    await open('/settings');
    await press('로그아웃');
    expect(dialog().getByText(/기록을 잃어요/)).toBeTruthy();
    expect(server.log).toEqual([]);
    await press('기록을 버리고 로그아웃');
    await waitFor(() => expect(where).toBe('/start'));
    expect(Object.keys(localStorage)).toEqual([]);
  });

  it('Google 계정은 바로 로그아웃하고, 이 기기의 기록은 남는다. 실패하면 알린다', async () => {
    server.user = GOOGLE;
    await open('/settings');
    server.fail.set('signOut', 'auth/internal-error');
    await press('로그아웃');
    expect((await screen.findByRole('alert')).textContent).toBe('로그아웃하지 못했어요. 다시 시도해 주세요');
    server.fail.clear();
    await user.click(dialog().getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(where).toBe('/start'));
    expect(Object.keys(localStorage)).toEqual(['blockpang:v2:me:save']);
  });

  it('Google 계정에 보내지 못한 기록이 있으면 먼저 보내고, 못 보내면 로그아웃하기 전에 알린다', async () => {
    server.user = GOOGLE;
    const waiting = () => localStorage.setItem('blockpang:v2:me:save', JSON.stringify({ save: saveOf({ replayClears: 5 }), pending: true, runId: null, tempName: false }));
    waiting();
    server.fail.set('get saves/me', 'unavailable');
    await open('/settings');
    await press('로그아웃');
    expect((await screen.findByRole('dialog')).textContent).toContain('아직 보내지 못한기록이 있어요');
    expect(server.log).toEqual([]);
    server.fail.clear();
    await press('다시 보내기');
    await waitFor(() => expect(where).toBe('/start'));
    expect(saveDoc().replayClears).toBe(5);
    cleanup();
    server.user = GOOGLE;
    waiting();
    server.fail.set('get saves/me', 'unavailable');
    await open('/settings');
    await press('로그아웃');
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '그래도 로그아웃' }));
    await waitFor(() => expect(where).toBe('/start'));
    expect(localStorage.getItem('blockpang:v2:me:save')).toContain('"pending":true');
  });
});

describe('계정 연결', () => {
  const mine = () => put({ stages: cleared(1), replayClears: 1 });
  beforeEach(() => { server.user = GUEST; });

  it('설정에서 연결하고, 완료 화면에서 홈으로 간다', async () => {
    mine();
    await open('/settings');
    await press('연결하기', 'link');
    expect(where).toBe('/link');
    server.fail.set('popup', 'auth/popup-blocked');
    await press('Google 계정에 연결');
    expect(screen.getByRole('alert').textContent).toContain('팝업을 허용');
    server.fail.clear();
    await press('다시 시도');
    expect(await screen.findByRole('heading', { name: '연결했어요' })).toBeTruthy();
    await press('게임하러 가기');
    expect(where).toBe('/');
    expect(screen.getByRole('link', { name: '내 정보와 설정' })).toBeTruthy();
  });

  it('나중에 하면 온 화면으로 돌아가고, 이미 연결했으면 열리지 않는다', async () => {
    mine();
    await open('/ranking');
    await press('연결하기', 'link');
    await press('나중에 할게요');
    expect(where).toBe('/ranking');
    server.user = GOOGLE;
    await reload('/link');
    await waitFor(() => expect(where).toBe('/'));
  });

  it('다른 기록이 있으면 나란히 보여 주고, 합치면 그 계정으로 바뀐다', async () => {
    mine();
    server.taken = true;
    server.docs.set('saves/google', { ...saveOf({ nickname: '구글이', stages: cleared(3), replayClears: 9 }), updatedAt: 'OLD' });
    await open('/link');
    await press('Google 계정에 연결');
    await press('기존 기록 확인하기');
    expect(await screen.findByRole('heading', { name: /다른 기록이 있어요/ })).toBeTruthy();
    expect(screen.getByRole('region', { name: '이 기기' }).textContent).toBe('이 기기총점2,000별2개깬 스테이지1개');
    expect(screen.getByRole('region', { name: 'Google 계정' }).textContent).toBe('Google 계정총점6,000별6개깬 스테이지3개');
    await press('두 기록 합치기');
    expect(await screen.findByRole('heading', { name: '기록을 합쳤어요' })).toBeTruthy();
    expect(server.docs.has('saves/me')).toBe(false);
    await press('게임하러 가기');
    expect(await screen.findByRole('link', { name: '내 정보와 설정' })).toBeTruthy();
    expect(Object.keys(localStorage)).toEqual(['blockpang:v2:google:save']);
  });

  it('끊긴 합치기가 있으면 홈에서 알리고 창은 저절로 열지 않는다. 취소하면 카드가 사라진다', async () => {
    mine();
    localStorage.setItem('blockpang:v2:pendingMerge', JSON.stringify({ uid: 'me', save: saveOf({ stages: cleared(1), replayClears: 1 }) }));
    await open('/');
    expect(screen.getByText('기록 합치기를 마저 해 주세요')).toBeTruthy();
    await press('마저 하기', 'link');
    expect(screen.getByRole('button', { name: '기존 기록 확인하기' })).toBeTruthy();
    expect(server.log).not.toContain('popup');
    await press('취소');
    await waitFor(() => expect(where).toBe('/'));
    expect(screen.queryByText('기록 합치기를 마저 해 주세요')).toBeNull();
  });

  it('로그인 창이 열려 있으면 게스트로 시작할 수 없고, 창을 다시 열어도 합친 화면을 보여 준다', async () => {
    server.user = null;
    localStorage.setItem('blockpang:v2:pendingMerge', JSON.stringify({ uid: 'gone', save: saveOf({ stages: cleared(2), replayClears: 2 }) }));
    let cancel: (error: Error) => void = () => {};
    server.window = new Promise((_, reject) => { cancel = reject; });
    await open('/');
    await press('Google로 계속하기');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '게스트로 시작' }).disabled).toBe(true);
    server.window = new Promise((done) => setTimeout(done, 50));
    await press('Google로 계속하기');
    // 새 창을 열면 SDK가 앞의 창을 취소한다.
    await act(async () => cancel(Object.assign(new Error('비밀 내용'), { code: 'auth/cancelled-popup-request' })));
    expect(await screen.findByRole('heading', { name: '기록을 합쳤어요' })).toBeTruthy();
  });

  it('합치려던 계정이 아닌 Google 계정이면 합치지 않고 홈에서 알린다', async () => {
    server.user = null;
    localStorage.setItem('blockpang:v2:pendingMerge', JSON.stringify({ uid: 'gone', to: 'first', save: saveOf({ stages: cleared(2), replayClears: 2 }) }));
    await open('/');
    await press('Google로 계속하기');
    expect(await screen.findByText(/합치려던 Google 계정으로 다시 로그인해 주세요/)).toBeTruthy();
    expect(where).toBe('/');
    expect(server.docs.get('saves/google')).toMatchObject({ stages: {} });
  });

  it('로그인이 풀린 채 끊겼으면 시작 화면에서 알리고, Google로 로그인하면 합친다', async () => {
    server.user = null;
    localStorage.setItem('blockpang:v2:pendingMerge', JSON.stringify({ uid: 'gone', save: saveOf({ stages: cleared(2), replayClears: 2 }) }));
    await open('/');
    expect(screen.getByText(/기록 합치기를 마저 해 주세요/)).toBeTruthy();
    await press('Google로 계속하기');
    expect(await screen.findByRole('heading', { name: '기록을 합쳤어요' })).toBeTruthy();
    await waitFor(() => expect(server.docs.get('saves/google')).toMatchObject({ stages: cleared(2), replayClears: 2 }));
  });
});

describe('기록 삭제', () => {
  const remove = async () => {
    await press(/^기록 삭제/);
    await user.click(dialog().getByRole('button', { name: '기록 삭제' }));
  };
  beforeEach(() => {
    server.user = GOOGLE;
    put();
    server.docs.set('rankings/me', { hidden: false });
    localStorage.setItem('blockpang:v2:other:save', '"남의 기록"');
  });

  it('확인을 한 번 거친 뒤 랭킹, 세이브, 이 기기의 값, 계정 순서로 지운다', async () => {
    await open('/settings');
    await press(/^기록 삭제/);
    await user.click(dialog().getByRole('button', { name: '취소' }));
    expect(server.log).toEqual([]);
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, key: string) { server.log.push(key); delete this[key]; });
    await remove();
    await waitFor(() => expect(where).toBe('/start'));
    removeItem.mockRestore();
    expect([...new Set(server.log)].filter((x) => !/session|offer|guide|comment|reported|:rankings/.test(x))).toEqual(['rankings/me', 'saves/me', 'blockpang:v2:me:save', 'account']);
    expect(server.docs.size).toBe(0);
    expect(Object.keys(localStorage)).toEqual(['blockpang:v2:other:save']);
  });

  it('지우는 동안 Tab을 눌러도 초점이 창 밖으로 나가지 않는다', async () => {
    await open('/settings');
    server.hang = true;
    await remove();
    expect(dialog().getByRole<HTMLButtonElement>('button', { name: '지우는 중' }).disabled).toBe(true);
    for (const keys of ['{Tab}', '{Shift>}{Tab}{/Shift}']) {
      await user.keyboard(keys);
      expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    }
  });

  it.each([
    ['get rankings/me', [], true], ['delete rankings/me', [], true], ['delete saves/me', ['rankings/me'], true], ['account', ['rankings/me', 'saves/me'], false],
  ])('%s에서 실패하면 안내하고 다시 시도한다', async (step, done, keepsLocal) => {
    await open('/settings');
    server.fail.set(step, 'unavailable');
    await remove();
    expect((await screen.findByRole('alert')).textContent).toBe('기록을 다 지우지 못했어요. 다시 시도해 주세요');
    expect(server.log).toEqual(done);
    expect(localStorage.getItem('blockpang:v2:me:save') !== null).toBe(keepsLocal);
    expect(where).toBe('/settings');
    server.fail.clear();
    await press('다시 시도');
    await waitFor(() => expect(where).toBe('/start'));
    expect(server.log.at(-1)).toBe('account');
    expect(server.docs.size).toBe(0);
  });

  it('지우는 동안 인터넷이 연결돼도 세이브를 다시 만들지 않는다. 그만두면 새 기록으로 시작한다', async () => {
    await open('/settings');
    server.fail.set('account', 'unavailable');
    await remove();
    await screen.findByRole('alert');
    act(() => void window.dispatchEvent(new Event('online')));
    expect(server.docs.size).toBe(0);
    await user.click(dialog().getByRole('button', { name: '취소' }));
    await waitFor(() => expect(server.docs.get('saves/me')).toMatchObject({ stages: {}, replayClears: 0 }));
  });

  it('관리자가 숨긴 랭킹은 남기고 나머지를 지운다', async () => {
    server.docs.set('rankings/me', { hidden: true });
    await open('/settings');
    await remove();
    await waitFor(() => expect(where).toBe('/start'));
    expect([...server.docs.keys()]).toEqual(['rankings/me']);
  });

  it('로그인한 지 오래된 Google 계정은 다시 로그인한 뒤 이어서 지운다', async () => {
    server.fail.set('account', 'auth/requires-recent-login');
    await open('/settings');
    await remove();
    expect((await screen.findByRole('alert')).textContent).toContain('다시 로그인하면 이어서 지워요');
    server.fail.set('popup', 'auth/popup-closed-by-user');
    await press('다시 로그인');
    expect(where).toBe('/settings');
    server.fail.delete('popup');
    await press('다시 로그인');
    await waitFor(() => expect(where).toBe('/start'));
    expect(server.log.at(-1)).toBe('account');
    expect(server.docs.size).toBe(0);
  });

  it('다시 로그인할 수 없는 게스트는 로그아웃으로 마친다', async () => {
    server.user = GUEST;
    server.fail.set('account', 'auth/requires-recent-login');
    await open('/settings');
    await remove();
    await waitFor(() => expect(where).toBe('/start'));
    expect(server.log.at(-1)).toBe('signOut');
  });
});

describe('상점과 아이템', () => {
  const FAILED = '구매하지 못했어요. 코인은 그대로예요';
  const coins = () => screen.getByRole('group', { name: '가진 코인' }).textContent;
  const have = (name: string) => within(screen.getByRole('region', { name })).getByText(/개 있음/).textContent;
  const local = () => (JSON.parse(localStorage.getItem('blockpang:v2:me:save')!) as { save: Save }).save;
  beforeEach(() => { server.user = GUEST; });

  it('코인, 가격, 가진 개수를 보여 주고, 산 뒤에 바꾼다. 모자라면 버튼을 끄고 모자란 양을 보여 준다', async () => {
    put({ bought: items(1), used: items(1), stages: cleared(1), replayClears: 1 });
    await open('/shop');
    expect([coins(), have('망치'), have('섞기'), have('이동 +3')]).toEqual(['210', '0개 있음', '0개 있음', '0개 있음']);
    await user.dblClick(screen.getByRole('button', { name: '망치, 100코인에 사기' }));
    expect(await screen.findByText('망치 1개를 샀어요')).toBeTruthy();
    expect([coins(), have('망치')]).toEqual(['110', '1개 있음']);
    expect(saveDoc().bought).toEqual(items(2));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /40코인 모자라요/ }).disabled).toBe(true);
  });

  it('사지 못하면 코인을 그대로 두고, 다시 열어도 나중에 사지 않는다', async () => {
    put();
    await open('/shop');
    server.fail.set('get saves/me', 'unavailable');
    await press('섞기, 80코인에 사기');
    expect((await screen.findByRole('alert')).textContent).toBe(FAILED);
    expect([coins(), have('섞기')]).toEqual(['200', '0개 있음']);
    server.fail.clear();
    await reload();
    window.dispatchEvent(new Event('online'));
    expect([coins(), saveDoc().bought]).toEqual(['200', items()]);
  });

  it.each([['bought', '망치 1개를 샀어요'], ['failed', FAILED]])('사는 동안 다른 화면에 다녀와도 결과를 알린다: %s', async (how, text) => {
    put();
    await open('/shop');
    let release = () => {};
    server.gate = new Promise<void>((done) => { release = done; });
    await press('망치, 100코인에 사기');
    await press('홈으로');
    expect(where).toBe('/');
    if (how === 'failed') server.fail.set('get saves/me', 'unavailable');
    await act(async () => { release(); await new Promise((done) => setTimeout(done, 20)); });
    server.gate = null;
    await press(/^상점, 가진 코인/, 'link');
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('쓴 망치와 섞기는 새로고침해도 되돌아오지 않고, 서버에는 판이 끝날 때 보낸다', async () => {
    put({ stages: cleared(2), replayClears: 2, bought: items(1, 1) });
    await open('/play/2');
    await press('망치, 1개 남음');
    expect(local().used).toEqual(items());
    await press('망치 쓰기 취소');
    expect(local().used).toEqual(items());
    await press('망치, 1개 남음');
    await press('칸 고르기');
    expect(local().used).toEqual(items(1));
    const saved = session();
    await reload();
    expect(screen.getByRole('button', { name: '망치, 0개 남음' })).toBeTruthy();
    expect(session()).toEqual(saved);
    await press('섞기, 1개 남음');
    await reload();
    expect(screen.getByRole('button', { name: '섞기, 0개 남음' })).toBeTruthy();
    expect([local().used, saveDoc().used]).toEqual([items(1, 1), items()]);
    await press('일시정지');
    await press('이 판 포기하기');
    await waitFor(() => expect(saveDoc().used).toEqual(items(1, 1)));
  });

  it('이동 +3을 쓰고 새로고침해도 이어지고, 그 판을 깨면 기록과 코인이 한 번 오른다', async () => {
    put({ stages: cleared(1), replayClears: 1, bought: items(0, 0, 2) });
    await open('/play/1');
    await press('실패하기');
    const lost = session()!;
    await press(/이동 3번 더 하기.*2개 있음/);
    expect(session()).toMatchObject({ status: 'playing', seed: lost.seed, game: { moves: 3, movesAdded: true } });
    expect([local().used.moves, saveDoc().used.moves]).toEqual([1, 0]);
    await reload();
    expect(where).toBe('/play/1');
    expect(moves(3)).toBeTruthy();
    await press('성공하기');
    expect(await screen.findByRole('heading', { name: '스테이지 1 성공!' })).toBeTruthy();
    await reload();
    await waitFor(() => expect(saveDoc()).toMatchObject({ replayClears: 2, used: items(0, 0, 1) }));
    cleanup();
    // 한 판에 한 번만 쓸 수 있다.
    localStorage.removeItem(SESSION);
    await open('/play/1');
    await press('실패하기');
    await press(/이동 3번 더 하기/);
    await user.click(await screen.findByRole('button', { name: '실패하기' }));
    expect(screen.queryByRole('button', { name: /이동 3번 더|상점에서/ })).toBeNull();
    expect(screen.getByText('이동 +3은 이번 판에 이미 썼어요')).toBeTruthy();
    await waitFor(() => expect(saveDoc().used.moves).toBe(2));
  });

  it('실패한 뒤 상점에서 이동 +3을 사 와서 같은 판을 이어 한다', async () => {
    put();
    await open('/play/1');
    await press('실패하기');
    const { seed } = session()!;
    await press(/상점에서 이동 \+3 사기/);
    await press('이동 +3, 150코인에 사기');
    await screen.findByText('이동 +3 1개를 샀어요');
    await press('돌아가기');
    await press(/이동 3번 더 하기.*1개 있음/);
    expect(await waitFor(() => moves(3))).toBeTruthy();
    expect(session()!.seed).toBe(seed);
  });
});

describe('랭킹', () => {
  const rank = (id: string, totalScore: number, patch: object = {}) => server.docs.set(`rankings/${id}`, { nickname: id, totalScore, clearedStages: 1, comment: '', hidden: false, isSample: false, updatedAt: { toMillis: () => 5 }, ...patch });
  beforeEach(() => {
    server.user = GOOGLE;
    put({ nickname: '나야', stages: cleared(2), replayClears: 2 });
    for (const [id, total] of [['하나', 9000], ['둘', 8000], ['셋', 7000], ['넷', 6000]] as const) rank(id, total);
    rank('me', 4000, { nickname: '나야' });
  });
  const reportOn = async (name: string | RegExp, reason: string) => { await press(name); await press(reason, 'radio'); await press('신고하기'); };

  it('목록, 내 순위, 불러온 시각을 보여 주고, 내 글과 예시는 신고할 수 없다', async () => {
    rank('견본', 5000, { isSample: true });
    rank('숨김', 99_999, { hidden: true });
    await open('/ranking');
    expect(await screen.findByText('내 순위 6위')).toBeTruthy();
    expect(screen.getByText(/(오전|오후) \d+:\d+ 기준/)).toBeTruthy();
    expect(screen.queryByText('숨김')).toBeNull();
    expect(screen.getAllByText('예시')).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /기록 메뉴/ }).map((each) => each.getAttribute('aria-label'))).toEqual(['2위 둘, 8,000점, 기록 메뉴', '1위 하나, 9,000점, 기록 메뉴', '3위 셋, 7,000점, 기록 메뉴', '넷 기록 메뉴']);
  });

  it('배포 빌드에서는 예시를 보여 주지 않는다', async () => {
    server.docs.clear();
    put();
    rank('견본', 5000, { isSample: true });
    vi.stubEnv('PROD', true);
    await open('/ranking');
    expect(await screen.findByRole('heading', { name: /아직 기록이/ })).toBeTruthy();
    expect(screen.queryByText('견본')).toBeNull();
    vi.unstubAllEnvs();
  });

  it('배포 빌드에서는 내 순위를 셀 때도 예시를 뺀다', async () => {
    rank('견본', 9500, { isSample: true });
    rank('견본2', 5000, { isSample: true });
    rank('견본3', 100, { isSample: true });
    vi.stubEnv('PROD', true);
    await open('/ranking');
    expect(await screen.findByText('내 순위 5위')).toBeTruthy();
    expect(screen.queryByText('견본')).toBeNull();
    vi.unstubAllEnvs();
  });

  it('글은 HTML로 넣지 않는다', async () => {
    rank('넷', 6000, { nickname: '<b>굵게</b>', comment: '<img src=x onerror=1>' });
    await open('/ranking');
    expect(await screen.findByText('<img src=x onerror=1>')).toBeTruthy();
    expect(screen.getByText('<b>굵게</b>')).toBeTruthy();
  });

  it('게스트는 보기만 하고, 연결하면 이름을 올릴 수 있다고 알린다', async () => {
    server.user = GUEST;
    await open('/ranking');
    expect((await screen.findByRole('group', { name: '내 순위' })).textContent).toBe('Google 계정에 연결하면이름을 올릴 수 있어요연결하기');
    await press('연결하기', 'link');
    expect(where).toBe('/link');
  });

  it('불러오는 중, 실패, 다시 시도. 새로고침은 30초를 기다린다', async () => {
    let release = () => {};
    server.fail.set('list', 'unavailable');
    await open('/ranking');
    expect((await screen.findByRole('alert')).textContent).toContain(READ_FAILED);
    server.fail.clear();
    server.gate = new Promise<void>((done) => { release = done; });
    await press('다시 시도');
    expect(screen.getByRole('status').textContent).toBe('불러오는 중이에요');
    await act(async () => release());
    server.gate = null;
    expect(await screen.findByText('내 순위 5위')).toBeTruthy();
    await press('랭킹 새로고침');
    expect(screen.getByText(/초 뒤에 다시 불러올 수 있어요/)).toBeTruthy();
  });

  it('비어 있으면 스테이지 1로 안내한다', async () => {
    server.docs.clear();
    put();
    await open('/ranking');
    expect(await screen.findByRole('heading', { name: /아직 기록이/ })).toBeTruthy();
    await press('스테이지 1 시작하기');
    expect(where).toBe('/stage/1');
  });

  it('이유를 골라 신고한다. 실패하면 고른 이유가 남고, 두 번째는 이미 신고했다고 알린다', async () => {
    await open('/ranking');
    await user.click(await screen.findByRole('button', { name: '넷 기록 메뉴' }));
    expect(screen.getAllByRole('radio').map((each) => each.parentElement!.textContent)).toEqual(['욕설', '개인정보', '광고', '기타']);
    expect(dialog().getByRole<HTMLButtonElement>('button', { name: '신고하기' }).disabled).toBe(true);
    await press('광고', 'radio');
    server.fail.set('report', 'unavailable');
    await press('신고하기');
    expect((await screen.findByRole('alert')).textContent).toContain('신고하지 못했어요');
    expect(screen.getByRole<HTMLInputElement>('radio', { name: '광고' }).checked).toBe(true);
    server.fail.clear();
    await press('다시 시도');
    expect(await screen.findByText('신고했어요. 확인하고 처리할게요')).toBeTruthy();
    expect(server.docs.get('reports/me_넷')).toMatchObject({ from: 'me', target: '넷', reason: 'spam' });
    await reportOn('넷 기록 메뉴', '욕설');
    expect(await screen.findByText('이미 신고했어요')).toBeTruthy();
  });

  it('신고하기를 아주 빠르게 두 번 눌러도 한 번만 보낸다', async () => {
    await open('/ranking');
    await user.click(await screen.findByRole('button', { name: '넷 기록 메뉴' }));
    await press('광고', 'radio');
    const button = dialog().getByRole<HTMLButtonElement>('button', { name: '신고하기' });
    act(() => { button.click(); button.click(); });
    expect(await screen.findByText('신고했어요. 확인하고 처리할게요')).toBeTruthy();
    expect(screen.queryByText('이미 신고했어요')).toBeNull();
  });
});

describe('로그인이 풀렸을 때', () => {
  it('로그인 버튼이 실패하면 문구로 알리고, 다시 누르면 시작 화면으로 간다', async () => {
    server.user = GOOGLE;
    put();
    server.fail.set('get saves/me', 'permission-denied');
    await open('/');
    expect(await screen.findByText('로그인이 풀렸어요. 다시 로그인해 주세요')).toBeTruthy();
    server.fail.set('signOut', 'auth/network-request-failed');
    await press('로그인');
    expect(await screen.findByText('로그아웃하지 못했어요. 다시 시도해 주세요')).toBeTruthy();
    server.fail.clear();
    await press('로그인');
    expect(await screen.findByRole('button', { name: /Google로 계속하기/ })).toBeTruthy();
  });
});

describe('소감과 공유', () => {
  const result = async (guest = false) => {
    server.user = guest ? GUEST : GOOGLE;
    put({ stages: { 1: { best: 3050, stars: 3 } }, replayClears: 1 });
    putSession(sessionOf(1, 3000));
    await open('/result/1');
  };
  const input = () => screen.getByLabelText<HTMLInputElement>(/한 줄 소감/);

  it('칸을 벗어나면 저장하고, 다시 열어도 보인다', async () => {
    await result();
    await user.type(input(), '무지개 최고');
    await user.tab();
    expect(await screen.findByText('소감을 랭킹에 저장했어요')).toBeTruthy();
    expect(server.docs.get('rankings/me')).toMatchObject({ comment: '무지개 최고', totalScore: 3050 });
    await reload();
    expect(input().value).toBe('무지개 최고');
  });

  it('칸을 벗어나지 않고 새로고침해도 남는다', async () => {
    await result();
    await user.type(input(), '새로고침 직전');
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    hidden.mockRestore();
    await reload();
    expect(input().value).toBe('새로고침 직전');
  });

  it('보내지 못한 소감은 고치지 않고 Enter만 눌러도 다시 보내고, 저장했다고 알린다', async () => {
    await result();
    server.fail.set('get saves/me', 'unavailable');
    await user.type(input(), '다시 보내기{Enter}');
    expect(await screen.findByText(/이 기기에 저장했어요/)).toBeTruthy();
    expect(server.docs.get('rankings/me')?.comment ?? '').toBe('');
    server.fail.clear();
    await user.type(input(), '{Enter}');
    expect(await screen.findByText('소감을 랭킹에 저장했어요')).toBeTruthy();
    expect(server.docs.get('rankings/me')).toMatchObject({ comment: '다시 보내기' });
  });

  it('쓸 수 없는 글은 걸린 말을 보여 주지 않고 알리며, 저장하지 않는다', async () => {
    await result();
    await user.type(input(), '카지노 놀러와{Enter}');
    expect(screen.getByText('쓸 수 없는 말이 들어 있어요. 다른 말로 바꿔 주세요')).toBeTruthy();
    expect([input().value, server.docs.has('rankings/me')]).toEqual(['카지노 놀러와', false]);
    await user.clear(input());
    await user.type(input(), '01012345678');
    expect(screen.getByText('전화번호, 이메일, 링크는 쓸 수 없어요')).toBeTruthy();
  });

  it('게스트의 소감은 연결하면 보인다고 알린다', async () => {
    await result(true);
    await user.type(input(), '재밌다{Enter}');
    expect(screen.getByText('Google 계정에 연결하면 랭킹에 보여요')).toBeTruthy();
    expect(server.docs.has('rankings/me')).toBe(false);
  });

  it('닉네임의 금지어를 막고 적은 글을 남긴다', async () => {
    server.user = GOOGLE;
    put();
    await open('/settings');
    const name = screen.getByLabelText<HTMLInputElement>('닉네임');
    await user.clear(name);
    await user.type(name, '병신왕{Enter}');
    expect(screen.getByText('쓸 수 없는 말이 들어 있어요. 다른 말로 바꿔 주세요')).toBeTruthy();
    expect([name.value, saveDoc().nickname]).toEqual(['병신왕', '블록팡']);
  });

  it('공유 창에 스테이지, 점수, 주소를 보낸다. 닫은 것은 오류가 아니고, 지원하지 않으면 복사한다', async () => {
    const shared = vi.fn<(data: ShareData) => Promise<void>>(async () => {});
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    Object.defineProperty(navigator, 'share', { value: shared, configurable: true });
    await result();
    await press('공유');
    expect(shared.mock.calls[0][0]).toEqual({ title: '블록팡', text: expect.stringMatching(/스테이지 1에서 \d,\d{3}점/), url: window.location.origin });
    shared.mockRejectedValueOnce(new DOMException('닫음', 'AbortError'));
    await press('공유');
    expect(copy).not.toHaveBeenCalled();
    expect(screen.queryByText(/복사했어요|공유할 수 없어요/)).toBeNull();
    Reflect.deleteProperty(navigator, 'share');
    await press('공유');
    expect(copy.mock.calls[0][0]).toMatch(new RegExp(`스테이지 1에서 \\d,\\d{3}점! ${window.location.origin}`));
    expect(await screen.findByText('주소를 복사했어요')).toBeTruthy();
    copy.mockRejectedValueOnce(new Error());
    await press('공유');
    expect(await screen.findByText('여기서는 공유할 수 없어요')).toBeTruthy();
  });
});

describe('화면 맞춤', () => {
  it.each([
    [375, 812, 1, 375, 812],
    [360, 640, 1, 360, 640],
    [1280, 1080, 1.28, 375, 843.75],
    [1280, 720, 1.125, 375, 640],
  ])('%i×%i', (w, h, scale, width, height) => {
    expect(fitFrame(w, h)).toEqual({ scale, width, height });
  });
});

it('환경 변수 안내는 빈 변수의 이름과 할 일을 알려 준다', () => {
  render(<EnvError missing={['VITE_FIREBASE_API_KEY']} />);
  expect(screen.getByRole('alert').textContent).toContain('.env_example을 .env로 복사해 값을 넣어 주세요');
  expect(screen.getByText('VITE_FIREBASE_API_KEY')).toBeTruthy();
});
