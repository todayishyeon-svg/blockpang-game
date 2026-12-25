import { useNavigate } from 'react-router';
import { useStage } from '../app/hooks';
import { dropRun } from '../app/run';
import { Button, IconButton } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { formatNumber } from '../components/parts';
import { STAGES } from '../data/stages';
import { GoalBlocks, goalItems } from './goals';

/** S3 목표 안내. 홈 위에 올라온다. */
export function GoalSheet() {
  const { uid, stageId, save } = useStage();
  const navigate = useNavigate();
  const stage = STAGES[stageId - 1];
  const best = save.stages[stageId]?.best ?? 0;
  const close = () => navigate('/', { replace: true });
  const start = () => {
    dropRun(uid);
    navigate(`/play/${stageId}`, { replace: true });
  };
  return (
    <Dialog sheet label="스테이지 목표" onClose={close}>
      <div className="goal-sheet">
        <div className="goal-head"><h2>스테이지 {stageId}</h2><IconButton icon="close" className="flat" aria-label="닫기" onClick={close} /></div>
        <p>아래 목표를 모두 채우면 성공이에요</p>
        <div className="goal-panel">
          <GoalBlocks items={goalItems(stage.goal)} />
          <div className="goal-moves"><strong>이동</strong><b className="jua">{stage.moves}</b><span>번 안에</span></div>
        </div>
        <div className="goal-best"><span>내 최고 점수</span><b className="jua">{best ? `${formatNumber(best)}점` : '아직 없어요'}</b></div>
        <Button look="primary" onClick={start}>게임 시작</Button>
      </div>
    </Dialog>
  );
}
