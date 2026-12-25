import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { useAuth, useLink } from '../app/hooks';
import { isInApp } from '../app/inApp';
import { safeNext } from '../app/progress';
import { Button, GoogleButton } from '../components/Button';
import { OpenInBrowser } from '../components/OpenInBrowser';
import { PopupBlocked } from '../components/PopupBlocked';
import { Cover, Splash } from '../components/Splash';
import { useToast } from '../components/Toast';
import { startAsGuest } from '../services/auth';
import type { Notice } from '../services/errors';
import { describeError, popupFailure } from '../services/errors';
import { signInWithGoogle } from '../services/link';
import { localPendingMerge } from '../services/local';
import './StartScreen.css';

/** S1 시작. 로그인하면 원래 가려던 주소(?next=)로 간다. */
export function StartScreen() {
  const { status, notice: slow } = useAuth();
  const [params] = useSearchParams();
  const { phase } = useLink();
  const { toast, showToast } = useToast(300);
  const [starting, setStarting] = useState<'guest' | 'google' | null>(null);
  const [blocked, setBlocked] = useState(false);
  /** 게스트가 지워진 뒤 끊긴 합치기 */
  const [pending] = useState(() => localPendingMerge.read() !== null);
  const [notice, setNotice] = useState<Notice | null>(null);

  if (status === 'in') return <Navigate to={phase === 'merged' ? '/link' : safeNext(params.get('next'))} replace />;
  if (status === 'checking') return <Splash failed={slow?.message}><Button look="primary" onClick={() => window.location.reload()}>다시 시도</Button></Splash>;

  const start = async (way: 'guest' | 'google') => {
    // 로그인 창은 누른 즉시 열어야 막히지 않는다.
    const login = way === 'guest' ? startAsGuest() : signInWithGoogle();
    setStarting(way);
    setNotice(null);
    setBlocked(false);
    try {
      await login;
    } catch (error) {
      const failure = way === 'google' ? popupFailure(error) : 'failed';
      setBlocked(failure === 'blocked');
      if (failure === 'failed') setNotice(describeError(error, 'start'));
    }
    setStarting(null);
  };

  return (
    <Cover>
      {pending && <p role="status" className="notice start-merge">기록 합치기를 마저 해 주세요.<br />합치려던 Google 계정으로 계속하면 돼요</p>}
      {blocked && <PopupBlocked />}
      {notice && <p role="alert" className="alert">{notice.message}</p>}
      {/* 로그인 창이 다른 창 뒤에 숨으면 다시 열 수 있게 Google 버튼은 끄지 않는다. */}
      <Button look="primary" className="start-guest" disabled={starting !== null} onClick={() => void start('guest')}>{starting === 'guest' ? '시작하는 중이에요' : '게스트로 시작'}</Button>
      {isInApp()
        ? <OpenInBrowser showToast={showToast} />
        : <GoogleButton className="start-google" disabled={starting === 'guest'} onClick={() => void start('google')}>{blocked ? '다시 시도' : 'Google로 계속하기'}</GoogleButton>}
      <p className="note">게스트 기록은 이 브라우저에만 저장돼요</p>
      {toast}
    </Cover>
  );
}
