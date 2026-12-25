import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { useAuth } from '../app/hooks';
import { safeNext } from '../app/progress';
import { Button, GoogleButton } from '../components/Button';
import { Cover, Splash } from '../components/Splash';
import { startAsGuest } from '../services/auth';
import type { Notice } from '../services/errors';
import { describeError } from '../services/errors';
import './StartScreen.css';

/** Google 로그인이 막히는 앱 속 브라우저. */
const IN_APP = /KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(inapp|Line\//i;

/** S1 시작. 로그인하면 원래 가려던 주소(?next=)로 간다. */
export function StartScreen() {
  const { status, notice: slow } = useAuth();
  const [params] = useSearchParams();
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  if (status === 'in') return <Navigate to={safeNext(params.get('next'))} replace />;
  if (status === 'checking') return <Splash failed={slow?.message}><Button look="primary" onClick={() => window.location.reload()}>다시 시도</Button></Splash>;

  const start = async () => {
    setStarting(true);
    setNotice(null);
    try {
      await startAsGuest();
    } catch (error) {
      setNotice(describeError(error, 'start'));
    }
    setStarting(false);
  };

  return (
    <Cover>
      {notice && <p role="alert" className="alert">{notice.message}</p>}
      <Button look="primary" className="start-guest" disabled={starting} onClick={() => void start()}>{starting ? '시작하는 중이에요' : notice ? '다시 시도' : '게스트로 시작'}</Button>
      {IN_APP.test(navigator.userAgent)
        ? <p className="start-inapp"><b>Google로 이어서 하려면</b><br />크롬이나 사파리로 열어 주세요</p>
        : <GoogleButton className="start-google">Google로 계속하기</GoogleButton>}
      <p className="note">게스트 기록은 이 브라우저에만 저장돼요</p>
    </Cover>
  );
}
