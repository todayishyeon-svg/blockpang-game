import type { CSSProperties, ReactNode } from 'react';
import { useSyncExternalStore } from 'react';
import { UI } from '../assets';
import './Frame.css';

const WIDTH = 375;
const DESIGN_HEIGHT = 812;
/** 이보다 낮은 화면에서는 전체를 줄인다. */
const MIN_HEIGHT = 640;
const MAX_WIDTH = 480;

/** 375px 디자인을 화면에 맞추는 배율과, 그 배율에서 쓸 수 있는 크기. */
export function fitFrame(viewWidth: number, viewHeight: number) {
  // 353px부터는 줄이지 않고 양옆 여백만 좁힌다. 버튼이 44px보다 작아지지 않게 하려는 것이다.
  const byWidth = viewWidth >= WIDTH ? Math.min(viewWidth, MAX_WIDTH) / WIDTH : Math.min(1, viewWidth / 353);
  const scale = Math.min(byWidth, viewHeight / MIN_HEIGHT);
  return { scale, width: Math.min(WIDTH, viewWidth / scale), height: viewHeight / scale };
}

const subscribe = (listener: () => void) => {
  window.addEventListener('resize', listener);
  return () => window.removeEventListener('resize', listener);
};
const viewSize = () => `${window.innerWidth}x${window.innerHeight}`;

interface FrameProps {
  /** 배경 햇살의 크기, 위쪽 자리, 진하기. */
  rays?: { size: number; top: number; opacity: number };
  clouds?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * 모든 화면의 바깥 틀. --short는 디자인보다 모자란 높이(0~172px)라서,
 * 화면 CSS가 위쪽 여백을 줄이는 데 쓴다. --zoom은 게임 캔버스가 배율을 되돌리는 데 쓴다.
 */
export function Frame({ rays, clouds = true, className = '', children }: FrameProps) {
  const [w, h] = useSyncExternalStore(subscribe, viewSize).split('x').map(Number);
  const { scale, width, height } = fitFrame(w, h);
  const short = Math.max(0, DESIGN_HEIGHT - height);
  const style = { width, height, zoom: scale, '--short': `${short}px`, '--zoom': scale } as CSSProperties;
  return (
    <main className={`frame ${className}`} style={style} data-short={short > 60 || undefined}>
      {rays && <img className="frame-rays" src={UI.rays} alt="" style={{ width: rays.size, height: rays.size, top: rays.top, opacity: rays.opacity }} />}
      {clouds && <img className="frame-clouds" src={UI.clouds} alt="" />}
      {children}
    </main>
  );
}
