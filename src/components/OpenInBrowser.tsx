import { externalUrl } from '../app/inApp';
import { Button } from './Button';
import { Icon } from './Icon';

/** 앱 속 브라우저에서 Google 버튼 대신 보여 준다. */
export function OpenInBrowser({ showToast }: { showToast: (message: string) => void }) {
  const open = async () => {
    const url = externalUrl(window.location.href);
    if (url) return window.location.assign(url);
    try {
      await navigator.clipboard.writeText(window.location.origin);
      showToast('주소를 복사했어요. 사파리에 붙여 넣어 주세요');
    } catch {
      showToast('메뉴에서 다른 브라우저로 열어 주세요');
    }
  };
  return (
    <div className="open-browser">
      <p><b>Google로 이어서 하려면</b><br />크롬이나 사파리로 열어 주세요</p>
      <Button onClick={() => void open()}><Icon name="external" size={20} />브라우저로 열기</Button>
      <p className="soft">열리지 않으면 이 앱의 메뉴에서<br />‘다른 브라우저로 열기’를 눌러 주세요</p>
    </div>
  );
}
