/** 가로줄, 세로줄, 주변 3x3, 같은 색 전체를 지우는 블록. */
export type Special = 'row' | 'col' | 'bomb' | 'rainbow';

/** 색은 0 빨강, 1 하늘, 2 초록, 3 주황, 4 노랑, 5 보라. 무지개는 색이 없어 NO_COLOR(-1)다. */
export interface Block { color: number; special: Special | null }

export interface Goal {
  score?: number;
  /** 깰 얼음 수. */
  ice?: number;
  /** 색 번호마다 제거할 수. */
  collect?: Record<string, number>;
}

export interface Stage {
  id: number;
  /** 쓰는 색의 수. 5면 보라를 뺀다. */
  kinds: 5 | 6;
  moves: number;
  /** 처음에 깔리는 얼음 수. */
  ice: number;
  goal: Goal;
  /** 별 2개와 3개의 기준 점수. */
  stars: [number, number];
}

export type Status = 'playing' | 'won' | 'lost';

/** 칸 번호는 row * 7 + col이다. 모든 값은 JSON으로 저장할 수 있다. */
export interface GameState {
  stage: Stage;
  /** 난수 생성기의 상태. 같은 상태에서 같은 행동을 하면 결과도 같다. */
  rng: number;
  board: Block[];
  ice: boolean[];
  moves: number;
  /** 이동 +3을 썼는지. */
  movesAdded: boolean;
  /** 남은 이동 보너스를 포함한 점수. */
  score: number;
  /** 점수에 들어 있는 남은 이동 보너스. 성공하기 전에는 0이다. */
  bonus: number;
  /** 색 번호마다 지금까지 제거한 수. */
  collected: number[];
  status: Status;
  stars: 0 | 1 | 2 | 3;
}

/** 특수 블록 하나가 발동한 기록. color는 무지개가 고른 색이고, 판 전체를 지우면 null이다. */
export interface Effect { cell: number; special: Special; cells: number[]; color?: number | null }

/** 애니메이션이 차례대로 재생할 기록. remove부터 fill까지가 연쇄 한 단계다. */
export type Step =
  | { type: 'swap'; from: number; to: number }
  | { type: 'remove'; chain: number; cells: number[]; effects: Effect[]; iceBroken: number[]; score: number }
  | { type: 'create'; blocks: { cell: number; block: Block }[]; score: number }
  | { type: 'fall'; blocks: { from: number; to: number }[] }
  | { type: 'fill'; blocks: { cell: number; block: Block }[] }
  /** rebuilt가 true면 섞을 수 없어 새로 만든 판이다. */
  | { type: 'shuffle'; board: Block[]; rebuilt: boolean };

/** ok가 false면 할 수 없는 행동이다. 이때 state는 받은 상태 그대로이고 steps는 비어 있다. */
export interface Result { ok: boolean; state: GameState; steps: Step[] }
