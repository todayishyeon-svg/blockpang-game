import { useEffect, useState, useSyncExternalStore } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { finishStage, getPlayer, saveRun, spendItem, usePlayer } from '../app/player';
import { BLOCKS, BLOCK_NAMES, ITEMS, UI } from '../assets';
import { Button, IconButton } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { Title, formatNumber } from '../components/parts';
import { useToast } from '../components/Toast';
import { Board } from '../game/Board';
import { GameSession } from '../game/session';
import './GameScreen.css';

/** S4 게임. 저장된 판이 이 스테이지의 것이면 이어서 한다. */
export function GameScreen() {
  const stage = Number(useParams().stage);
  const { unlocked, run } = usePlayer();
  // 처음 들어올 때만 막는다. 판이 끝난 뒤의 이동은 결과 창의 버튼이 맡는다.
  const [entry] = useState(() => {
    if (!Number.isInteger(stage) || stage < 1 || stage > unlocked) return '/home';
    return run?.stage === stage && run.moves <= 0 ? '/fail' : null;
  });
  return entry ? <Navigate to={entry} replace /> : <Game key={stage} stage={stage} />;
}

type Item = 'hammer' | 'shuffle';
const ITEM_NAMES = { hammer: '망치', shuffle: '섞기' };

function Game({ stage }: { stage: number }) {
  const navigate = useNavigate();
  const { wallet } = usePlayer();
  const { toast, showToast } = useToast();
  const [paused, setPaused] = useState(false);
  const [missing, setMissing] = useState<Item | null>(null);
  const [session] = useState(() => {
    const { run, stages } = getPlayer();
    const saved = run?.stage === stage ? run : null;
    return new GameSession({
      stage, run: saved, tutorial: stage === 1 && !saved && stages[0].stars === 0,
      events: { onItemUsed: spendItem, onTurnEnd: saveRun, onWin: finishStage, onAutoShuffle: () => showToast('판을 새로 섞었어요') },
    });
  });
  const view = useSyncExternalStore(session.subscribe, session.getView);

  useEffect(() => {
    session.start();
    return () => session.stop();
  }, [session]);
  const covered = paused || missing !== null;
  useEffect(() => session.setPaused(covered), [session, covered]);

  const { moves, score, goals, combo, tutorial, hammerArmed, status } = view;
  const saveAndGo = (to: string) => {
    saveRun(session.toRun());
    navigate(to, { replace: true });
  };
  const pause = () => {
    if (session.isBusy) return;
    saveRun(session.toRun());
    setPaused(true);
  };
  const restart = () => {
    saveRun(null);
    session.restart();
    setPaused(false);
  };
  const pickItem = (item: Item) => {
    if (session.isBusy) return;
    if (wallet[item] < 1) setMissing(item);
    else if (item === 'hammer') session.toggleHammer();
    else void session.shuffle();
  };

  return (
    <Frame rays={{ size: 900, top: -50, opacity: 0.4 }}>
      <header className="game-header">
        <IconButton icon="pause" aria-label="일시정지" onClick={pause} />
        <Title size={27} line={32} stroke={4.5}>스테이지 {stage}</Title>
        <div className="game-score"><span>점수</span><b className="jua">{formatNumber(score)}</b></div>
      </header>

      <section aria-label="목표" className="card game-goals">
        {goals.map(({ color, count }) => (
          <div key={color} className="game-goal">
            <img src={BLOCKS[color]} alt={BLOCK_NAMES[color]} />
            {count > 0 ? <span className="jua">{count}</span> : <span role="img" aria-label="완료" className="game-done"><Icon name="check" size={26} stroke={4} /></span>}
          </div>
        ))}
        <div className={moves <= 5 ? 'game-moves low' : 'game-moves'}><strong>남은 이동</strong><b className="jua">{moves}</b></div>
      </section>

      <div className="game-board"><Board view={view} session={session} /></div>

      <div role="group" aria-label="아이템" className="game-items">
        <Button className={hammerArmed ? 'armed' : ''} aria-label={hammerArmed ? '망치 쓰기 취소' : `망치, ${wallet.hammer}개 남음`} onClick={() => pickItem('hammer')}>
          <img src={ITEMS.hammer} alt="" /><span>{hammerArmed ? '취소' : '망치'}</span><span className="game-count">{wallet.hammer}</span>
        </Button>
        <Button aria-label={`섞기, ${wallet.shuffle}개 남음`} onClick={() => pickItem('shuffle')}>
          <img src={ITEMS.shuffle} alt="" /><span>섞기</span><span className="game-count">{wallet.shuffle}</span>
        </Button>
      </div>

      <img className={combo ? 'game-friend left cheer' : 'game-friend left'} src={BLOCKS[0]} alt="" />
      <img className={combo ? 'game-friend right cheer' : 'game-friend right'} src={BLOCKS[1]} alt="" />
      <div aria-live="polite" className="game-message">
        {combo > 1 && <span className="title game-combo">{combo}연쇄</span>}
        {tutorial && <span className="game-tip">옆 블록과 자리를 바꿔<br />같은 블록 3개를 맞춰 보세요</span>}
        {hammerArmed && <span className="game-tip">지울 블록을 하나 고르세요.<br />이동 횟수는 그대로예요</span>}
      </div>

      {paused && (
        <Dialog label="일시정지" onClose={() => setPaused(false)}>
          <h2 className="pause-title">잠깐 쉬는 중</h2>
          <div className="dialog-actions">
            <Button look="primary" onClick={() => setPaused(false)}>계속하기</Button>
            <Button onClick={restart}>처음부터 다시 하기</Button>
            <Button onClick={() => saveAndGo('/home')}>저장하고 홈으로</Button>
            <Button look="text" onClick={() => saveAndGo('/fail')}>이 판 포기하기</Button>
          </div>
        </Dialog>
      )}
      {missing && (
        <Dialog label="아이템 없음" onClose={() => setMissing(null)}>
          <div className="dialog-picture item"><img src={ITEMS[missing]} alt="" width={92} height={92} /></div>
          <h2 className="item-title">남은 {ITEM_NAMES[missing]}가 없어요</h2>
          <p className="dialog-text">지금 코인은 {wallet.coins}개예요.<br />하던 판은 저장해 둘게요.</p>
          <div className="dialog-actions">
            <Button look="primary" onClick={() => saveAndGo('/shop')}>상점으로 가기</Button>
            <Button onClick={() => setMissing(null)}>계속하기</Button>
          </div>
        </Dialog>
      )}
      {status === 'won' && (
        <Dialog label="성공">
          <img className="win-burst" src={UI.logoBurst} alt="" />
          <div className="dialog-picture item"><img src={UI.star} alt="" width={96} height={96} /></div>
          <h2 className="win-title">목표를 다 모았어요!</h2>
          <p className="dialog-text">{formatNumber(score)}점, 이동 {moves}번 남음</p>
          <div className="dialog-actions"><Button look="primary" onClick={() => navigate('/success', { replace: true })}>결과 보기</Button></div>
        </Dialog>
      )}
      {status === 'lost' && (
        <Dialog label="이동 부족">
          <div className="dialog-picture sad"><img src={UI.sad} alt="" width={84} height={84} /></div>
          <h2 className="lose-title">이동 횟수를 다 썼어요</h2>
          <div className="dialog-actions"><Button look="primary" onClick={() => navigate('/fail', { replace: true })}>다음</Button></div>
        </Dialog>
      )}
      {toast}
    </Frame>
  );
}
