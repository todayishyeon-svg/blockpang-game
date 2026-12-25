import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useStage } from '../app/hooks';
import type { RunSummary } from '../app/run';
import { dropRun, isFirstRun, keepRun, openRun } from '../app/run';
import { ITEMS } from '../assets';
import { Button, IconButton } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { CoinAmount, Title, formatNumber } from '../components/parts';
import type { GameStart, Hud, Item, Turn } from '../game/bus';
import { bus } from '../game/bus';
import { GameCanvas } from '../game/GameCanvas';
import { goalLeft } from '../game/rules';
import { localGuideSeen, localSettings } from '../services/local';
import { coinsOf } from '../services/save';
import { goalItems } from './goals';
import './PlayScreen.css';

const ITEM_NAMES = { hammer: '망치', shuffle: '섞기' };
const LOW_MOVES = 5;

/** S4 게임. 이 스테이지에서 하던 판이 있으면 이어서 한다. */
export function PlayScreen() {
  const { stageId } = useStage();
  return <Play key={stageId} />;
}

function Play() {
  const { uid, stageId, save } = useStage();
  const navigate = useNavigate();
  const [opened] = useState(() => openRun(uid, stageId));
  const run = useRef(opened);
  const summary = useRef<RunSummary | null>(null);
  const [hud, setHud] = useState<Hud>(() => ({ score: opened.game.score, moves: opened.game.moves, left: goalLeft(opened.game) }));
  const [used, setUsed] = useState(opened.used);
  const [guide, setGuide] = useState(() => isFirstRun(uid, stageId, save) && opened.game.moves === opened.game.stage.moves);
  const [armed, setArmed] = useState(false);
  const [open, setOpen] = useState<'pause' | Item | null>(null);

  const paused = open !== null;
  const start = useCallback((): GameStart => ({
    game: run.current.game, used: run.current.used, guide, sounds: localSettings.read() ?? { bgm: true, sfx: true, vibration: true },
  }), [guide]);
  useEffect(() => { bus.emit(paused ? 'game:pause' : 'game:resume'); }, [paused]);

  // 이미 진 판으로 들어왔을 때만 보낸다. 여기서 끝난 판의 이동은 onFailed가 맡는다.
  if (opened.game.status === 'lost') return <Navigate to={`/fail/${stageId}`} replace />;

  const onTurn = ({ game, used: nowUsed }: Turn) => {
    run.current = { ...run.current, game, used: nowUsed };
    summary.current = keepRun(uid, run.current);
    if (guide) localGuideSeen(uid).write(true);
    setGuide(false);
    setArmed(false);
    // 끝난 판의 아이템은 세이브에 이미 반영됐다. 여기서 또 빼지 않는다.
    setUsed(game.status === 'playing' ? nowUsed : { hammer: 0, shuffle: 0 });
  };
  const restart = () => {
    dropRun(uid);
    run.current = openRun(uid, stageId);
    setUsed(run.current.used);
    setArmed(false);
    bus.emit('game:start', start());
    setOpen(null);
  };
  const giveUp = () => {
    dropRun(uid);
    navigate('/', { replace: true });
  };
  const owned = (item: Item) => Math.max(0, save.bought[item] - save.used[item] - used[item]);
  const pickItem = (item: Item) => {
    if (owned(item) < 1) return setOpen(item);
    if (item === 'hammer') setArmed(!armed);
    bus.emit('game:use-item', item);
  };

  const goals = goalItems(hud.left);
  return (
    <Frame rays={{ size: 900, top: -50, opacity: 0.4 }}>
      <header className="play-header">
        <IconButton icon="pause" aria-label="일시정지" onClick={() => setOpen('pause')} />
        <Title size={27} line={32} stroke={4.5}>스테이지 {stageId}</Title>
        <div className="play-score"><span>점수</span><b className="jua">{formatNumber(hud.score)}</b></div>
      </header>

      <section aria-label="목표" className="card play-goals" data-many={goals.length > 2 || undefined}>
        {goals.map(({ key, picture, name, count }) => (
          <div key={key} className={picture ? 'play-goal' : 'play-goal word'}>
            {picture ? <img src={picture} alt={name} /> : <span>{name}</span>}
            {count > 0 ? <span className="jua">{formatNumber(count)}</span> : <span role="img" aria-label="완료" className="play-done"><Icon name="check" size={24} stroke={4} /></span>}
          </div>
        ))}
        <div className={hud.moves <= LOW_MOVES ? 'play-moves low' : 'play-moves'}><strong>남은 이동</strong><b className="jua">{hud.moves}</b></div>
      </section>

      <GameCanvas
        onReady={start} onHud={setHud} onTurn={onTurn}
        onCleared={() => navigate(`/result/${stageId}`, { replace: true, state: summary.current })}
        onFailed={() => navigate(`/fail/${stageId}`, { replace: true })}
      />

      <div role="group" aria-label="아이템" className="play-items">
        <Button className={armed ? 'armed' : ''} aria-label={armed ? '망치 쓰기 취소' : `망치, ${owned('hammer')}개 남음`} onClick={() => pickItem('hammer')}>
          <img src={ITEMS.hammer} alt="" /><span>{armed ? '취소' : ITEM_NAMES.hammer}</span><span className="play-count">{owned('hammer')}</span>
        </Button>
        <Button aria-label={`섞기, ${owned('shuffle')}개 남음`} onClick={() => pickItem('shuffle')}>
          <img src={ITEMS.shuffle} alt="" /><span>{ITEM_NAMES.shuffle}</span><span className="play-count">{owned('shuffle')}</span>
        </Button>
      </div>

      <div aria-live="polite" className="play-message">
        {guide && !armed && <span>옆 블록과 자리를 바꿔<br />같은 블록 3개를 맞춰 보세요</span>}
        {armed && <span>지울 블록을 하나 고르세요<br />이동 횟수는 그대로예요</span>}
      </div>

      {open === 'pause' && (
        <Dialog label="일시정지" onClose={() => setOpen(null)}>
          <h2 className="play-dialog-title">잠깐 쉬는 중</h2>
          <div className="dialog-actions">
            <Button look="primary" onClick={() => setOpen(null)}>계속하기</Button>
            <Button onClick={restart}>처음부터 다시 하기</Button>
            <Button onClick={() => navigate('/', { replace: true })}>저장하고 홈으로</Button>
            <Button look="text" onClick={giveUp}>이 판 포기하기</Button>
          </div>
        </Dialog>
      )}
      {(open === 'hammer' || open === 'shuffle') && (
        <Dialog label="아이템 없음" onClose={() => setOpen(null)}>
          <div className="dialog-picture play-dialog-item"><img src={ITEMS[open]} alt="" width={92} height={92} /></div>
          <h2>남은 {ITEM_NAMES[open]}{open === 'hammer' ? '가' : ' 아이템이'} 없어요</h2>
          <p className="play-dialog-coins">지금 가진 코인 <CoinAmount coins={coinsOf(save)} size={24} /></p>
          <div className="dialog-actions">
            <Button look="primary" onClick={() => navigate('/shop', { state: { from: `/play/${stageId}` } })}>상점으로 가기</Button>
            <Button onClick={() => setOpen(null)}>계속하기</Button>
          </div>
        </Dialog>
      )}
    </Frame>
  );
}
