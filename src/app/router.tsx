import type { RouteObject } from 'react-router';
import { createBrowserRouter } from 'react-router';
import { Splash } from '../components/Splash';
import { FailScreen } from '../screens/FailScreen';
import { GoalSheet } from '../screens/GoalSheet';
import { HomeScreen } from '../screens/HomeScreen';
import { LinkScreen } from '../screens/LinkScreen';
import { ErrorScreen, NotFoundScreen } from '../screens/MessageScreens';
import { RankingScreen } from '../screens/RankingScreen';
import { ResultScreen } from '../screens/ResultScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { ShopScreen } from '../screens/ShopScreen';
import { StartScreen } from '../screens/StartScreen';
import { PlayerGate, Root, StageGate } from './gates';

export const routes: RouteObject[] = [
  {
    Component: Root, ErrorBoundary: ErrorScreen, HydrateFallback: Splash,
    children: [
      { path: '/start', Component: StartScreen },
      {
        Component: PlayerGate,
        children: [
          { path: '/', Component: HomeScreen, children: [{ Component: StageGate, children: [{ path: 'stage/:stageId', Component: GoalSheet }] }] },
          {
            Component: StageGate,
            children: [
              // 게임은 무거워서 시작할 때 내려받는다.
              { path: '/play/:stageId', lazy: async () => ({ Component: (await import('../screens/PlayScreen')).PlayScreen }) },
              { path: '/result/:stageId', Component: ResultScreen },
              { path: '/fail/:stageId', Component: FailScreen },
            ],
          },
          { path: '/ranking', Component: RankingScreen },
          { path: '/settings', Component: SettingsScreen },
          { path: '/link', Component: LinkScreen },
          { path: '/shop', Component: ShopScreen },
        ],
      },
      { path: '*', Component: NotFoundScreen },
    ],
  },
];

export const createAppRouter = () => createBrowserRouter(routes);
