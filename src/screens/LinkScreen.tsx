import { useEffect } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useGame, useLink } from '../app/hooks';
import { isInApp } from '../app/inApp';
import { totalScore, totalStars } from '../app/progress';
import { BLOCKS, UI } from '../assets';
import { Button, GoogleButton } from '../components/Button';
import { Frame } from '../components/Frame';
import { OpenInBrowser } from '../components/OpenInBrowser';
import { Title, formatNumber } from '../components/parts';
import { PopupBlocked } from '../components/PopupBlocked';
import { SaveNotice } from '../components/SaveNotice';
import { useToast } from '../components/Toast';
import { cancelMerge, confirmExisting, mergeNow, resetLink, resumeLink, startLink } from '../services/link';
import type { Save } from '../services/save';
import './LinkScreen.css';

const [RED, SKY, , , YELLOW] = BLOCKS;

/** 계정 연결. 권유, 비교, 완료를 한 주소에서 차례로 보여 준다. */
export function LinkScreen() {
  const { guest } = useGame();
  const link = useLink();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/';
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  // 끊긴 합치기가 남아 있으면 기존 기록을 확인하는 데서 다시 시작한다.
  useEffect(() => { if (guest) resumeLink(); }, [guest]);

  const { phase, busy, blocked, notice } = link;
  const done = phase === 'linked' || phase === 'merged';
  if (!guest && !done && !busy) return <Navigate to="/" replace />;
  const problem = <>{blocked && <PopupBlocked />}{notice && <p role="alert" className="alert">{notice}</p>}</>;
  const back = () => navigate(from, { replace: true });
  const cancel = () => void cancelMerge().then(back);

  if (phase === 'compare') {
    return (
      <Frame rays={{ size: 900, top: -220, opacity: 0.4 }}>
        <Title className="merge-title" size={34} line={46} stroke={8}>이 계정에<br />다른 기록이 있어요</Title>
        <div className="scroll merge-body">
          <section className="card merge-card">
            <div>
              <RecordCard name="이 기기" picture={SKY} save={link.mine} className="mine" />
              <RecordCard name="Google 계정" picture={YELLOW} save={link.theirs} className="theirs" />
            </div>
            <p>합치면 스테이지마다<br />더 좋은 점수와 별이 남아요</p>
          </section>
          {problem}
        </div>
        <div className="merge-actions">
          <Button look="primary" disabled={busy} onClick={() => void mergeNow()}>{busy ? '합치는 중이에요' : notice ? '다시 합치기' : '두 기록 합치기'}</Button>
          <Button disabled={busy} onClick={cancel}>취소</Button>
        </div>
      </Frame>
    );
  }

  return (
    <Frame rays={{ size: 1000, top: -250, opacity: 0.7 }}>
      {done && <img className="link-burst" src={UI.logoBurst} alt="" />}
      <div className={done ? 'link-picture done' : 'link-picture'} aria-hidden="true">
        {!done && <svg width="375" height="120" viewBox="0 0 375 120" fill="none"><path d="M130 58Q187 -8 246 58" strokeWidth="7" strokeLinecap="round" strokeDasharray="1 17" /></svg>}
        <img src={RED} alt="" /><img src={SKY} alt="" /><img src={UI.star} alt="" />
      </div>
      <section className="card link-card">
        {done && (
          <>
            <h1>{phase === 'linked' ? '연결했어요' : '기록을 합쳤어요'}</h1>
            <p>{phase === 'linked' ? '다른 기기에서도 이어서 할 수 있어요' : '두 기록에서 더 좋은 점수와 별을 남겼어요'}</p>
            <SaveNotice />
            <Button look="primary" onClick={() => { resetLink(); navigate('/', { replace: true }); }}>게임하러 가기</Button>
          </>
        )}
        {phase === 'offer' && (
          <>
            <h1>기록을 안전하게<br />지켜 드릴까요?</h1>
            <p>지금 기록은 이 브라우저에만 있어요.<br />Google 계정에 연결하면 다른 기기에서도<br />이어서 할 수 있어요.</p>
            {problem}
            {isInApp() ? <OpenInBrowser showToast={showToast} /> : <GoogleButton look="primary" disabled={busy} onClick={() => void startLink()}>{busy ? '연결하는 중이에요' : blocked || notice ? '다시 시도' : 'Google 계정에 연결'}</GoogleButton>}
            <Button disabled={busy} onClick={back}>나중에 할게요</Button>
          </>
        )}
        {phase === 'confirm' && (
          <>
            <h1>기록 합치기를<br />마저 해 주세요</h1>
            <p>Google 계정에 있는 기록을 먼저 확인할게요.<br />연결하려던 계정으로 한 번 더 로그인해 주세요.</p>
            {problem}
            {isInApp() ? <OpenInBrowser showToast={showToast} /> : <GoogleButton look="primary" disabled={busy} onClick={() => void confirmExisting()}>{busy ? '확인하는 중이에요' : blocked || notice ? '다시 시도' : '기존 기록 확인하기'}</GoogleButton>}
            <Button disabled={busy} onClick={cancel}>취소</Button>
          </>
        )}
      </section>
      {toast}
    </Frame>
  );
}

function RecordCard({ name, picture, save, className }: { name: string; picture: string; save: Save | null; className: string }) {
  const rows = save ? [formatNumber(totalScore(save)), `${totalStars(save)}개`, `${Object.values(save.stages).filter(({ stars }) => stars > 0).length}개`] : ['0', '0개', '0개'];
  return (
    <section aria-label={name} className={`merge-record ${className}`}>
      <img src={picture} alt="" width={72} height={72} />
      <h2>{name}</h2>
      {['총점', '별', '깬 스테이지'].map((label, i) => <div key={label}><span className="soft">{label}</span><b className="jua">{rows[i]}</b></div>)}
    </section>
  );
}
