import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { UI } from '../assets';
import { IconButton } from './Button';
import './parts.css';

export const formatNumber = (n: number) => n.toLocaleString('en-US');

/** 갈색과 흰색 테두리를 두른 노란 제목. size와 line은 디자인의 px 값이다. */
export function Title({ size, line, stroke, className = '', children }: { size: number; line: number; stroke: number; className?: string; children: ReactNode }) {
  return <h1 className={`title ${className}`} style={{ fontSize: size, lineHeight: `${line}px`, WebkitTextStrokeWidth: stroke }}>{children}</h1>;
}

export function ScreenHeader({ title, backTo = '/home', children }: { title: string; backTo?: string; children?: ReactNode }) {
  const navigate = useNavigate();
  return (
    <header className="screen-header">
      <IconButton icon="back" aria-label={backTo === '/home' ? '홈으로' : '돌아가기'} onClick={() => navigate(backTo)} />
      <Title size={31} line={38} stroke={5}>{title}</Title>
      {children}
    </header>
  );
}

export function CoinAmount({ coins, size = 28 }: { coins: number; size?: number }) {
  return <><img src={UI.coin} alt="" width={size} height={size} /><span className="jua coin-amount">{formatNumber(coins)}</span></>;
}

export const SampleTag = () => <span className="sample-tag">예시</span>;
