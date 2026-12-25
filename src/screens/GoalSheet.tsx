import { BLOCKS, BLOCK_NAMES } from '../assets';
import { Button, IconButton } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { formatNumber } from '../components/parts';
import { stageOf } from '../game/stages';

/** S3 목표 안내 */
export function GoalSheet({ stage, best, onClose, onStart }: { stage: number; best: number; onClose: () => void; onStart: () => void }) {
  const { goals, moves } = stageOf(stage);
  return (
    <Dialog sheet label="스테이지 목표" onClose={onClose}>
      <div className="goal-sheet">
        <div className="goal-head"><h2>스테이지 {stage}</h2><IconButton icon="close" className="flat" aria-label="닫기" onClick={onClose} /></div>
        <p>아래 블록을 모두 모으면 성공이에요</p>
        <div className="goal-panel">
          {goals.map(({ color, count }) => <div key={color} className="goal-block"><img src={BLOCKS[color]} alt={BLOCK_NAMES[color]} /><span className="jua">{count}개</span></div>)}
          <div className="goal-moves"><strong>이동</strong><b className="jua">{moves}</b><span>번 안에</span></div>
        </div>
        <div className="goal-best"><span>내 최고 점수</span><b className="jua">{best ? `${formatNumber(best)}점` : '아직 없어요'}</b></div>
        <Button look="primary" onClick={onStart}>게임 시작</Button>
      </div>
    </Dialog>
  );
}
