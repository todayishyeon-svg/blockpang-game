import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useStage } from '../app/hooks';
import { closeRun, continueRun, readRun } from '../app/run';
import { ITEMS, UI } from '../assets';
import { Button } from '../components/Button';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { Title } from '../components/parts';
import { SaveNotice } from '../components/SaveNotice';
import { goalLeft } from '../game/rules';
import { GoalBlocks, goalItems } from './goals';
import './HomeScreen.css';
import './ResultScreens.css';

/** S6 실패 */
export function FailScreen() {
  const { uid, stageId, save } = useStage();
  // 버튼을 누르면 저장된 판이 먼저 바뀐다. 화면을 떠날 때까지는 들어올 때의 판을 보여 준다.
  const [game] = useState(() => readRun(uid)?.game);
  const navigate = useNavigate();
  if (game?.status !== 'lost' || game.stage.id !== stageId) return <Navigate to="/" replace />;

  const owned = save.bought.moves - save.used.moves;
  const play = `/play/${stageId}`;
  const keepPlaying = () => {
    // 다른 탭이 먼저 이어 갔으면 바뀌는 것이 없고, 게임 화면이 그 판을 연다.
    continueRun(uid);
    navigate(play, { replace: true });
  };
  const leave = (to: string) => {
    closeRun(uid);
    navigate(to, { replace: true });
  };

  return (
    <Frame rays={{ size: 900, top: -210, opacity: 0.3 }}>
      <img className="fail-face" src={UI.sad} alt="" />
      <Title className="fail-title" size={38} line={48} stroke={9}>아깝다, 조금만 더!</Title>
      <section aria-label="남은 목표" className="card fail-goals">
        <h2>남은 목표</h2>
        <div><GoalBlocks items={goalItems(goalLeft(game)).filter(({ count }) => count > 0)} /></div>
      </section>
      <SaveNotice className="fail-notice" />
      <div className="fail-actions">
        {!game.movesAdded && (owned > 0 ? (
          <Button look="primary" className="fail-plus" onClick={keepPlaying}>
            <img src={ITEMS.moves} alt="" /><span>이동 3번 더 하기<small>이동 +3 아이템 {owned}개 있음</small></span>
          </Button>
        ) : (
          <Button look="primary" className="fail-plus" onClick={() => navigate('/shop', { state: { from: `/fail/${stageId}` } })}>
            <img src={ITEMS.moves} alt="" /><span>상점에서 이동 +3 사기<small>가진 아이템이 없어요</small></span>
          </Button>
        ))}
        <p className="note">{game.movesAdded ? '이동 +3은 이번 판에 이미 썼어요' : '이동 +3은 한 판에 1번만 쓸 수 있어요'}</p>
        <div className="fail-row">
          <Button onClick={() => leave(play)}>처음부터 다시 하기</Button>
          <Button onClick={() => leave('/')}><Icon name="home" />홈</Button>
        </div>
      </div>
    </Frame>
  );
}
