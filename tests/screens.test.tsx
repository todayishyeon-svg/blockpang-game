// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnvError } from '../src/app/EnvError';
import { fitFrame } from '../src/components/Frame';
import type { Save } from '../src/services/saveData';
import { items, saveOf } from './save.helpers';

/** Firebase 흉내. fail에 넣은 일은 오류를 던진다. log에는 지운 순서가 남는다. */
const server = vi.hoisted(() => ({
  user: undefined as { uid: string; isAnonymous: boolean } | null | undefined,
  docs: new Map<string, Record<string, unknown>>(), fail: new Map<string, string>(), log: [] as string[], made: 0,
  hang: false, heard: new Set<(user: unknown) => void>(),
}));
const attempt = vi.hoisted(() => (work: string) => {
  const code = server.fail.get(work);
  if (code) throw Object.assign(new Error('비밀 내용'), { code });
});
const emit = vi.hoisted(() => (user: typeof server.user) => { server.user = user; server.heard.forEach((hear) => hear(user)); });
vi.mock('../src/services/firebase', () => ({ db: {}, auth: { get currentUser() { return server.user ?? null; } } }));
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_: unknown, hear: (user: unknown) => void) => {
    server.heard.add(hear);
    if (server.user !== undefined) void Promise.resolve().then(() => server.heard.has(hear) && hear(server.user));
    return () => void server.heard.delete(hear);
  },
  signInAnonymously: async () => { server.made++; if (server.hang) await new Promise(() => {}); attempt('start'); emit({ uid: 'me', isAnonymous: true }); },
  signOut: async () => { attempt('signOut'); server.log.push('signOut'); emit(null); },
  deleteUser: async () => { attempt('account'); server.log.push('account'); emit(null); },
}));
vi.mock('firebase/firestore', () => ({
  doc: (_: unknown, ...path: string[]) => path.join('/'),
  serverTimestamp: () => 'NOW',
  runTransaction: async (_: unknown, work: (tx: object) => Promise<unknown>) => {
    if (server.hang) await new Promise(() => {});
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
  const { applyMove, findHint, goalLeft } = await import('../src/game/rules');
  type Props = Parameters<typeof import('../src/game/GameCanvas').GameCanvas>[0];
  return {
    GameCanvas({ onReady, onHud, onTurn, onCleared, onFailed }: Props) {
      const [now, setNow] = useState(onReady);
      const show = ({ game }: typeof now) => onHud({ score: game.score, moves: game.moves, left: goalLeft(game) });
      const latest = useRef(show);
      useEffect(() => { latest.current = show; });
      useEffect(() => {
        let off = () => {};
        let gone = false;
        // open()마다 모듈을 새로 읽어서, 지금 화면이 쓰는 통로를 가져온다.
        void import('../src/game/bus').then(({ bus }) => { if (!gone) off = bus.on('game:start', (next) => { setNow(next); latest.current(next); }); });
        return () => { gone = true; off(); };
      }, []);
      const move = (patch: object) => {
        const before = { ...now.game, ...patch };
        const { from, to } = findHint(before)!;
        const { state: game } = applyMove(before, from, to);
        setNow({ ...now, game });
        onTurn({ game, used: now.used });
        show({ ...now, game });
        const end = { score: game.score, stars: game.stars, used: now.used };
        if (game.status === 'won') onCleared(end);
        if (game.status === 'lost') onFailed(end);
      };
      return (
        <div>
          <button onClick={() => move({})}>한 번 움직이기</button>
          <button onClick={() => move({ score: 990 })}>성공하기</button>
          <button onClick={() => move({ moves: 1, score: 400 })}>실패하기</button>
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
  render(<StrictMode><RouterProvider router={router} useTransitions={false} /></StrictMode>);
  await screen.findByRole('main');
  if (settle) await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
  return router;
}
const press = (name: string | RegExp, role = 'button') => user.click(screen.getByRole(role, { name }));
const moves = (count: number) => within(screen.getByRole('region', { name: '목표' })).getByText(String(count));
const leave = async () => { await press('일시정지'); await press('저장하고 홈으로'); };
const dialog = () => within(screen.getByRole('dialog'));
const put = (patch: Partial<Save> = {}) => server.docs.set('saves/me', { ...saveOf(patch), updatedAt: 'OLD' });
const cleared = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [String(i + 1), { best: 2000, stars: 2 as const }]));
const READ_FAILED = '기록을 불러오지 못했어요. 다시 시도해 주세요';

beforeEach(() => {
  localStorage.clear();
  Object.assign(server, { user: null, made: 0, hang: false, log: [] });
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
    await press('다시 시도');
    expect(await screen.findByRole('navigation', { name: '홈 메뉴' })).toBeTruthy();
  });

  it('답을 기다리는 동안 다시 눌러도 계정은 하나만 만든다. Google 버튼은 10단계라고 알린다', async () => {
    await open('/start');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Google로 계속하기.*10단계에서 연결해요/ }).disabled).toBe(true);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    server.hang = true;
    const clicker = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await clicker.click(screen.getByRole('button', { name: '게스트로 시작' }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '시작하는 중이에요' }).disabled).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(8000));
    await clicker.click(screen.getByRole('button', { name: '다시 시도' }));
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

  it.each([{ uid: 'other', stage: 1 }, { uid: 'me', stage: 2 }, { uid: 'me', stage: 1, stars: 9 }])('맞지 않는 판 정보로는 결과를 열지 않는다: %o', async (patch) => {
    await open({ pathname: '/result/1', state: { score: 10, stars: 1, coins: 10, newStars: 1, isBest: true, ...patch } });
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

  it('하던 판을 이어서 하고, 새로 시작하면 버린다', async () => {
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
    await press('게임 시작');
    expect(await waitFor(() => moves(15))).toBeTruthy();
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
    await user.type(input, '재밌다');
    expect(await screen.findByText('이 기기에 저장했어요. 연결되면 서버에도 저장할게요')).toBeTruthy();
    server.fail.clear();
    await press('다시 시도');
    await waitFor(() => expect(screen.queryByText(/이 기기에 저장했어요/)).toBeNull());
    expect((server.docs.get('saves/me') as unknown as Save).replayClears).toBe(1);
    expect(input.value).toBe('재밌다');
  });

  it('게스트가 별 3개를 받으면 연결을 권하고, 닫으면 다시 열어도 권하지 않는다', async () => {
    put({ stages: cleared(1), replayClears: 1 });
    const entry = { pathname: '/result/1', state: { uid: 'me', stage: 1, score: 2500, stars: 3, coins: 60, newStars: 1, isBest: true } };
    await open(entry);
    await press('다시 보지 않기');
    expect(screen.queryByText(/별 3개 기록/)).toBeNull();
    cleanup();
    await open(entry);
    expect(screen.getByRole('heading', { name: '스테이지 1 성공!' })).toBeTruthy();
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
    await press('게임 시작');
    await waitFor(() => expect((server.docs.get('saves/me') as unknown as Save).used.moves).toBe(1));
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
    await press('다시 시도');
    await waitFor(() => expect(where).toBe('/start'));
    expect(Object.keys(localStorage)).toEqual(['blockpang:v2:me:save']);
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
    expect([...new Set(server.log)].filter((x) => !/session|offer|guide/.test(x))).toEqual(['rankings/me', 'saves/me', 'blockpang:v2:me:save', 'account']);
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

  it('다시 로그인할 수 없는 게스트는 로그아웃으로 마친다', async () => {
    server.user = GUEST;
    server.fail.set('account', 'auth/requires-recent-login');
    await open('/settings');
    await remove();
    await waitFor(() => expect(where).toBe('/start'));
    expect(server.log.at(-1)).toBe('signOut');
  });
});

describe('랭킹과 상점(예시)', () => {
  beforeEach(() => { server.user = GUEST; put(); });

  it('랭킹은 예시라고 알리고, 게스트는 보기만 한다', async () => {
    await open('/ranking');
    expect(screen.getAllByText('예시').length).toBeGreaterThan(3);
    expect(screen.getByText('게스트는 보기만 할 수 있어요')).toBeTruthy();
    await press('톡톡박사 기록 메뉴');
    await press('신고하기');
    expect(screen.getByText('신고는 11단계에서 연결해요')).toBeTruthy();
  });

  it('상점은 예시 값을 보여 주고, 사기는 9단계라고 알린다', async () => {
    await open('/shop');
    await press('망치, 100코인에 사기');
    expect(screen.getByText('구매는 9단계에서 연결해요')).toBeTruthy();
    cleanup();
    await open('/shop?state=empty');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /150코인 모자라요/ }).disabled).toBe(true);
  });

  it.each(['/ranking', '/shop'])('%s의 불러오는 중, 실패, 다시 시도', async (path) => {
    await open(`${path}?state=loading`);
    expect(screen.getByRole('status').textContent).toBe('불러오는 중이에요');
    cleanup();
    await open(`${path}?state=fail`);
    expect(screen.getByRole('alert').textContent).toContain(READ_FAILED);
    await press('다시 시도');
    expect(where).toBe(path);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('빈 랭킹에서 스테이지 1로 간다', async () => {
    await open('/ranking?state=empty');
    expect(screen.getByRole('heading', { name: /아직 기록이/ })).toBeTruthy();
    await press('스테이지 1 시작하기');
    expect(where).toBe('/stage/1');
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
