/** React와 Phaser를 잇는 이벤트 통로. PRD "이벤트 목록"과 같다. */
import type { GameState, Goal } from './rules';

export type Item = 'hammer' | 'shuffle';
/** 이번 판에서 쓴 아이템 수. 이동 +3은 GameState.movesAdded가 안다. */
export type UsedItems = Record<Item, number>;
export interface Sounds { bgm: boolean; sfx: boolean; vibration: boolean }

/** game에 스테이지가 들어 있다. 이어할 때는 하던 판, 아니면 새 판이다. */
export interface GameStart { game: GameState; used: UsedItems; sounds: Sounds; /** 손가락 안내를 보여 준다. */ guide: boolean }
export interface Hud { score: number; moves: number; /** 채운 목표는 0으로 남는다. */ left: Goal }
export interface Turn { game: GameState; used: UsedItems }
export interface GameEnd { score: number; stars: number; used: UsedItems }

export interface BusEvents {
  'game:start': [GameStart];
  /** 망치는 고르기를 켜고 끈다. 섞기는 바로 쓴다. */
  'game:use-item': [Item];
  'game:pause': [];
  'game:resume': [];
  /** 점수, 남은 이동, 남은 목표가 바뀔 때만 온다. */
  'hud:changed': [Hud];
  /** 판정이 끝나면 애니메이션보다 먼저 온다. 도중에 새로고침해도 기록이 남게 하려는 것이다. */
  'turn:ended': [Turn];
  /** 마지막 애니메이션까지 끝난 뒤에 온다. */
  'game:cleared': [GameEnd];
  'game:failed': [GameEnd];
}

const listeners: { [K in keyof BusEvents]: Set<(...payload: BusEvents[K]) => void> } = {
  'game:start': new Set(), 'game:use-item': new Set(), 'game:pause': new Set(), 'game:resume': new Set(),
  'hud:changed': new Set(), 'turn:ended': new Set(), 'game:cleared': new Set(), 'game:failed': new Set(),
};

export const bus = {
  /** 등록을 해제하는 함수를 돌려준다. */
  on<K extends keyof BusEvents>(type: K, listener: (...payload: BusEvents[K]) => void): () => void {
    listeners[type].add(listener);
    return () => void listeners[type].delete(listener);
  },
  emit<K extends keyof BusEvents>(type: K, ...payload: BusEvents[K]): void {
    // 듣는 도중에 해제하거나 새로 등록해도 이번 차례는 그대로 돈다.
    for (const listener of [...listeners[type]]) listener(...payload);
  },
  count: (type: keyof BusEvents) => listeners[type].size,
};
