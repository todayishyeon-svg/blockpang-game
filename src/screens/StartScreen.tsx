import { useNavigate } from 'react-router';
import { startAsGuest, startWithGoogle } from '../app/player';
import { previewState } from '../app/preview';
import { UI } from '../assets';
import { Button } from '../components/Button';
import { Frame } from '../components/Frame';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import './StartScreen.css';

/** Google 로그인이 막히는 앱 속 브라우저. */
const IN_APP = /KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(inapp|Line\//i;

/** S1 시작 */
export function StartScreen() {
  const navigate = useNavigate();
  const { toast, showToast } = useToast(300);
  const state = previewState();
  const inApp = state === 'inapp' || IN_APP.test(navigator.userAgent);

  const start = (sign: () => void, to: string) => {
    sign();
    navigate(to, { replace: true });
  };

  return (
    <Frame clouds={false} className="start">
      <h1><img className="start-cover" src={UI.cover} alt="블록팡 Block Pang" /></h1>
      <div className="start-fade" />
      <div className="start-actions">
        {state === 'blocked' && <p role="alert" className="alert">브라우저가 로그인 창을 막았어요.<br />팝업을 허용해 주세요</p>}
        <Button look="primary" className="start-guest" onClick={() => start(startAsGuest, '/home')}>게스트로 시작</Button>
        {inApp ? (
          <div className="start-inapp">
            <p><b>Google로 이어서 하려면</b><br />크롬이나 사파리로 열어 주세요</p>
            <Button onClick={() => showToast('브라우저로 열었어요')}><Icon name="external" size={20} />브라우저로 열기</Button>
          </div>
        ) : (
          <>
            <Button className="start-google" onClick={() => start(startWithGoogle, '/link/done')}><Icon name="person" />Google로 계속하기</Button>
            <p className="note">게스트 기록은 이 브라우저에만 저장돼요</p>
          </>
        )}
      </div>
      {toast}
    </Frame>
  );
}
