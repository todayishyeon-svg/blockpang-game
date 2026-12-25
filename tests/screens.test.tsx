// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EnvError } from '../src/app/EnvError';
import { routes } from '../src/app/router';
import { finishStage, getPlayer, reloadPlayer, saveRun, startAsGuest, startWithGoogle, summaryOf } from '../src/app/player';
import { fitFrame } from '../src/components/Frame';
import { GameSession } from '../src/game/session';

const user = userEvent.setup();
let where = '';
const open = async (path: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const track = () => { where = router.state.location.pathname + router.state.location.search; };
  router.subscribe(track);
  render(<RouterProvider router={router} useTransitions={false} />);
  await waitFor(() => expect(router.state.initialized && router.state.navigation.state === 'idle').toBe(true));
  await screen.findByRole('main');
  track();
};
const press = (name: string | RegExp, role = 'button') => user.click(screen.getByRole(role, { name }));

const events = { onItemUsed() {}, onTurnEnd() {}, onWin() {}, onAutoShuffle() {} };
const runOf = (stage: number, moves: number) => ({ ...new GameSession({ stage, events }).toRun(), moves });

beforeEach(() => {
  localStorage.clear();
  reloadPlayer();
});
afterEach(cleanup);

describe('시작과 홈', () => {
  it('게스트로 시작하면 스테이지 1만 열린 홈이 나온다', async () => {
    await open('/');
    await press('게스트로 시작');
    expect(where).toBe('/home');
    expect(screen.getByRole('link', { name: '상점, 가진 코인 200개' })).toBeTruthy();
    await press('스테이지 2, 잠김');
    expect(screen.getByText('앞 스테이지를 먼저 깨 주세요')).toBeTruthy();
    await press('스테이지 1, 지금 도전할 차례');
    expect(screen.getByRole('dialog', { name: '스테이지 목표' })).toBeTruthy();
    await press('게임 시작');
    expect(where).toBe('/game/1');
    expect(screen.getByText(/같은 블록 3개를 맞춰 보세요/)).toBeTruthy();
  });

  it('Google로 계속하면 연결 완료를 거쳐 예시 기록이 보인다', async () => {
    await open('/');
    await press('Google로 계속하기');
    expect(where).toBe('/link/done');
    await press('게임하러 가기');
    expect(screen.getByText('128,400')).toBeTruthy();
    expect(screen.getByRole('button', { name: '스테이지 7' })).toBeTruthy();
  });

  it('하던 사람은 시작 화면 대신 홈으로 가고, 기록이 없으면 시작 화면으로 간다', async () => {
    await open('/home');
    expect(where).toBe('/');
    cleanup();
    startAsGuest();
    await open('/');
    expect(where).toBe('/home');
  });

  it('목표 안내는 Esc로 닫힌다', async () => {
    startWithGoogle();
    await open('/home?goal=3');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(where).toBe('/home');
  });

  it('하던 판을 이어서 한다', async () => {
    startWithGoogle();
    saveRun(runOf(7, 12));
    await open('/home');
    expect(screen.getByText('스테이지 7, 이동 12번 남음')).toBeTruthy();
    await press('이어하기');
    expect(where).toBe('/game/7');
    expect(screen.getByText('12')).toBeTruthy();
  });
});

describe('게임', () => {
  it('잠긴 스테이지 주소는 홈으로 돌려보낸다', async () => {
    startAsGuest();
    await open('/game/5');
    expect(where).toBe('/home');
  });

  it('아이템이 없으면 상점을 권하고 판을 저장한다', async () => {
    startAsGuest();
    await open('/game/1');
    await press('망치, 0개 남음');
    await press('상점으로 가기');
    expect(where).toBe('/shop');
    expect(getPlayer().run?.stage).toBe(1);
  });

  it('포기한 판에 이동 +3을 한 번 쓸 수 있다', async () => {
    startWithGoogle();
    await open('/game/7');
    await press('일시정지');
    await press('이 판 포기하기');
    expect(where).toBe('/fail');
    await press(/이동 3번 더 하기/);
    expect(where).toBe('/game/7');
    expect(getPlayer().wallet.plus3).toBe(0);
    expect(getPlayer().run).toMatchObject({ moves: 23, continued: true });
    await press('일시정지');
    await press('이 판 포기하기');
    expect(screen.getByText('이동 +3은 이번 판에 이미 썼어요')).toBeTruthy();
    await press('처음부터 다시 하기');
    expect(where).toBe('/game/7');
    expect(screen.getByText('20')).toBeTruthy();
  });

  it('실패 화면에서 상점에 다녀와도 그 판으로 돌아온다', async () => {
    startAsGuest();
    saveRun(runOf(1, 0));
    await open('/fail');
    await press(/상점에서 이동 \+3 사기/);
    await press('이동 +3, 150코인에 사기');
    await press('돌아가기');
    expect(where).toBe('/fail');
    expect(screen.getByText('이동 +3 아이템 1개 있음')).toBeTruthy();
    await press('홈');
    expect(where).toBe('/home');
    expect(getPlayer().run).toBeNull();
  });
});

