import data from '../data/sampleStages.json';

// 임시 화면이 쓰는 디자인 예시 목표. 실제 스테이지는 src/data/stages.ts에 있다.

export interface Goal { color: number; count: number }
export interface Stage { stage: number; moves: number; goals: Goal[] }

export const STAGES: Stage[] = data;
export const LAST_STAGE = STAGES.length;
export const stageOf = (stage: number) => STAGES[stage - 1];
