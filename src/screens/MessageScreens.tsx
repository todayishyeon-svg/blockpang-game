import { UI } from '../assets';
import { Button, LinkButton } from '../components/Button';
import { Frame } from '../components/Frame';
import './MessageScreens.css';

/** 없는 주소 */
export function NotFoundScreen() {
  return (
    <Frame>
      <section className="card message-card">
        <img src={UI.sad} alt="" width={96} height={96} />
        <h1>없는 화면이에요</h1>
        <p className="soft">주소를 다시 확인해 주세요</p>
        <LinkButton look="primary" to="/">홈</LinkButton>
      </section>
    </Frame>
  );
}

/** 화면을 그리거나 내려받다가 오류가 났을 때. 원래 오류 내용은 보여 주지 않는다. */
export function ErrorScreen() {
  return (
    <Frame>
      <section role="alert" className="card message-card">
        <img src={UI.sad} alt="" width={96} height={96} />
        <h1>화면을 열지 못했어요</h1>
        <p className="soft">인터넷 연결을 확인하고 다시 시도해 주세요</p>
        <Button look="primary" onClick={() => window.location.reload()}>다시 시도</Button>
        <LinkButton to="/">홈</LinkButton>
      </section>
    </Frame>
  );
}
