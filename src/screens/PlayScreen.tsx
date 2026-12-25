import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useStage } from '../app/hooks';
import { dropRun, keepRun, openRun } from '../app/run';
import { UI } from '../assets';
import { Button } from '../components/Button';
import { Frame } from '../components/Frame';
import { formatNumber } from '../components/parts';
import { SaveNotice } from '../components/SaveNotice';
import type { GameState, Status } from '../game/rules';
import { applyMove, findHint, iceBrokenOf } from '../game/rules';
import './MessageScreens.css';

/** 힌트대로 한 번 움직인다. */
function autoMove(game: GameState): GameState {
  const hint = findHint(game);
  return hint ? applyMove(game, hint.from, hint.to).state : game;
}

/** 목표에 가장 가까워지는 곳으로 한 번 움직인다. 칸 번호는 오른쪽이 +1, 아래가 +7이다. */
function bestMove(game: GameState): GameState {
  const value = (state: GameState) => state.score + 100 * iceBrokenOf(state)
    + Object.entries(state.stage.goal.collect ?? {}).reduce((sum, [color, count]) => sum + 50 * Math.min(count, state.collected[Number(color)]), 0);
  const nexts = game.board.flatMap((_, cell) => [cell + 1, cell + 7].map((to) => applyMove(game, cell, to))).filter(({ ok }) => ok);
  return nexts.reduce((best, { state }) => (value(state) > value(best) ? state : best), game);
}

/** S4 자리. 게임판은 다음 단계에서 Phaser로 붙인다. 개발 서버에서는 앞뒤 화면을 확인하도록 규칙 엔진이 대신 둔다. */
export function PlayScreen() {
  const { uid, stageId } = useStage();
  const navigate = useNavigate();
  const [run, setRun] = useState(() => openRun(uid, stageId));
  // 이미 진 판으로 들어왔을 때만 보낸다. 여기서 끝난 판의 이동은 finish가 맡는다.
  const [lost] = useState(run.game.status === 'lost');
  if (lost) return <Navigate to={`/fail/${stageId}`} replace />;

  const finish = (next: typeof run) => {
    const summary = keepRun(uid, next);
    if (summary) navigate(`/result/${stageId}`, { replace: true, state: summary });
    else if (next.game.status === 'lost') navigate(`/fail/${stageId}`, { replace: true });
    else setRun(next);
  };
  /** 원하는 결과가 나올 때까지 새 판을 둔다. */
  const playUntil = (wanted: Status, move: typeof autoMove) => {
    let next = run;
    for (let tries = 0; tries < 100; tries++) {
      let { game } = next;
      while (game.status === 'playing') game = move(game);
      if (game.status === wanted) return finish({ ...next, game });
      if (tries === 0) dropRun(uid);
      next = openRun(uid, stageId);
    }
  };

  const { game } = run;
  return (
    <Frame rays={{ size: 900, top: -50, opacity: 0.4 }}>
      <section className="card message-card">
        <img src={UI.star} alt="" width={96} height={96} />
        <h1>스테이지 {stageId}</h1>
        <p className="soft">게임판을 준비하고 있어요<br />남은 이동 {game.moves}번, {formatNumber(game.score)}점</p>
        <SaveNotice />
        {import.meta.env.DEV && (
          <>
            <Button onClick={() => finish({ ...run, game: autoMove(game) })}>한 번 움직이기 (개발용)</Button>
            <Button onClick={() => playUntil('won', bestMove)}>성공할 때까지 두기 (개발용)</Button>
            <Button onClick={() => playUntil('lost', autoMove)}>실패할 때까지 두기 (개발용)</Button>
          </>
        )}
        <Button look="primary" onClick={() => navigate('/', { replace: true })}>홈</Button>
      </section>
    </Frame>
  );
}
