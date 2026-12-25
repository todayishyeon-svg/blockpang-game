import { useLocation, useNavigate } from 'react-router';
import type { ReactNode } from 'react';
import { mergeAccount, sampleAccountSummary, summaryOf, usePlayer } from '../app/player';
import { BLOCKS, UI } from '../assets';
import { Button } from '../components/Button';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { Title, formatNumber } from '../components/parts';
import './LinkScreens.css';

const originOf = (state: unknown) => (state as { from?: string } | null)?.from ?? '/settings';

/** 게스트 기록을 계정에 연결하는 첫 화면 */
export function LinkScreen() {
  const navigate = useNavigate();
  const from = originOf(useLocation().state);
  return (
    <LinkFrame art={<><svg aria-hidden="true" className="link-string" width="375" height="120" viewBox="0 0 375 120" fill="none"><path d="M130 58Q187 -8 246 58" strokeWidth="7" strokeLinecap="round" strokeDasharray="1 17" /></svg><Pair /></>}>
      <h1>기록을 안전하게<br />지켜 드릴까요?</h1>
      <p className="soft">지금 기록은 이 브라우저에만 있어요.<br />Google 계정에 연결하면 다른 기기에서도<br />이어서 할 수 있어요.</p>
      <Button look="primary" onClick={() => navigate('/link/merge', { state: { from } })}><Icon name="person" />Google 계정에 연결</Button>
      <Button onClick={() => navigate(from, { replace: true })}>나중에 할게요</Button>
    </LinkFrame>
  );
}

/** 계정에 이미 기록이 있을 때 */
export function LinkMergeScreen() {
  const navigate = useNavigate();
  const from = originOf(useLocation().state);
  const player = usePlayer();
  const merge = () => {
    mergeAccount();
    navigate('/link/merged', { replace: true });
  };
  return (
    <Frame rays={{ size: 900, top: -220, opacity: 0.4 }}>
      <Title className="merge-title" size={34} line={46} stroke={8}>이 계정에<br />다른 기록이 있어요</Title>
      <div className="scroll merge">
        <section className="card merge-card">
          <div>
            <RecordColumn name="이 기기" block={1} className="device" {...summaryOf(player)} />
            <RecordColumn name="Google 계정" block={4} className="account" {...sampleAccountSummary()} />
          </div>
          <p>합치면 스테이지마다<br />더 좋은 점수와 별이 남아요</p>
        </section>
      </div>
      <div className="merge-actions">
        <Button look="primary" onClick={merge}>두 기록 합치기</Button>
        <Button onClick={() => navigate(from, { replace: true })}>취소</Button>
      </div>
    </Frame>
  );
}

function RecordColumn({ name, block, className, total, stars, cleared }: { name: string; block: number; className: string; total: number; stars: number; cleared: number }) {
  return (
    <section aria-label={name} className={`merge-record ${className}`}>
      <img src={BLOCKS[block]} alt="" width={72} height={72} />
      <h2>{name}</h2>
      <dl>
        <dt>총점</dt><dd className="jua">{formatNumber(total)}</dd>
        <dt>별</dt><dd className="jua">{stars}개</dd>
        <dt>깬 스테이지</dt><dd className="jua">{cleared}개</dd>
      </dl>
    </section>
  );
}

/** 연결이나 합치기가 끝났을 때 */
export function LinkDoneScreen({ merged = false }: { merged?: boolean }) {
  const navigate = useNavigate();
  return (
    <LinkFrame done art={<><img className="link-burst" src={UI.logoBurst} alt="" /><Pair /></>}>
      <h1>{merged ? '기록을 합쳤어요' : '연결했어요'}</h1>
      <p className="soft">{merged ? '두 기록에서 더 좋은 점수와 별을 남겼어요' : '다른 기기에서도 이어서 할 수 있어요'}</p>
      <Button look="primary" onClick={() => navigate('/home', { replace: true })}>게임하러 가기</Button>
    </LinkFrame>
  );
}

const Pair = () => (
  <><img className="link-block left" src={BLOCKS[0]} alt="" /><img className="link-block right" src={BLOCKS[1]} alt="" /><img className="link-star" src={UI.star} alt="" /></>
);

function LinkFrame({ art, done, children }: { art: ReactNode; done?: boolean; children: ReactNode }) {
  return (
    <Frame rays={{ size: 1000, top: -250, opacity: 0.7 }}>
      <div className={done ? 'link-art done' : 'link-art'}>{art}</div>
      <section className="card link-card">{children}</section>
    </Frame>
  );
}
