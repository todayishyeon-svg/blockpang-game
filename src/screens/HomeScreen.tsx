import type { CSSProperties } from 'react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import type { GameContext } from '../app/hooks';
import { useGame } from '../app/hooks';
import { LAST_STAGE, currentStage, isOpen, totalScore, totalStars } from '../app/progress';
import { closeRun, isRunDamaged, isTouched, readRun } from '../app/run';
import { PLATES, UI } from '../assets';
import { Button, LinkButton, TileLink } from '../components/Button';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { CoinAmount, formatNumber } from '../components/parts';
import { SaveNotice } from '../components/SaveNotice';
import { useToast } from '../components/Toast';
import { STAGES } from '../data/stages';
import { canPersist, localPendingMerge, subscribeStorage } from '../services/local';
import { coinsOf } from '../services/save';
import './HomeScreen.css';

const LOCKED = '앞 스테이지를 먼저 깨 주세요';
const YELLOW = 4;
const NODE_CENTERS = [[68, 436], [187, 452], [306, 436], [306, 316], [187, 332], [68, 316], [68, 190], [187, 206], [306, 190], [187, 72]];
const ROAD = 'M68 436C88 439 147 452 187 452C227 452 280 449 306 436C332 423 346 396 346 376C346 356 332 323 306 316C280 309 227 332 187 332C147 332 94 329 68 316C42 303 28 275 28 254C28 233 42 198 68 190C94 182 147 206 187 206C227 206 289 208 306 190C323 172 310 116 290 96C270 76 204 76 187 72';

/** S2 홈. 주소가 /stage/번호면 Outlet에 S3 목표 안내가 올라온다. */
export function HomeScreen() {
  const game = useGame();
  const { uid, guest, save } = game;
  const navigate = useNavigate();
  const location = useLocation();
  const persistent = useSyncExternalStore(subscribeStorage, canPersist);
  const { toast, showToast } = useToast();
  const [shaking, setShaking] = useState(0);
  const current = currentStage(save);
  const coins = formatNumber(coinsOf(save));
  const saved = readRun(uid);
  const run = saved?.status === 'playing' && isTouched(saved) && location.pathname === '/' ? saved.game : null;
  const [damaged] = useState(() => isRunDamaged(uid));
  useEffect(() => { if (damaged) closeRun(uid); }, [damaged, uid]);

  // 잠긴 스테이지 주소로 왔다가 돌아온 때. 새로고침하면 다시 뜨지 않게 방문 기록에서 지운다.
  const cameLocked = (location.state as { locked?: boolean } | null)?.locked === true;
  useEffect(() => {
    if (!cameLocked) return;
    showToast(LOCKED);
    void navigate('/', { replace: true });
  }, [cameLocked, showToast, navigate]);

  const tapStage = (id: number) => {
    if (isOpen(save, id)) navigate(`/stage/${id}`);
    else {
      setShaking(id);
      showToast(LOCKED);
    }
  };

  return (
    <Frame rays={{ size: 900, top: -20, opacity: 0.4 }}>
      <h1 className="home-logo" style={{ width: 150 - 18 * Math.max(0, coins.length - 3) }}><img src={UI.logo} alt="Block Pang 블록 팡" /></h1>
      <Link className="chip press home-me" to="/settings" aria-label={guest ? '게스트, 설정 열기' : '내 정보와 설정'}>{guest ? '게스트' : save.nickname}</Link>
      <Link className="chip press home-coins" to="/shop" aria-label={`상점, 가진 코인 ${coins}개`}><CoinAmount coins={coinsOf(save)} size={30} /></Link>
      <div className="home-stats">
        <div><img src={UI.star} alt="" width={26} height={26} /><span>별</span><b className="jua">{totalStars(save)}</b><span>/ {LAST_STAGE * 3}</span></div>
        <i />
        <div><span>총점</span><b className="jua">{formatNumber(totalScore(save))}</b></div>
      </div>

      <div className="home-map-area" data-resume={run ? true : undefined}>
        <div className="home-map">
          <svg aria-hidden="true" width="375" height="510" viewBox="0 0 375 510" fill="none" strokeLinecap="round">
            <path className="home-road" d={ROAD} strokeWidth="26" />
            <path className="home-road-dash" d={ROAD} strokeWidth="5" strokeDasharray="1 14" />
          </svg>
          {STAGES.map(({ id }) => (
            <StageNode key={id} stage={id} stars={save.stages[id]?.stars ?? 0} locked={!isOpen(save, id)} current={id === current} shaking={shaking === id} onShakeEnd={() => setShaking(0)} onTap={() => tapStage(id)} />
          ))}
        </div>
      </div>

      <div className="home-notices">
        <SaveNotice />
        {guest && localPendingMerge.read() && <section aria-label="기록 합치기" className="notice"><span>기록 합치기를 마저 해 주세요</span><LinkButton to="/link">마저 하기</LinkButton></section>}
        {!guest && localPendingMerge.read() && <section aria-label="기록 합치기" className="notice"><span>합치지 못한 기록이 있어요. 합치려던 Google 계정으로 다시 로그인해 주세요</span><LinkButton to="/settings">설정</LinkButton></section>}
        {damaged && <p role="status" className="notice">하던 판을 불러오지 못했어요. 새로 시작해 주세요</p>}
        {!persistent && <p role="status" className="notice">브라우저가 저장을 막고 있어요. 새로고침하면 하던 판이 사라져요</p>}
      </div>

      {run && (
        <section aria-label="이어하기" className="card home-resume">
          <div>
            <p>하던 판이 있어요.<br />이어서 할까요?</p>
            <p className="soft">스테이지 {run.stage.id}, 이동 {run.moves}번 남음</p>
          </div>
          <Button look="primary" className="small" onClick={() => navigate(`/play/${run.stage.id}`)}>이어하기</Button>
        </section>
      )}

      <nav aria-label="홈 메뉴" className="home-nav">
        <TileLink icon="shop" iconSize={26} to="/shop">상점</TileLink>
        <Button look="primary" onClick={() => navigate(`/stage/${current}`)}>스테이지 {current}</Button>
        <TileLink icon="ranking" iconSize={26} to="/ranking">랭킹</TileLink>
        <TileLink icon="settings" iconSize={26} to="/settings">설정</TileLink>
      </nav>

      <Outlet context={game satisfies GameContext} />
      {toast}
    </Frame>
  );
}

interface StageNodeProps { stage: number; stars: number; locked: boolean; current: boolean; shaking: boolean; onShakeEnd: () => void; onTap: () => void }

function StageNode({ stage, stars, locked, current: turn, shaking, onShakeEnd, onTap }: StageNodeProps) {
  const [x, y] = NODE_CENTERS[stage - 1];
  const done = stars > 0;
  const current = turn && !done;
  const size = current ? 84 : 66;
  const node = useRef<HTMLDivElement>(null);
  const status = done ? `별 ${stars}개` : current ? '지금 도전할 차례' : locked ? '잠김' : '열림';

  // 지도가 스크롤되는 낮은 화면에서도 지금 차례가 보이게 한다.
  useEffect(() => {
    const area = node.current?.closest('.home-map-area');
    if (area && turn) area.scrollTop = node.current!.offsetTop - area.clientHeight / 2;
  }, [turn]);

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
      {done && <div className="stage-stars">{[1, 2, 3].map((n) => <img key={n} src={n <= stars ? UI.star : UI.starEmpty} alt="" width={22} height={22} />)}</div>}
    </div>
  );
}
