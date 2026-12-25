import type { CSSProperties } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { StageRecord } from '../app/player';
import { saveRun, summaryOf, usePlayer } from '../app/player';
import { previewState } from '../app/preview';
import { PLATES, UI } from '../assets';
import { Button, TileLink } from '../components/Button';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { CoinAmount, formatNumber } from '../components/parts';
import { useToast } from '../components/Toast';
import { LAST_STAGE } from '../game/stages';
import { GoalSheet } from './GoalSheet';
import './HomeScreen.css';

const NOTICES: Record<string, string> = {
  saving: '이 기기에 저장했어요. 연결되면 서버에도 저장할게요',
  busy: '지금 이용자가 많아요. 기록은 이 기기에 저장했어요',
  auth: '로그인이 풀렸어요. 다시 로그인해 주세요',
  read: '기록을 불러오지 못했어요. 다시 시도해 주세요',
};
const NOTICE_ACTIONS: Record<string, string> = { auth: '로그인', read: '다시 시도' };

const YELLOW = 4;
const NODE_CENTERS = [[68, 436], [187, 452], [306, 436], [306, 316], [187, 332], [68, 316], [68, 190], [187, 206], [306, 190], [187, 72]];
const ROAD = 'M68 436C88 439 147 452 187 452C227 452 280 449 306 436C332 423 346 396 346 376C346 356 332 323 306 316C280 309 227 332 187 332C147 332 94 329 68 316C42 303 28 275 28 254C28 233 42 198 68 190C94 182 147 206 187 206C227 206 289 208 306 190C323 172 310 116 290 96C270 76 204 76 187 72';

/** S2 홈. 주소의 ?goal=번호로 S3 목표 안내를 연다. */
export function HomeScreen() {
  const player = usePlayer();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { toast, showToast } = useToast();
  const [shaking, setShaking] = useState(0);
  const { total, stars } = summaryOf(player);
  const { unlocked, wallet } = player;

  const goal = Number(params.get('goal'));
  const sheetOpen = Number.isInteger(goal) && goal >= 1 && goal <= unlocked;
  const run = player.run && player.run.moves > 0 && !sheetOpen ? player.run : null;
  const state = previewState() ?? '';
  const guest = player.account === 'guest';

  const openGoal = (stage: number) => setParams({ goal: String(stage) });
  const tapStage = (stage: number) => {
    if (stage <= unlocked) openGoal(stage);
    else {
      setShaking(stage);
      showToast('앞 스테이지를 먼저 깨 주세요');
    }
  };
  const startGame = () => {
    saveRun(null);
    navigate(`/game/${goal}`, { replace: true });
  };

  return (
    <Frame rays={{ size: 900, top: -20, opacity: 0.4 }}>
      <h1 className="home-logo"><img src={UI.logo} alt="Block Pang 블록 팡" /></h1>
      <Link className="chip press home-me" to="/settings" aria-label={guest ? '게스트, 설정 열기' : '내 정보와 설정'}>{guest ? '게스트' : player.nickname}</Link>
      <Link className="chip press home-coins" to="/shop" aria-label={`상점, 가진 코인 ${formatNumber(wallet.coins)}개`}><CoinAmount coins={wallet.coins} size={30} /></Link>
      <div className="home-stats">
        <div><img src={UI.star} alt="" width={26} height={26} /><span>별</span><b className="jua">{stars}</b><span>/ {LAST_STAGE * 3}</span></div>
        <i />
        <div><span>총점</span><b className="jua">{formatNumber(total)}</b></div>
      </div>

      <div className="home-map-area" data-resume={run ? true : undefined}>
        <div className="home-map">
          <svg aria-hidden="true" width="375" height="510" viewBox="0 0 375 510" fill="none" strokeLinecap="round">
            <path className="home-road" d={ROAD} strokeWidth="26" />
            <path className="home-road-dash" d={ROAD} strokeWidth="5" strokeDasharray="1 14" />
          </svg>
          {player.stages.map((record, i) => (
            <StageNode key={i} stage={i + 1} record={record} unlocked={unlocked} shaking={shaking === i + 1} onShakeEnd={() => setShaking(0)} onTap={() => tapStage(i + 1)} />
          ))}
        </div>
      </div>

      {NOTICES[state] && (
        <div role="status" className="home-notice">
          <span>{NOTICES[state]}</span>
          {NOTICE_ACTIONS[state] && <Button onClick={() => navigate(state === 'auth' ? '/' : '/home', { replace: true })}>{NOTICE_ACTIONS[state]}</Button>}
        </div>
      )}

      {run && (
        <section aria-label="이어하기" className="card home-resume">
          <div>
            <p>하던 판이 있어요.<br />이어서 할까요?</p>
            <p className="soft">스테이지 {run.stage}, 이동 {run.moves}번 남음</p>
          </div>
          <Button look="primary" className="small" onClick={() => navigate(`/game/${run.stage}`)}>이어하기</Button>
        </section>
      )}

      <nav aria-label="홈 메뉴" className="home-nav">
        <TileLink icon="shop" iconSize={26} to="/shop">상점</TileLink>
        <Button look="primary" onClick={() => openGoal(unlocked)}>스테이지 {unlocked}</Button>
        <TileLink icon="ranking" iconSize={26} to="/ranking">랭킹</TileLink>
        <TileLink icon="settings" iconSize={26} to="/settings">설정</TileLink>
      </nav>

      {sheetOpen && <GoalSheet stage={goal} best={player.stages[goal - 1].best} onClose={() => setParams({}, { replace: true })} onStart={startGame} />}
      {toast}
    </Frame>
  );
}

interface StageNodeProps { stage: number; record: StageRecord; unlocked: number; shaking: boolean; onShakeEnd: () => void; onTap: () => void }

function StageNode({ stage, record, unlocked, shaking, onShakeEnd, onTap }: StageNodeProps) {
  const [x, y] = NODE_CENTERS[stage - 1];
  const done = record.stars > 0;
  const locked = stage > unlocked;
  const current = stage === unlocked && !done;
  const size = current ? 84 : 66;
  const node = useRef<HTMLDivElement>(null);
  const status = done ? `별 ${record.stars}개` : current ? '지금 도전할 차례' : locked ? '잠김' : '열림';

  // 지도가 스크롤되는 낮은 화면에서도 지금 차례가 보이게 한다.
  useEffect(() => {
    const area = node.current?.closest('.home-map-area');
    if (area && stage === unlocked) area.scrollTop = node.current!.offsetTop - area.clientHeight / 2;
  }, [stage, unlocked]);

  return (
    <div
      ref={node} className={shaking ? 'stage shaking' : 'stage'} onAnimationEnd={(e) => e.animationName === 'shake' && onShakeEnd()}
      style={{ left: x - size / 2, top: y - size / 2, width: size, height: size, '--digits': `${current ? 42 : 32}px` } as CSSProperties}
    >
      {current && <div className="stage-ring" />}
      <button type="button" className="press" aria-label={`스테이지 ${stage}, ${status}`} onClick={onTap}>
        {locked ? <span className="stage-locked jua"><Icon name="lock" size={18} />{stage}</span> : (
          <><img src={PLATES[current ? YELLOW : (stage - 1) % PLATES.length]} alt="" /><span className="stage-number jua">{stage}</span></>
        )}
      </button>
      {done && <div className="stage-stars">{[1, 2, 3].map((n) => <img key={n} src={n <= record.stars ? UI.star : UI.starEmpty} alt="" width={22} height={22} />)}</div>}
    </div>
  );
}
