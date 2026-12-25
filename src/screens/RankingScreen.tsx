import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useGame } from '../app/hooks';
import { usePreview } from '../app/preview';
import { totalScore } from '../app/progress';
import { BLOCKS } from '../assets';
import { Button, LinkButton } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { SampleTag, ScreenHeader, formatNumber } from '../components/parts';
import { StatusCard } from '../components/StatusCard';
import { useToast } from '../components/Toast';
import type { RankingRow } from '../data/samples';
import { SAMPLE_RANKING } from '../data/samples';
import { READ_FAILED } from '../services/errors';
import './RankingScreen.css';

/** 시상대에 선 순서대로 하늘(2위), 노랑(1위), 주황(3위) 블록이 선다. */
const PODIUM = [{ rank: 2, block: 1 }, { rank: 1, block: 4 }, { rank: 3, block: 3 }];

/** S7 랭킹. 11단계에서 서버와 연결하고, 지금은 예시 기록을 보여 준다. */
export function RankingScreen() {
  const preview = usePreview();
  const navigate = useNavigate();
  if (preview === 'empty') return <EmptyRanking />;
  if (preview !== 'loading' && preview !== 'fail') return <RankingList rows={SAMPLE_RANKING} />;
  return (
    <Frame rays={{ size: 800, top: -170, opacity: 0.5 }}>
      <ScreenHeader title="랭킹" />
      <div className="ranking-status">
        <StatusCard failed={preview === 'fail' ? READ_FAILED : undefined}><Button look="primary" onClick={() => navigate('/ranking', { replace: true })}>다시 시도</Button></StatusCard>
      </div>
    </Frame>
  );
}

function RankingList({ rows }: { rows: RankingRow[] }) {
  const { guest, save } = useGame();
  const { toast, showToast } = useToast();
  const [reporting, setReporting] = useState('');
  const total = totalScore(save);

  return (
    <Frame rays={{ size: 800, top: -170, opacity: 0.5 }}>
      <ScreenHeader title="랭킹" />
      <div className="podium">
        {PODIUM.map(({ rank, block }) => {
          const { name, score } = rows[rank - 1];
          return (
            <div key={rank} className={`podium-place place-${rank}`}>
              <img src={BLOCKS[block]} alt="" width={58} height={58} />
              <div className="podium-step"><b className="jua">{rank}<SampleTag /></b><strong>{name}</strong><span className="jua">{formatNumber(score)}</span></div>
            </div>
          );
        })}
      </div>

      <section aria-label="상위 50명" className="ranking-list">
        <p className="soft">총점 상위 50명 <SampleTag /><span>표시는 견본 기록이에요</span></p>
        {rows.slice(3).map((r) => (
          <div key={r.rank} className="ranking-row">
            <span className="jua ranking-number">{r.rank}</span>
            <div><p><span>{r.name}</span><SampleTag /></p><p className="soft">{r.comment}</p></div>
            <span className="jua ranking-score">{formatNumber(r.score)}</span>
            <button type="button" aria-label={`${r.name} 기록 메뉴`} onClick={() => setReporting(r.name)}><Icon name="more" stroke={4} /></button>
          </div>
        ))}
      </section>

      <div className="ranking-floor" />
      {guest ? (
        <div role="group" aria-label="순위 참여 안내" className="ranking-me guest">
          <p><b>게스트는 보기만 할 수 있어요</b><br />계정을 연결하면 순위에 올라요</p>
          <LinkButton look="primary" className="small" to="/link" state={{ from: '/ranking' }}>연결하기</LinkButton>
        </div>
      ) : (
        <div role="group" aria-label="내 순위" className="ranking-me">
          <img src={BLOCKS[0]} alt="" width={50} height={50} />
          <p><b>{save.nickname}</b><br />{total > 0 ? '내 순위는 11단계에서 연결해요' : '아직 순위가 없어요. 스테이지를 깨면 올라요'}</p>
          <span className="jua">{formatNumber(total)}</span>
        </div>
      )}

      {reporting && (
        <Dialog sheet label="기록 신고" onClose={() => setReporting('')}>
          <h2 className="report-title">{reporting}님의 기록을 신고할까요?</h2>
          <p className="report-text">닉네임이나 소감이 불쾌하다면 알려 주세요.</p>
          <div className="dialog-actions">
            <Button look="danger" onClick={() => { setReporting(''); showToast('신고는 11단계에서 연결해요'); }}>신고하기</Button>
            <Button onClick={() => setReporting('')}>닫기</Button>
          </div>
        </Dialog>
      )}
      {toast}
    </Frame>
  );
}

function EmptyRanking() {
  const navigate = useNavigate();
  return (
    <Frame rays={{ size: 900, top: -160, opacity: 0.5 }}>
      <ScreenHeader title="랭킹" />
      <div aria-hidden="true" className="podium podium-empty">
        {PODIUM.map(({ rank }) => <div key={rank} className={`podium-place place-${rank}`}><i /><div className="podium-step jua">{rank}</div></div>)}
      </div>
      <section className="ranking-empty">
        <img src={BLOCKS[1]} alt="" width={92} height={92} />
        <h2 className="jua">아직 기록이<br />없어요</h2>
        <p className="soft">첫 번째로 이름을 올려 보세요</p>
        <Button look="primary" onClick={() => navigate('/stage/1')}>스테이지 1 시작하기</Button>
      </section>
    </Frame>
  );
}
