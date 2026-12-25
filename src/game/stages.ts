import data from '../data/stages.json';

export interface Goal { color: number; count: number }
export interface Stage { stage: number; moves: number; goals: Goal[] }

export const STAGES: Stage[] = data;
export const LAST_STAGE = STAGES.length;
export const stageOf = (stage: number) => STAGES[stage - 1];
