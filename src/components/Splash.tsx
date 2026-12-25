import type { ReactNode } from 'react';
import { UI } from '../assets';
import { Frame } from './Frame';
import './Splash.css';

/** 표지. 버튼이나 안내를 아래쪽에 넣는다. */
export function Cover({ children }: { children: ReactNode }) {
  return (
    <Frame clouds={false}>
      <h1><img className="cover" src={UI.cover} alt="블록팡 Block Pang" /></h1>
      <div className="cover-fade" />
      <div className="cover-actions">{children}</div>
    </Frame>
  );
}

/** 로그인과 기록을 확인하는 동안의 표지. 실패하면 안내와 버튼을 보여 준다. */
export function Splash({ failed, children }: { failed?: string; children?: ReactNode }) {
  return (
    <Cover>
      {failed ? <><p role="alert" className="alert">{failed}</p>{children}</> : (
        <><p role="status" className="note">기록을 확인하고 있어요</p><div role="progressbar" aria-label="불러오는 중" className="cover-progress"><i /></div></>
      )}
    </Cover>
  );
}
