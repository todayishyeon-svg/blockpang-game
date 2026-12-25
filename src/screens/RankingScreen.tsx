import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useGame } from '../app/hooks';
import { totalScore } from '../app/progress';
import { BLOCKS } from '../assets';
import { Button, IconButton, LinkButton } from '../components/Button';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { SampleTag, ScreenHeader, formatNumber } from '../components/parts';
import { StatusCard } from '../components/StatusCard';
import { useToast } from '../components/Toast';
import { describeError } from '../services/errors';
import type { RankingCache } from '../services/local';
import { localComment } from '../services/local';
import type { RankedRow } from '../services/ranking';
import { canReport, loadRankings, refreshWait, withoutSamples, withRanks } from '../services/ranking';
import { ReportSheet } from './ReportSheet';
import './RankingScreen.css';

/** 시상대에 선 순서대로 하늘(2위), 노랑(1위), 주황(3위) 블록이 선다. */
const PODIUM = [{ rank: 2, block: 1 }, { rank: 1, block: 4 }, { rank: 3, block: 3 }];
/** 브라우저마다 오전과 AM을 다르게 써서 직접 적는다. */
const timeText = (at: number) => {
  const time = new Date(at);
  return `${time.getHours() < 12 ? '오전' : '오후'} ${time.getHours() % 12 || 12}:${String(time.getMinutes()).padStart(2, '0')}`;
};

/** S7 랭킹 */
export function RankingScreen() {
  const { uid, guest, save } = useGame();
  const navigate = useNavigate();
  const { toast, showToast } = useToast();
  const [loaded, setData] = useState<RankingCache | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reporting, setReporting] = useState<RankedRow | null>(null);
  const total = totalScore(save);

  const show = useCallback((work: Promise<RankingCache>, isGone: () => boolean = () => false) => work.then(
    (next) => { if (!isGone()) { setData(next); setFailed(null); setLoading(false); } },
    (error: unknown) => { if (!isGone()) { setFailed(describeError(error, 'read', false).message); setLoading(false); } },
  ), []);
  useEffect(() => {
    let gone = false;
    void show(loadRankings({ uid, guest, total }), () => gone);
    return () => { gone = true; };
  }, [show, uid, guest, total]);
  const reload = (again: boolean) => {
    if (loading) return;
    const wait = again ? refreshWait() : 0;
    if (wait > 0) return showToast(`${wait}초 뒤에 다시 불러올 수 있어요`);
    setLoading(true);
    void show(loadRankings({ uid, guest, total }, again));
  };

  // 배포 빌드에서는 예시를 보여 주지 않는다.
  const data = loaded && import.meta.env.PROD ? withoutSamples(loaded) : loaded;
  const rows = data && withRanks(data.rows);
  const header = <ScreenHeader title="랭킹">{rows && <IconButton icon="refresh" aria-label="랭킹 새로고침" aria-disabled={loading} onClick={() => reload(true)} />}</ScreenHeader>;

  if (!rows) {
    return (
      <Frame rays={{ size: 800, top: -170, opacity: 0.5 }}>
        {header}
        <div className="ranking-status"><StatusCard failed={loading ? undefined : failed ?? undefined}><Button look="primary" onClick={() => reload(false)}>다시 시도</Button></StatusCard></div>
      </Frame>
    );
  }
  const notice = failed && !loading && <div role="alert" className="notice ranking-notice"><span>{failed}</span><Button onClick={() => reload(false)}>다시 시도</Button></div>;
  if (rows.length === 0) {
    return (
      <Frame rays={{ size: 900, top: -160, opacity: 0.5 }}>
        {header}
        <div aria-hidden="true" className="podium podium-empty">
          {PODIUM.map(({ rank }) => <div key={rank} className={`podium-place place-${rank}`}><i /><div className="podium-step jua">{rank}</div></div>)}
        </div>
        <section className="ranking-empty">
          <img src={BLOCKS[1]} alt="" width={92} height={92} />
          <h2 className="jua">아직 기록이 <br />없어요</h2>
          <p className="soft">{guest ? 'Google 계정에 연결하면 이름을 올릴 수 있어요' : '첫 번째로 이름을 올려 보세요'}</p>
          <div className="ranking-start">
            {guest && <LinkButton to="/link" state={{ from: '/ranking' }}>연결하기</LinkButton>}
            <Button look="primary" onClick={() => navigate('/stage/1')}>스테이지 1 시작하기</Button>
          </div>
        </section>
        {notice}
        {toast}
      </Frame>
    );
  }

  const mine = data?.mine?.uid === uid && data.mine.total === total ? data.mine.rank : null;
  return (
    <Frame rays={{ size: 800, top: -170, opacity: 0.5 }}>
      {header}
      <div className="podium">
        {PODIUM.map(({ rank: place, block }) => {
          const row = rows[place - 1];
          if (!row) return null;
          const step = <><b className="jua">{row.rank}{row.isSample && <SampleTag />}</b><strong>{row.nickname}</strong><span className="jua">{formatNumber(row.totalScore)}</span></>;
          return (
            <div key={place} className={`podium-place place-${place}`}>
              <img src={BLOCKS[block]} alt="" width={58} height={58} />
              {canReport(uid, row)
                ? <button type="button" className="podium-step" aria-label={`${row.rank}위 ${row.nickname}, ${formatNumber(row.totalScore)}점, 기록 메뉴`} onClick={() => setReporting(row)}>{step}</button>
                : <div className="podium-step">{step}</div>}
            </div>
          );
        })}
      </div>

      <section aria-label="상위 50명" className="ranking-list">
        <p className="soft">
          <span>총점 상위 50명</span>
          {rows.some((row) => row.isSample) && <span><SampleTag /> 는 견본</span>}
          <time dateTime={new Date(data!.savedAt).toISOString()}>{loading ? '불러오는 중' : `${timeText(data!.savedAt)} 기준`}</time>
        </p>
        {rows.slice(3).map((row) => (
          <div key={row.id} className="ranking-row">
            <span className="jua ranking-number">{row.rank}</span>
            <div><p><span>{row.nickname}</span>{row.isSample && <SampleTag />}</p><p className="soft">{row.comment}</p></div>
            <span className="jua ranking-score">{formatNumber(row.totalScore)}</span>
            {canReport(uid, row) && <button type="button" aria-label={`${row.nickname} 기록 메뉴`} onClick={() => setReporting(row)}><Icon name="more" stroke={4} /></button>}
          </div>
        ))}
      </section>

      <div className="ranking-floor" />
      {guest ? (
        <div role="group" aria-label="내 순위" className="ranking-me guest">
          <p><b>Google 계정에 연결하면<br />이름을 올릴 수 있어요</b></p>
          <LinkButton look="primary" className="small" to="/link" state={{ from: '/ranking' }}>연결하기</LinkButton>
        </div>
      ) : (
        <div role="group" aria-label="내 순위" className="ranking-me">
          <img src={BLOCKS[0]} alt="" width={50} height={50} />
          {total > 0
            ? <p><b>내 순위 {mine === null ? '확인 중' : `${formatNumber(mine)}위`}</b><br /><span>{localComment(uid).read()?.text || save.nickname}</span></p>
            : <p><b>{save.nickname}</b><br />아직 순위가 없어요. 스테이지를 깨면 올라요</p>}
          <span className="jua">{formatNumber(total)}</span>
        </div>
      )}
      {notice}

      {reporting && <ReportSheet me={uid} row={reporting} onClose={() => setReporting(null)} onDone={(message) => { setReporting(null); showToast(message); }} />}
      {toast}
    </Frame>
  );
}
