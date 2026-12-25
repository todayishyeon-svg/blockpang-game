import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useStage } from '../app/hooks';
import { LAST_STAGE } from '../app/progress';
import { closeRun, readRun } from '../app/run';
import { UI } from '../assets';
import { Button, LinkButton, TileLink } from '../components/Button';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { Title, formatNumber } from '../components/parts';
import { SaveNotice } from '../components/SaveNotice';
import { useToast } from '../components/Toast';
import { localOffer } from '../services/local';
import './ResultScreens.css';

const COMMENT_MAX = 20;

/** S5 성공 */
export function ResultScreen() {
  const { uid, guest, stageId } = useStage();
  // 홈이나 다음을 누르면 저장된 판이 먼저 지워진다. 화면을 떠날 때까지는 들어올 때의 판을 보여 준다.
  const [run] = useState(() => readRun(uid));
  // 별 3개를 처음 받은 판에서만 권한다. 새로고침해도 그 판이면 다시 보인다.
  const [offered, setOffered] = useState(() => localOffer(uid).read());
  const offerLink = guest && run?.reward && run.game.stars === 3 && (offered === null || offered === run.runId);
  useEffect(() => { if (offerLink) localOffer(uid).write(run.runId); }, [offerLink, run, uid]);
  const navigate = useNavigate();
  const { toast, showToast } = useToast(110);
  const [comment, setText] = useState('');
  if (!run?.reward || run.game.stage.id !== stageId) return <Navigate to="/" replace />;

  const { score, stars } = run.game;
  const { coins, newStars, isBest } = run.reward;
  const last = stageId === LAST_STAGE;
  const next = () => {
    closeRun(uid);
    navigate(`/stage/${last ? stageId : stageId + 1}`, { replace: true });
  };

  const closeOffer = () => {
    localOffer(uid).write(true);
    setOffered(true);
  };
  const share = async () => {
    const url = window.location.origin;
    const text = `블록팡 스테이지 ${stageId}에서 ${formatNumber(score)}점!`;
    try {
      if (navigator.share) {
        await navigator.share({ title: '블록팡', text, url });
        return;
      }
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      showToast('주소를 복사했어요');
    } catch {
      showToast('여기서는 공유할 수 없어요');
    }
  };

  return (
    <Frame rays={{ size: 1100, top: -358, opacity: 0.9 }} clouds={false}>
      <img className="success-burst" src={UI.logoBurst} alt="" />
      <img className="frame-clouds" src={UI.clouds} alt="" />
      <Title className="success-title" size={42} line={52} stroke={10}>스테이지 {stageId} 성공!</Title>
      <div role="img" aria-label={`별 3개 중 ${stars}개`} className="success-stars">
        {[1, 2, 3].map((n) => <img key={n} src={n <= stars ? UI.star : UI.starEmpty} alt="" />)}
      </div>

      <div className="scroll success-cards">
        <section aria-label="점수" className="card success-score">
          <div className="success-row"><strong className="soft">이번 점수</strong>{isBest && <span className="success-best">최고 기록</span>}</div>
          <div className="jua success-number">{formatNumber(score)}</div>
          <div className="success-coins"><img src={UI.coin} alt="코인" width={34} height={34} /><b className="jua">+{coins}</b><span>{newStars ? `새 별 ${newStars}개와 성공 보너스` : '성공 보너스'}</span></div>
          <label htmlFor="comment"><strong>한 줄 소감 (선택)</strong><span className="soft">{comment.length}/{COMMENT_MAX}</span></label>
          <input
            id="comment" type="text" className="field" maxLength={COMMENT_MAX} autoComplete="off" placeholder="랭킹에 함께 보여요" aria-describedby="comment-help"
            value={comment} onChange={(e) => setText(e.target.value.slice(0, COMMENT_MAX))}
          />
          <p id="comment-help" className="soft success-help">소감 저장은 11단계에서 연결해요</p>
        </section>
        <SaveNotice />
        {offerLink && (
          <section aria-label="계정 연결 권유" className="card success-offer">
            <p><b>별 3개 기록, 지키고 싶다면</b><br />지금은 이 브라우저에만 있어요</p>
            <button type="button" aria-label="다시 보지 않기" onClick={closeOffer}><Icon name="close" size={24} /></button>
            <LinkButton to="/link" state={{ from: `/result/${stageId}` }}><Icon name="person" size={20} />Google 계정에 연결</LinkButton>
          </section>
        )}
      </div>

      <div className="success-actions">
        <TileLink icon="home" to="/" replace onClick={() => closeRun(uid)}>홈</TileLink>
        <Button className="button-tile" onClick={() => void share()}><Icon name="share" />공유</Button>
        <Button look="primary" onClick={next}>{last ? '다시 도전하기' : '다음 스테이지'}</Button>
      </div>
      {toast}
    </Frame>
  );
}
