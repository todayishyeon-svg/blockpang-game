import type { Save } from '../services/save';
import { LAST_STAGE } from '../services/saveData';

export { LAST_STAGE };
const starsOf = (save: Save, id: number) => save.stages[id]?.stars ?? 0;

/** 1번이거나 앞 스테이지를 깼으면 열려 있다. */
export const isOpen = (save: Save, id: number) => id === 1 || starsOf(save, id - 1) > 0;

/** 아직 깨지 않은 첫 스테이지. 모두 깼으면 마지막 스테이지 */
export function currentStage(save: Save): number {
  let id = 1;
  while (id < LAST_STAGE && starsOf(save, id) > 0) id++;
  return id;
}

export const totalScore = (save: Save) => Object.values(save.stages).reduce((sum, { best }) => sum + best, 0);
export const totalStars = (save: Save) => Object.values(save.stages).reduce((sum, { stars }) => sum + stars, 0);

/** 주소의 스테이지 번호. 1~10이 아니면 null */
export function parseStageId(text: string | undefined): number | null {
  const id = /^[1-9]\d?$/.test(text ?? '') ? Number(text) : 0;
  return id >= 1 && id <= LAST_STAGE ? id : null;
}

/** 로그인한 뒤 돌아갈 주소. 다른 사이트로 보내는 주소는 버린다. */
export function safeNext(next: string | null): string {
  if (!next || !URL.canParse(next, window.location.origin)) return '/';
  const { origin, pathname, search } = new URL(next, window.location.origin);
  return origin === window.location.origin && !pathname.startsWith('//') && pathname !== '/start' ? pathname + search : '/';
}
