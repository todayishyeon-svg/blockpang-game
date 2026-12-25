import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { continueRun, getPlayer, saveRun, usePlayer } from '../app/player';
import { BLOCKS, BLOCK_NAMES, ITEMS, UI } from '../assets';
import { Button } from '../components/Button';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { Title } from '../components/parts';
import './ResultScreens.css';

/** S6 실패 */
export function FailScreen() {
  const { wallet } = usePlayer();
  // 버튼을 누르면 저장된 판이 먼저 바뀐다. 화면을 떠날 때까지는 들어올 때의 판을 보여 준다.
  const [run] = useState(() => getPlayer().run);
  const navigate = useNavigate();
  if (!run) return <Navigate to="/home" replace />;

  const keepPlaying = () => {
    if (continueRun()) navigate(`/game/${run.stage}`, { replace: true });
  };
  const leave = (to: string) => {
    saveRun(null);
    navigate(to, { replace: true });
  };

  return (
    <Frame rays={{ size: 900, top: -210, opacity: 0.3 }}>
      <img className="fail-face" src={UI.sad} alt="" />
      <Title className="fail-title" size={38} line={48} stroke={9}>아깝다, 조금만 더!</Title>
      <section aria-label="남은 목표" className="card fail-goals">
        <h2>남은 목표</h2>
        <div>
          {run.goals.filter((g) => g.count > 0).map(({ color, count }) => (
            <div key={color}><img src={BLOCKS[color]} alt={BLOCK_NAMES[color]} /><span className="jua">{count}개</span></div>
          ))}
        </div>
      </section>
      <div className="fail-actions">
        {!run.continued && (wallet.plus3 > 0 ? (
          <Button look="primary" className="fail-plus" onClick={keepPlaying}>
            <img src={ITEMS.plus3} alt="" /><span>이동 3번 더 하기<small>이동 +3 아이템 {wallet.plus3}개 있음</small></span>
          </Button>
        ) : (
          <Button look="primary" className="fail-plus" onClick={() => navigate('/shop', { state: { from: '/fail' } })}>
            <img src={ITEMS.plus3} alt="" /><span>상점에서 이동 +3 사기<small>가진 아이템이 없어요</small></span>
          </Button>
        ))}
        <p className="note">{run.continued ? '이동 +3은 이번 판에 이미 썼어요' : '이동 +3은 한 판에 1번만 쓸 수 있어요'}</p>
        <div className="fail-row">
          <Button onClick={() => leave(`/game/${run.stage}`)}>처음부터 다시 하기</Button>
          <Button onClick={() => leave('/home')}><Icon name="home" />홈</Button>
        </div>
      </div>
    </Frame>
  );
}
