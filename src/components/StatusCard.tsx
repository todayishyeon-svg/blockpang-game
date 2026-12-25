import type { ReactNode } from 'react';
import { BLOCKS, UI } from '../assets';

/** 불러오는 중이거나 실패했을 때 내용 대신 보여 준다. children에는 다시 시도 버튼을 넣는다. */
export function StatusCard({ failed, children }: { failed?: string; children?: ReactNode }) {
  return failed
    ? <section role="alert" className="card status-card"><img src={UI.sad} alt="" /><p>{failed}</p>{children}</section>
    : <section role="status" className="card status-card loading"><img src={BLOCKS[1]} alt="" /><p>불러오는 중이에요</p></section>;
}
