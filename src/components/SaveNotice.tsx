import { useAuth, useSave } from '../app/hooks';
import { leave } from '../services/auth';
import type { Notice } from '../services/errors';
import { refreshSave } from '../services/save';
import { Button } from './Button';

/** 로그인이 풀린 계정은 다시 로그인하고, 나머지는 다시 시도한다. 게스트는 로그아웃하면 기록을 잃어서 다시 시도만 한다. */
export function NoticeButton({ notice }: { notice: Notice }) {
  const guest = useAuth().user?.guest;
  const { syncing } = useSave();
  if (!notice.retryable && !guest) return <Button onClick={() => void leave()}>로그인</Button>;
  return <Button disabled={syncing} onClick={() => void refreshSave()}>{syncing ? '확인 중' : '다시 시도'}</Button>;
}

/** 세이브를 읽거나 저장하지 못했을 때의 안내. 문제가 없으면 아무것도 그리지 않는다. */
export function SaveNotice({ className = '' }: { className?: string }) {
  const { notice } = useSave();
  return notice && <div role="status" className={`notice ${className}`}><span>{notice.message}</span><NoticeButton notice={notice} /></div>;
}