describe('결과와 기록', () => {
  it('성공하면 새 별과 코인을 한 번만 준다', () => {
    startAsGuest();
    finishStage({ ...runOf(1, 9), score: 5000 });
    expect(getPlayer()).toMatchObject({ unlocked: 2, wallet: { coins: 360 }, result: { stars: 3, newStars: 3, coins: 160, isBest: true } });
    finishStage({ ...runOf(1, 1), score: 900 });
    expect(getPlayer()).toMatchObject({ wallet: { coins: 370 }, result: { stars: 1, newStars: 0, coins: 10, isBest: false } });
    expect(getPlayer().stages[0]).toEqual({ stars: 3, best: 5000 });
  });

  it('게스트가 별 3개를 받으면 연결을 권하고, 닫으면 다시 권하지 않는다', async () => {
    startAsGuest();
    finishStage({ ...runOf(1, 9), score: 5000 });
    await open('/success');
    await user.type(screen.getByLabelText(/한 줄 소감/), '가'.repeat(25));
    expect(screen.getByText('20/20')).toBeTruthy();
    await press('다시 보지 않기');
    expect(screen.queryByText('Google 계정에 연결')).toBeNull();
    await press('다음 스테이지');
    expect(where).toBe('/home?goal=2');
    expect(getPlayer().comment).toBe('가'.repeat(20));
  });

  it('계정을 합치면 스테이지마다 더 좋은 기록이 남는다', async () => {
    startAsGuest();
    finishStage({ ...runOf(1, 9), score: 99999 });
    await open('/settings');
    await press('연결하기');
    await press('Google 계정에 연결');
    await press('두 기록 합치기');
    expect(where).toBe('/link/merged');
    expect(getPlayer()).toMatchObject({ account: 'google', unlocked: 7 });
    expect(summaryOf(getPlayer())).toEqual({ total: 128400 - 9800 + 99999, stars: 16, cleared: 6 });
  });
});

describe('랭킹, 설정, 상점', () => {
  it('게스트에게는 연결을, 계정에는 내 순위를 보여 준다', async () => {
    startAsGuest();
    await open('/ranking');
    expect(screen.getByText('게스트는 보기만 할 수 있어요')).toBeTruthy();
    await press('톡톡박사 기록 메뉴');
    await press('신고하기');
    expect(screen.getByText('신고했어요. 확인하고 처리할게요')).toBeTruthy();
    cleanup();
    startWithGoogle();
    await open('/ranking');
    expect(screen.getByText('내 순위 27위')).toBeTruthy();
  });

  it('닉네임은 2자부터 저장된다', async () => {
    startWithGoogle();
    await open('/settings');
    const input = screen.getByLabelText('닉네임');
    await user.clear(input);
    await user.type(input, '콩{Enter}');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(getPlayer().nickname).toBe('블록4821');
    await user.type(input, '이{Enter}');
    expect(getPlayer().nickname).toBe('콩이');
  });

  it('스위치 설정과 기록은 새로고침해도 남는다', async () => {
    startWithGoogle();
    await open('/settings');
    await press('배경음', 'switch');
    reloadPlayer();
    expect(getPlayer().settings.bgm).toBe(false);
    expect(getPlayer().unlocked).toBe(7);
  });

  it('기록을 지우면 빈 랭킹으로 가고 계정은 남는다', async () => {
    startWithGoogle();
    await open('/settings');
    await press(/^기록 삭제/);
    await user.click(screen.getAllByRole('button', { name: '기록 삭제' }).at(-1)!);
    expect(screen.getByRole('heading', { name: /아직 기록한 데이터가/ })).toBeTruthy();
    expect(getPlayer()).toMatchObject({ account: 'google', unlocked: 1, wallet: { coins: 200 } });
  });

  it('게스트 로그아웃은 한 번 더 묻는다', async () => {
    startAsGuest();
    await open('/settings');
    await press('로그아웃');
    expect(where).toBe('/settings');
    await press('기록을 버리고 로그아웃');
    await waitFor(() => expect(where).toBe('/'));
  });

  it('코인이 모자라면 살 수 없다', async () => {
    startAsGuest();
    await open('/shop');
    await press('이동 +3, 150코인에 사기');
    expect(getPlayer().wallet).toEqual({ coins: 50, hammer: 0, shuffle: 0, plus3: 1 });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /50코인 모자라요/ }).disabled).toBe(true);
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
