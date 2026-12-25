import { createBrowserRouter, redirect } from 'react-router';
import type { RouteObject } from 'react-router';
import { FailScreen } from '../screens/FailScreen';
import { GameScreen } from '../screens/GameScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { LinkDoneScreen, LinkMergeScreen, LinkScreen } from '../screens/LinkScreens';
import { RankingScreen } from '../screens/RankingScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { ShopScreen } from '../screens/ShopScreen';
import { StartScreen } from '../screens/StartScreen';
import { SuccessScreen } from '../screens/SuccessScreen';
import { getPlayer } from './player';
import { previewState } from './preview';

// 문지기는 loader에 둔다. 화면 안에서 검사하면 저장값이 바뀐 뒤 이동이 끝나기 전에 옛 주소를 보고 되돌린다.

/** 하던 사람이 다시 오면 홈으로 보낸다. 시작 버튼이 있던 기록을 지우지 않게 하려는 것이다. */
const onlyNew = () => (getPlayer().account === 'none' || previewState() ? null : redirect('/home'));
const onlyPlayers = () => (getPlayer().account === 'none' ? redirect('/') : null);
const onlyGuests = () => (getPlayer().account === 'guest' ? null : redirect(getPlayer().account === 'none' ? '/' : '/home'));

export const routes: RouteObject[] = [
  {
    HydrateFallback: () => null,
    children: [
      { path: '/', loader: onlyNew, Component: StartScreen },
      { path: '/home', loader: onlyPlayers, Component: HomeScreen },
      { path: '/game/:stage', loader: onlyPlayers, Component: GameScreen },
      { path: '/success', loader: onlyPlayers, Component: SuccessScreen },
      { path: '/fail', loader: onlyPlayers, Component: FailScreen },
      { path: '/ranking', loader: onlyPlayers, Component: RankingScreen },
      { path: '/settings', loader: onlyPlayers, Component: SettingsScreen },
      { path: '/shop', loader: onlyPlayers, Component: ShopScreen },
      { path: '/link', loader: onlyGuests, Component: LinkScreen },
      { path: '/link/merge', loader: onlyGuests, Component: LinkMergeScreen },
      { path: '/link/done', loader: onlyPlayers, element: <LinkDoneScreen /> },
      { path: '/link/merged', loader: onlyPlayers, element: <LinkDoneScreen merged /> },
      { path: '*', loader: () => redirect('/') },
    ],
  },
];

export const createAppRouter = () => createBrowserRouter(routes);
