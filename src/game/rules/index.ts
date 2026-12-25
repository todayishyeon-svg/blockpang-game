/** 게임 규칙의 공개 함수. 화면과 Scene은 여기서만 가져온다. */
export { addMoves, applyMove, createGame, findHint, goalLeft, iceBrokenOf, isStage, useHammer, useShuffle } from './engine';
export { CELLS, COLS, ROWS, areNeighbors, cellAt, colOf, rowOf } from './grid';
export { restore, serialize } from './save';
export type { SavedGame } from './save';
export type { Block, Effect, GameState, Goal, Result, Special, Stage, Status, Step } from './types';
