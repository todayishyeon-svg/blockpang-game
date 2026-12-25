/** 한 판의 시작부터 결과까지. 규칙은 game/rules가, 저장은 services가 맡는다. */
import { STAGES } from '../data/stages';
import { addMoves, createGame } from '../game/rules';
import type { Session } from '../services/local';
import { localGuideSeen, localSession } from '../services/local';
import type { Save } from '../services/save';
import { coinsOf, finishRun, getSaveState } from '../services/save';
import { isCount, isRecord } from '../services/saveData';

/** 성공 화면이 보여 주는 값. 새로고침해도 남도록 방문 기록에 담는다. */
export interface RunSummary { uid: string; stage: number; score: number; stars: number; coins: number; newStars: number; isBest: boolean }

const newRunId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export const readRun = (uid: string) => localSession(uid).read();

/** 이 스테이지에서 하던 판, 없으면 새 판. 새 판은 한 번 움직일 때까지 저장하지 않는다. */
export function openRun(uid: string, stageId: number): Session {
  const saved = readRun(uid);
  return saved?.game.stage.id === stageId ? saved : { runId: newRunId(), game: createGame(STAGES[stageId - 1], Math.floor(Math.random() * 2 ** 32)), used: { hammer: 0, shuffle: 0 } };
}

/** 손가락 안내를 보여 줄 첫 판인지. 깬 기록이 없는 1번 스테이지에서 한 번만 보여 준다. */
export const isFirstRun = (uid: string, stageId: number, save: Save) => stageId === 1 && Object.keys(save.stages).length === 0 && !localGuideSeen(uid).read();

/** 같은 판은 finishRun이 한 번만 반영한다. */
function report({ runId, game, used }: Session) {
  void finishRun({
    runId, stage: game.stage.id, cleared: game.status === 'won', score: game.score, stars: game.stars,
    used: { ...used, moves: game.movesAdded ? 1 : 0 },
  });
}

/** 하던 판을 버린다. 그 판에서 쓴 아이템은 세이브에 남긴다. */
export function dropRun(uid: string) {
  const saved = readRun(uid);
  if (saved) report(saved);
  localSession(uid).remove();
}

/** 움직임 하나가 끝날 때마다 부른다. 깬 판이면 결과를 돌려준다. */
export function keepRun(uid: string, run: Session): RunSummary | null {
  const { game } = run;
  if (readRun(uid)?.runId !== run.runId) dropRun(uid);
  if (game.status !== 'won') {
    localSession(uid).write(run);
    if (game.status === 'lost') report(run);
    return null;
  }
  const before = getSaveState().save;
  report(run);
  localSession(uid).remove();
  const after = getSaveState().save;
  const { id } = game.stage;
  const old = before?.stages[id];
  return {
    uid, stage: id, score: game.score, stars: game.stars, isBest: game.score > (old?.best ?? 0),
    newStars: Math.max(0, game.stars - (old?.stars ?? 0)), coins: before && after ? coinsOf(after) - coinsOf(before) : 0,
  };
}

/** 실패한 판에 이동 +3을 쓴다. 실패는 이미 반영했으므로 이어지는 판에는 새 번호를 준다. */
export function continueRun(uid: string): boolean {
  const saved = readRun(uid);
  const result = saved && addMoves(saved.game);
  if (!result?.ok) return false;
  localSession(uid).write({ runId: newRunId(), game: result.state, used: { hammer: 0, shuffle: 0 } });
  return true;
}

export function parseSummary(value: unknown, uid: string, stageId: number): RunSummary | null {
  if (!isRecord(value) || value.uid !== uid || value.stage !== stageId || typeof value.isBest !== 'boolean') return null;
  const { score, stars, coins, newStars, isBest } = value;
  return isCount(score) && isCount(stars, 3) && stars > 0 && isCount(coins) && isCount(newStars, 3) ? { uid, stage: stageId, score, stars, coins, newStars, isBest } : null;
}
