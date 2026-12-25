import type { ReactNode } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useStage } from '../app/hooks';
import { beginRun, checkEntry, closeRun, dropRun, isFirstRun, isMine, keepRun, openRun, restartRun } from '../app/run';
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
import { localGuideSeen, localSession, localSettings } from '../services/local';
import { coinsOf } from '../services/save';
import { goalItems } from './goals';
import './PlayScreen.css';

const ITEM_NAMES = { hammer: '망치', shuffle: '섞기' };
const LOW_MOVES = 5;

/** S4 게임. 이 스테이지에서 하던 판이 있으면 이어서 한다. */
export function PlayScreen() {
  const { stageId } = useStage();
  const [visit, setVisit] = useState(0);
  return <Gate key={`${stageId}-${visit}`} onReload={() => setVisit(visit + 1)} />;
}

/** 저장된 판을 먼저 살핀다. 끝난 판이면 결과로 보내고, 버려야 하는 판이 있으면 묻는다. */
function Gate({ onReload }: { onReload: () => void }) {
  const { uid, stageId } = useStage();
  const navigate = useNavigate();
  const [entry, setEntry] = useState(() => checkEntry(uid, stageId));
  const { kind } = entry;
  useEffect(() => { if (kind === 'damaged') closeRun(uid); }, [kind, uid]);

  if (kind === 'cleared') return <Navigate to={`/result/${stageId}`} replace />;
  if (kind === 'failed') return <Navigate to={`/fail/${stageId}`} replace />;
  if (entry.kind === 'ready') return <Play onReload={onReload} />;
  const goHome = () => navigate('/', { replace: true });
  const startNew = () => setEntry({ kind: 'ready' });
  if (entry.kind !== 'other') {
    return (
      <Ask label="하던 판을 불러오지 못함" title="하던 판을 불러오지 못했어요" text="새로 시작해 주세요" onClose={goHome}>
        <Button look="primary" onClick={startNew}>새로 시작하기</Button>
        <Button onClick={goHome}>홈으로</Button>
      </Ask>
    );
  }
  return (
    <Ask label="다른 스테이지의 하던 판" title="하던 판이 있어요" text={<>스테이지 {entry.stage}, 이동 {entry.moves}번 남음<br />새로 시작하면 그 판은 사라져요</>} onClose={goHome}>
      <Button look="primary" onClick={() => navigate(`/play/${entry.stage}`, { replace: true })}>하던 판 이어서 하기</Button>
      <Button onClick={startNew}>스테이지 {stageId} 새로 시작하기</Button>
      <Button onClick={goHome}>홈으로</Button>
    </Ask>
  );
}

interface AskProps { label: string; title: string; text: ReactNode; onClose: () => void; children: ReactNode }
function Ask({ label, title, text, onClose, children }: AskProps) {
  return (
    <Frame rays={{ size: 900, top: -50, opacity: 0.4 }}>
      <Dialog label={label} onClose={onClose}>
        <h2>{title}</h2>
        <p className="play-dialog-text">{text}</p>
        <div className="dialog-actions">{children}</div>
      </Dialog>
    </Frame>
  );
}

function Play({ onReload }: { onReload: () => void }) {
  const { uid, stageId, save } = useStage();
  const navigate = useNavigate();
  const [opened] = useState(() => openRun(uid, stageId));
  const run = useRef(opened);
  const [hud, setHud] = useState<Hud>(() => ({ score: opened.game.score, moves: opened.game.moves, left: goalLeft(opened.game) }));
  const [used, setUsed] = useState(opened.used);
  const [guide, setGuide] = useState(() => isFirstRun(uid, stageId, save) && opened.game.moves === opened.game.stage.moves);
  const [armed, setArmed] = useState(false);
  const [open, setOpen] = useState<'pause' | 'elsewhere' | Item | null>(null);

  const paused = open !== null;
  const start = useCallback((): GameStart => ({
    game: run.current.game, used: run.current.used, guide, sounds: localSettings.read() ?? { bgm: true, sfx: true, vibration: true },
  }), [guide]);
  useEffect(() => { bus.emit(paused ? 'game:pause' : 'game:resume'); }, [paused]);

  useEffect(() => { run.current = beginRun(uid, run.current); }, [uid]);
  // 다른 탭이 판을 바꾸면 멈춘다. 끝난 판은 결과 화면으로 가는 중이라 그대로 둔다.
  useEffect(() => localSession(uid).watch(() => {
    if (run.current.status === 'playing' && !isMine(uid, run.current)) setOpen('elsewhere');
  }), [uid]);

  const onTurn = ({ game, used: nowUsed }: Turn) => {
    const kept = keepRun(uid, { ...run.current, game, used: nowUsed });
    if (!kept) return setOpen('elsewhere');
    run.current = kept;
    if (guide) localGuideSeen(uid).write(true);
    setGuide(false);
    setArmed(false);
    // 끝난 판의 아이템은 세이브에 이미 반영됐다. 여기서 또 빼지 않는다.
    setUsed(game.status === 'playing' ? nowUsed : { hammer: 0, shuffle: 0 });
  };
  const restart = () => {
    run.current = restartRun(uid, stageId);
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
        onCleared={() => navigate(`/result/${stageId}`, { replace: true })}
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
      {open === 'elsewhere' && (
        <Dialog label="다른 창에서 게임 중">
          <h2>다른 창에서 게임을 하고 있어요</h2>
          <p className="play-dialog-text">여기서 이어하면 마지막으로 저장된 곳부터 시작해요</p>
          <div className="dialog-actions">
            <Button look="primary" onClick={onReload}>여기서 이어하기</Button>
            <Button onClick={() => navigate('/', { replace: true })}>홈으로</Button>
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
