import { useRef, useState } from 'react';
import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { REPORT_FAILED } from '../services/errors';
import type { RankingEntry } from '../services/local';
import type { Reason, ReportOutcome } from '../services/ranking';
import { REASONS, reportRanking } from '../services/ranking';

const TOLD: Record<ReportOutcome, string> = { sent: '신고했어요. 확인하고 처리할게요', already: '이미 신고했어요', gone: '이제 볼 수 없는 기록이에요' };

/** 줄마다 여는 신고 창 */
export function ReportSheet({ me, row, onClose, onDone }: { me: string; row: RankingEntry; onClose: () => void; onDone: (message: string) => void }) {
  const [reason, setReason] = useState<Reason | null>(null);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  // 버튼이 꺼지기 전에 두 번 눌러도 한 번만 보낸다.
  const sending = useRef(false);

  const send = async () => {
    if (!reason || sending.current) return;
    sending.current = true;
    setWorking(true);
    setFailed(false);
    try {
      onDone(TOLD[await reportRanking(me, row.id, reason)]);
    } catch {
      sending.current = false;
      setFailed(true);
      setWorking(false);
    }
  };
  return (
    <Dialog sheet label="기록 신고" onClose={working ? undefined : onClose}>
      <h2 className="report-title">{row.nickname}님의 기록을 신고할까요?</h2>
      <p className="report-text">{row.comment ? `“${row.comment}”` : '닉네임이나 소감이 불쾌하다면 알려 주세요.'}</p>
      <fieldset className="report-reasons" disabled={working}>
        <legend>신고하는 이유</legend>
        {(Object.keys(REASONS) as Reason[]).map((key) => (
          <label key={key}><input type="radio" name="reason" checked={reason === key} onChange={() => setReason(key)} /><span>{REASONS[key]}</span></label>
        ))}
      </fieldset>
      {failed && <p role="alert" className="alert dialog-alert">{REPORT_FAILED}</p>}
      <div className="dialog-actions">
        <Button look="danger" disabled={!reason || working} onClick={() => void send()}>{working ? '신고하는 중' : failed ? '다시 시도' : '신고하기'}</Button>
        <Button disabled={working} onClick={onClose}>닫기</Button>
      </div>
    </Dialog>
  );
}
