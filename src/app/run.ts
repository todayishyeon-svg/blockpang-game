/** 한 판의 시작부터 결과까지. 규칙은 game/rules가, 저장은 services가 맡는다. */
import { STAGES } from '../data/stages';
import { addMoves, createGame } from '../game/rules';
import type { RunReward, RunStatus, Session } from '../services/local';
import { localGuideSeen, localSave, localSession } from '../services/local';
import type { RunResult, Save } from '../services/save';
import { finishRun, getSaveState, spendItems } from '../services/save';
import { addRun, coinsOf } from '../services/saveData';

const NO_ITEMS = { hammer: 0, shuffle: 0 };
const STATUS = { playing: 'playing', won: 'cleared', lost: 'failed' } as const satisfies Record<string, RunStatus>;

const newRunId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export const readRun = (uid: string) => localSession(uid).read();
export const isRunDamaged = (uid: string) => localSession(uid).damaged();

/** 한 번이라도 움직였거나 아이템을 쓴 판. 아니면 버려도 잃을 것이 없다. */
export const isTouched = ({ game, used }: Session) => game.moves !== game.stage.moves || game.movesAdded || game.score > 0 || used.hammer + used.shuffle > 0;

/** /play에 들어왔을 때 먼저 할 일. ready면 바로 게임을 연다. */
export type Entry = { kind: 'ready' | 'damaged' | 'cleared' | 'failed' } | { kind: 'other'; stage: number; moves: number };
export function checkEntry(uid: string, stageId: number): Entry {
  const saved = readRun(uid);
  if (!saved) return { kind: isRunDamaged(uid) ? 'damaged' : 'ready' };
  const { status, game } = saved;
  if (game.stage.id === stageId) return { kind: status === 'playing' ? 'ready' : status };
  return status === 'playing' && isTouched(saved) ? { kind: 'other', stage: game.stage.id, moves: game.moves } : { kind: 'ready' };
}

/** 새 시드와 새 번호로 만든 판. rev가 0이면 아직 저장하지 않았다. */
function newRun(stageId: number): Session {
  const seed = Math.floor(Math.random() * 2 ** 32);
  return { runId: newRunId(), seed, rev: 0, status: 'playing', game: createGame(STAGES[stageId - 1], seed), used: NO_ITEMS, reward: null };
}

/** 저장할 때마다 번호를 올린다. 다른 탭이 그사이 저장했는지 이 번호로 안다. */
function write(uid: string, run: Session): Session {
  const next = { ...run, rev: run.rev + 1 };
  localSession(uid).write(next);
  return next;
}

/** 이 스테이지에서 하던 판, 없으면 새 판. 저장은 하지 않아서 화면을 그리는 중에 불러도 된다. */
export function openRun(uid: string, stageId: number): Session {
  const saved = readRun(uid);
  return saved?.status === 'playing' && saved.game.stage.id === stageId ? saved : newRun(stageId);
}

/** 새 판이면 앞 판을 정리하고 저장한다. 이어서 하는 판은 그대로 둔다. */
export function beginRun(uid: string, run: Session): Session {
  if (run.rev > 0) return run;
  dropRun(uid);
  return write(uid, run);
}

/** 하던 판을 버리고 새 시드로 다시 시작한다. */
export const restartRun = (uid: string, stageId: number) => beginRun(uid, newRun(stageId));

/** 손가락 안내를 보여 줄 첫 판인지. 깬 기록이 없는 1번 스테이지에서 한 번만 보여 준다. */
export const isFirstRun = (uid: string, stageId: number, save: Save) => stageId === 1 && Object.keys(save.stages).length === 0 && !localGuideSeen(uid).read();

const resultOf = ({ runId, game, used }: Session): RunResult => ({
  runId, stage: game.stage.id, cleared: game.status === 'won', score: game.score, stars: game.stars,
  usedItem: used.hammer + used.shuffle > 0 || game.movesAdded,
});

/** 하던 판을 버린다. 그 판에서 아이템을 썼으면 쓴 개수를 서버에 보낸다. 끝난 판은 이미 반영했으므로 지우기만 한다. */
export function dropRun(uid: string) {
  const saved = readRun(uid);
  if (saved?.status === 'playing') void finishRun(resultOf(saved));
  localSession(uid).remove();
}

/** 끝났거나 손상된 판만 지운다. 다른 탭에서 하고 있는 판은 건드리지 않는다. */
export function closeRun(uid: string) {
  if (readRun(uid)?.status !== 'playing') localSession(uid).remove();
}

/** 저장된 판이 이 탭에서 마지막으로 저장한 그대로인지. 아니면 다른 탭이 바꿨다. */
export function isMine(uid: string, run: Session): boolean {
  const saved = readRun(uid);
  return saved?.runId === run.runId && saved.rev === run.rev;
}

/** 이 판을 깨서 새로 받는 것. 반영하기 전에 계산한다. */
function rewardOf(uid: string, result: RunResult): RunReward {
  const save = localSave(uid).read()?.save ?? getSaveState().save;
  if (!save) return { coins: 0, newStars: 0, isBest: false };
  const old = save.stages[result.stage];
  return {
    coins: coinsOf(addRun(save, result)) - coinsOf(save), newStars: Math.max(0, result.stars - (old?.stars ?? 0)), isBest: result.score > (old?.best ?? 0),
  };
}

/** 움직임의 결과가 정해질 때마다 부른다. 새로 쓴 아이템과 판을 함께 저장하고, 끝난 판이면 세이브에도 반영한다. 다른 탭이 바꾼 판이면 저장하지 않고 null을 돌려준다. */
export function keepRun(uid: string, run: Session): Session | null {
  const before = readRun(uid);
  if (!before || !isMine(uid, run)) return null;
  // 아이템을 먼저 뺀다. 여기서 창이 닫혀도 쓴 아이템이 되돌아오지 않는다.
  spendItems({ hammer: run.used.hammer - before.used.hammer, shuffle: run.used.shuffle - before.used.shuffle });
  const status = STATUS[run.game.status];
  const saved = write(uid, { ...run, status, reward: status === 'cleared' ? rewardOf(uid, resultOf(run)) : null });
  if (status !== 'playing') void finishRun(resultOf(saved));
  return saved;
}

/** 실패한 판에 이동 +3을 쓴다. 실패는 이미 반영했으므로 이어지는 판에는 새 번호를 준다. */
export function continueRun(uid: string) {
  const saved = readRun(uid);
  const save = localSave(uid).read()?.save;
  if (!saved || !save || save.bought.moves <= save.used.moves) return;
  const result = addMoves(saved.game);
  if (!result.ok) return;
  spendItems({ moves: 1 });
  write(uid, { ...saved, runId: newRunId(), status: 'playing', game: result.state, used: NO_ITEMS });
}
