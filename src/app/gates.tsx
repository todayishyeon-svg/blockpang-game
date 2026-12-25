import { useEffect } from 'react';
import { Navigate, Outlet, useLocation, useNavigation, useParams } from 'react-router';
import { Button } from '../components/Button';
import { useNoticeParts } from '../components/SaveNotice';
import { Splash } from '../components/Splash';
import { watchAuth } from '../services/auth';
import { watchLink } from '../services/link';
import { loadSave } from '../services/save';
import type { GameContext, StageContext } from './hooks';
import { useAuth, useGame, useSave } from './hooks';
import { isOpen, parseStageId } from './progress';

/** 모든 화면의 바깥. 로그인 상태를 듣고, 다음 화면을 내려받는 동안 알려 준다. */
export function Root() {
  useEffect(() => {
    const offs = [watchLink(), watchAuth()];
    return () => offs.forEach((off) => off());
  }, []);
  const loading = useNavigation().state === 'loading';
  return <><Outlet />{loading && <div role="status" className="route-loading">불러오는 중이에요</div>}</>;
}

/** 로그인과 세이브가 준비된 뒤에만 안쪽 화면을 그린다. */
export function PlayerGate() {
  const { status, user, left, notice: slow } = useAuth();
  const { save, notice } = useSave();
  const parts = useNoticeParts(notice);
  const { pathname, search } = useLocation();
  const uid = user?.uid;
  useEffect(() => (uid === undefined ? undefined : loadSave(uid).stop), [uid]);

  if (status === 'checking') return <Splash failed={slow?.message}><Button look="primary" onClick={() => window.location.reload()}>다시 시도</Button></Splash>;
  if (!user) return <Navigate to={left || pathname === '/' ? '/start' : `/start?next=${encodeURIComponent(pathname + search)}`} replace />;
  if (!save) return <Splash failed={parts?.message}>{parts?.button}</Splash>;
  return <Outlet context={{ ...user, save } satisfies GameContext} />;
}

/** 주소의 스테이지 번호를 확인한다. */
export function StageGate() {
  const game = useGame();
  const stageId = parseStageId(useParams().stageId);
  if (stageId === null) return <Navigate to="/" replace />;
  if (!isOpen(game.save, stageId)) return <Navigate to="/" replace state={{ locked: true }} />;
  return <Outlet context={{ ...game, stageId } satisfies StageContext} />;
}
