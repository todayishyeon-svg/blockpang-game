import type { Stage } from '../game/rules';
import { isStage } from '../game/rules';
import data from './stages.json';

const STAGE_KEYS = ['id', 'kinds', 'moves', 'ice', 'goal', 'stars'];
const GOAL_KEYS = ['score', 'ice', 'collect'];
const hasOnly = (value: object, keys: string[]) => Object.keys(value).every((key) => keys.includes(key));

/** 스테이지 파일의 형식을 검사한다. 번호는 1부터 차례대로여야 하고, 모르는 이름(오타)도 잘못으로 본다. */
export function parseStages(value: unknown): Stage[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error('스테이지 파일은 비어 있지 않은 배열이어야 해요');
  return value.map((stage: unknown, i) => {
    if (!isStage(stage) || stage.id !== i + 1 || !hasOnly(stage, STAGE_KEYS) || !hasOnly(stage.goal, GOAL_KEYS)) {
      throw new Error(`${i + 1}번째 스테이지의 형식이 잘못됐어요`);
    }
    return stage;
  });
}

/** 앱에 들어 있는 스테이지. Firestore에서 읽지 않는다. */
export const STAGES = parseStages(data);
