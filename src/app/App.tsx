import type { ReactNode } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router';
import { FailScreen } from '../screens/FailScreen';
import { GameScreen } from '../screens/GameScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { LinkDoneScreen, LinkMergeScreen, LinkScreen } from '../screens/LinkScreens';
import { RankingScreen } from '../screens/RankingScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { ShopScreen } from '../screens/ShopScreen';
import { StartScreen } from '../screens/StartScreen';
import { SuccessScreen } from '../screens/SuccessScreen';
import { usePlayer } from './player';
import { previewState } from './preview';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<OnlyNew><StartScreen /></OnlyNew>} />
      <Route element={<OnlyPlayers />}>
        <Route path="/home" element={<HomeScreen />} />
        <Route path="/game/:stage" element={<GameScreen />} />
        <Route path="/success" element={<SuccessScreen />} />
        <Route path="/fail" element={<FailScreen />} />
        <Route path="/ranking" element={<RankingScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route path="/shop" element={<ShopScreen />} />
        <Route path="/link" element={<OnlyGuests><LinkScreen /></OnlyGuests>} />
        <Route path="/link/merge" element={<OnlyGuests><LinkMergeScreen /></OnlyGuests>} />
        <Route path="/link/done" element={<LinkDoneScreen />} />
        <Route path="/link/merged" element={<LinkDoneScreen merged />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

/** 하던 사람이 다시 오면 홈으로 보낸다. 시작 버튼이 있던 기록을 지우지 않게 하려는 것이다. */
function OnlyNew({ children }: { children: ReactNode }) {
  const { account } = usePlayer();
  return account === 'none' || previewState() ? children : <Navigate to="/home" replace />;
}

function OnlyPlayers() {
  return usePlayer().account === 'none' ? <Navigate to="/" replace /> : <Outlet />;
}

function OnlyGuests({ children }: { children: ReactNode }) {
  return usePlayer().account === 'guest' ? children : <Navigate to="/home" replace />;
}
