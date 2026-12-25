import { useState } from 'react';
import { useAuth, useSave } from '../app/hooks';
import { leave } from '../services/auth';
import { describeError } from '../services/errors';
import type { Notice } from '../services/errors';
import { refreshSave } from '../services/save';
import { Button } from './Button';

/** 로그인이 풀린 계정은 다시 로그인하고, 나머지는 다시 시도한다. 게스트는 로그아웃하면 기록을 잃어서 다시 시도만 한다. */
function NoticeButton({ notice, onFailed }: { notice: Notice; onFailed: (message: string | null) => void }) {
  const guest = useAuth().user?.guest;
  const { syncing } = useSave();
  const [leaving, setLeaving] = useState(false);
  // 성공하면 시작 화면으로 바뀌어 이 버튼이 사라진다.
  const login = () => {
    setLeaving(true);
    onFailed(null);
    leave().catch((error: unknown) => onFailed(describeError(error, 'signOut').message)).finally(() => setLeaving(false));
  };
  if (!notice.retryable && !guest) return <Button disabled={leaving} onClick={login}>{leaving ? '확인 중' : '로그인'}</Button>;
  return <Button disabled={syncing} onClick={() => void refreshSave()}>{syncing ? '확인 중' : '다시 시도'}</Button>;
}

/** 저장 안내의 문장과 버튼. 로그아웃에 실패하면 문장을 바꾼다. */
export function useNoticeParts(notice: Notice | null) {
  const [failed, setFailed] = useState<{ notice: Notice; message: string } | null>(null);
  // 안내가 새로 바뀌면 앞의 실패는 잊는다.
  return notice && {
    message: failed?.notice === notice ? failed.message : notice.message,
    button: <NoticeButton notice={notice} onFailed={(message) => setFailed(message === null ? null : { notice, message })} />,
  };
}

/** 세이브를 읽거나 저장하지 못했을 때의 안내. 문제가 없으면 아무것도 그리지 않는다. */
export function SaveNotice({ className = '' }: { className?: string }) {
  const parts = useNoticeParts(useSave().notice);
  return parts && <div role="status" className={`notice ${className}`}><span>{parts.message}</span>{parts.button}</div>;
}
