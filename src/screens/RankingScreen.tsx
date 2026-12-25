import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { summaryOf, usePlayer } from '../app/player';
import { previewState } from '../app/preview';
import { BLOCKS } from '../assets';
import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { SampleTag, ScreenHeader, formatNumber } from '../components/parts';
import { useToast } from '../components/Toast';
import type { RankingRow } from '../data/samples';
import { SAMPLE_MY_RANK, SAMPLE_RANKING } from '../data/samples';
import './RankingScreen.css';

/** 시상대에 선 순서대로 하늘(2위), 노랑(1위), 주황(3위) 블록이 선다. */
const PODIUM = [{ rank: 2, block: 1 }, { rank: 1, block: 4 }, { rank: 3, block: 3 }];

/** S7 랭킹. 서버를 붙이기 전이라 예시 기록을 보여 준다. */
export function RankingScreen() {
  const erased = (useLocation().state as { erased?: boolean } | null)?.erased;
  return erased || previewState() === 'empty' ? <EmptyRanking /> : <RankingList rows={SAMPLE_RANKING} />;
}

function RankingList({ rows }: { rows: RankingRow[] }) {
  const player = usePlayer();
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const [reporting, setReporting] = useState('');
  const { total } = summaryOf(player);
  const above = rows.filter((r) => r.score > total).length;
  const myRank = above < rows.length ? above + 1 : SAMPLE_MY_RANK;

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
      {player.account === 'guest' ? (
        <div role="group" aria-label="순위 참여 안내" className="ranking-me guest">
          <p><b>게스트는 보기만 할 수 있어요</b><br />계정을 연결하면 순위에 올라요</p>
          <Button look="primary" className="small" onClick={() => navigate('/link', { state: { from: '/ranking' } })}>연결하기</Button>
        </div>
      ) : (
        <div role="group" aria-label="내 순위" className="ranking-me">
          <img src={BLOCKS[0]} alt="" width={50} height={50} />
          <p>{total > 0 ? <><b>내 순위 {myRank}위</b><br />{player.comment || player.nickname}</> : <><b>아직 순위가 없어요</b><br />스테이지를 깨면 올라요</>}</p>
          <span className="jua">{formatNumber(total)}</span>
        </div>
      )}

      {reporting && (
        <Dialog sheet label="기록 신고" onClose={() => setReporting('')}>
          <h2 className="report-title">{reporting}님의 기록을 신고할까요?</h2>
          <p className="report-text">닉네임이나 소감이 불쾌하다면 알려 주세요.</p>
          <div className="dialog-actions">
            <Button look="danger" onClick={() => { setReporting(''); showToast('신고했어요. 확인하고 처리할게요'); }}>신고하기</Button>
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
        <h2 className="jua">아직 기록한 데이터가<br />존재하지 않습니다.</h2>
        <p className="soft">첫 번째로 이름을 올려 보세요</p>
        <Button look="primary" onClick={() => navigate('/home?goal=1')}>스테이지 1 시작하기</Button>
      </section>
    </Frame>
  );
}
