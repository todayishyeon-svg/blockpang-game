import type { Birth, Cell, Rng, Tile } from './rules/board';
import {
  RAINBOW, ROWS, createGrid, findMove, findRuns, gridOf, indexMap, randomColor, resolveRuns, seededRng, shuffled, spreadBlasts, tilesOf,
} from './rules/board';
import type { Goal } from './stages';
import { stageOf } from './stages';

/** 이어하기에 필요한 만큼의 판. */
export interface SavedRun { stage: number; moves: number; score: number; goals: Goal[]; continued: boolean; tiles: Tile[] }

export interface ViewTile extends Tile { popping: boolean; jumping: boolean }
export interface Burst { color: number; row: number; col: number }
export interface Beam { x: number; y: number; w: number; h: number; r: number }

export interface GameView {
  stage: number;
  moves: number;
  score: number;
  goals: Goal[];
  tiles: ViewTile[];
  selected: number;
  hint: [Cell, Cell] | null;
  combo: number;
  /** 지울 때마다 늘어난다. 터지는 효과를 처음부터 다시 틀 때 쓴다. */
  wave: number;
  bursts: Burst[];
  beams: Beam[];
  hammerArmed: boolean;
  tutorial: boolean;
  status: 'playing' | 'won' | 'lost';
}

export interface GameEvents {
  onItemUsed(item: 'hammer' | 'shuffle'): void;
  onTurnEnd(run: SavedRun): void;
  onWin(run: SavedRun): void;
  onAutoShuffle(): void;
}

export interface GameOptions { stage: number; run?: SavedRun | null; tutorial?: boolean; rng?: Rng; events: GameEvents }

const CELL = 48;
const HINT_AFTER = 5000;

const viewTiles = (tiles: Tile[]): ViewTile[] => tiles.map((t) => ({ ...t, popping: false, jumping: false }));

function newView(stage: number, tutorial: boolean, run?: SavedRun | null): GameView {
  const { moves, goals } = run ?? stageOf(stage);
  return {
    stage, moves, goals: goals.map((g) => ({ ...g })), score: run?.score ?? 0,
    tiles: viewTiles(run?.tiles ?? tilesOf(createGrid(seededRng(stage * 7919 + 13)))),
    selected: -1, hint: null, combo: 0, wave: 0, bursts: [], beams: [], hammerArmed: false, tutorial, status: 'playing',
  };
}

/** 한 판의 진행. React는 subscribe와 getView로 단계마다 바뀐 모습만 받는다. */
export class GameSession {
  private view: GameView;
  private continued: boolean;
  private readonly listeners = new Set<() => void>();
  private readonly events: GameEvents;
  private readonly rng: Rng;
  private busy = false;
  private paused = false;
  private stopped = false;
  private lastTouch = Date.now();
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor({ stage, run, tutorial = false, rng = Math.random, events }: GameOptions) {
    this.view = newView(stage, tutorial, run);
    this.continued = run?.continued ?? false;
    this.rng = rng;
    this.events = events;
    if (tutorial) this.view.hint = this.findHint();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getView = () => this.view;

  start() {
    this.stopped = false;
    this.lastTouch = Date.now();
    this.timer = setInterval(() => {
      const { hint, tutorial, status } = this.view;
      if (this.busy || this.paused || hint || tutorial || status !== 'playing' || Date.now() - this.lastTouch < HINT_AFTER) return;
      this.set({ hint: this.findHint() });
    }, 1000);
  }

  /** 화면을 떠난다. 움직이던 차례는 기다림 없이 끝까지 계산해서 결과를 저장한다. */
  stop() {
    this.stopped = true;
    clearInterval(this.timer);
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.lastTouch = Date.now();
  }

  get isBusy() {
    return this.busy;
  }

  toRun(): SavedRun {
    const { stage, moves, score, goals, tiles } = this.view;
    return { stage, moves, score, goals, continued: this.continued, tiles: tiles.map(({ color, row, col, special }) => ({ color, row, col, special })) };
  }

  restart() {
    if (this.busy) return;
    this.continued = false;
    this.view = newView(this.view.stage, false);
    this.touch();
  }

  tap(i: number) {
    if (!this.canPlay()) return;
    this.touch();
    if (this.view.hammerArmed) {
      void this.hammer(i);
      return;
    }
    const { selected, tiles } = this.view;
    const a = tiles[selected];
    const b = tiles[i];
    if (a && Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1) void this.swap(selected, i);
    else this.set({ selected: selected === i ? -1 : i });
  }

  swipe(i: number, rowStep: number, colStep: number) {
    if (!this.canPlay() || this.view.hammerArmed) return;
    this.touch();
    const { row, col } = this.view.tiles[i];
    const j = indexMap(this.view.tiles)[row + rowStep]?.[col + colStep] ?? -1;
    if (j >= 0) void this.swap(i, j);
  }

  toggleHammer() {
    if (!this.canPlay()) return;
    this.touch();
    this.set({ hammerArmed: !this.view.hammerArmed, selected: -1, tutorial: false });
  }

  async shuffle() {
    if (!this.canPlay()) return;
    this.busy = true;
    this.events.onItemUsed('shuffle');
    this.set({ hammerArmed: false, selected: -1, hint: null, tutorial: false, tiles: viewTiles(shuffled(this.view.tiles, this.rng)) });
    await this.wait(620);
    await this.settle([], 0);
  }

  private canPlay() {
    return !this.busy && !this.paused && this.view.status === 'playing';
  }

  private set(patch: Partial<GameView>) {
    this.view = { ...this.view, ...patch };
    this.listeners.forEach((notify) => notify());
  }

  private touch() {
    this.lastTouch = Date.now();
    this.set(this.view.tutorial ? {} : { hint: null });
  }

  private wait(ms: number) {
    return this.stopped ? Promise.resolve() : new Promise<void>((done) => setTimeout(done, ms));
  }

  private findHint() {
    return findMove(gridOf(this.view.tiles));
  }

  private swapCells(a: number, b: number) {
    const { tiles } = this.view;
    const [A, B] = [tiles[a], tiles[b]];
    this.set({ selected: -1, tiles: tiles.map((t, i) => (i === a ? { ...A, row: B.row, col: B.col } : i === b ? { ...B, row: A.row, col: A.col } : t)) });
  }

  private async swap(a: number, b: number) {
    this.busy = true;
    const colors = [this.view.tiles[a].color, this.view.tiles[b].color];
    this.swapCells(a, b);
    await this.wait(170);
    const rainbow = colors.includes(RAINBOW);
    if (!rainbow && !findRuns(gridOf(this.view.tiles)).length) {
      this.swapCells(a, b);
      await this.wait(250);
      this.busy = false;
      return;
    }
    this.set({ moves: this.view.moves - 1, tutorial: false, hint: null });
    if (rainbow) {
      const target = colors[0] === RAINBOW ? colors[1] : colors[0];
      const hit = new Set([a, b]);
      this.view.tiles.forEach((t, i) => {
        if (target === RAINBOW || t.color === target) hit.add(i);
      });
      await this.clear(hit, [], 1);
    }
    await this.settle([a, b], rainbow ? 1 : 0);
  }

  private async hammer(i: number) {
    this.busy = true;
    this.events.onItemUsed('hammer');
    this.set({ hammerArmed: false });
    await this.clear(new Set([i]), [], 1);
    await this.settle([], 1);
  }

  /** 더 맞춰지는 줄이 없을 때까지 지우고 차례를 끝낸다. */
  private async settle(preferred: number[], combo: number) {
    for (;;) {
      const map = indexMap(this.view.tiles);
      const runs = findRuns(gridOf(this.view.tiles, map));
      if (!runs.length) break;
      combo++;
      const { hit, births } = resolveRuns(runs, map, preferred);
      await this.clear(hit, births, combo);
    }
    if (combo > 1) await this.wait(300);
    const won = this.view.goals.every((g) => g.count <= 0);
    const lost = !won && this.view.moves <= 0;
    this.lastTouch = Date.now();
    this.set({ combo: 0, hint: null, status: won ? 'won' : lost ? 'lost' : 'playing' });
    if (won) this.events.onWin(this.toRun());
    else {
      if (!lost && !this.findHint()) {
        this.set({ tiles: viewTiles(shuffled(this.view.tiles, this.rng)) });
        this.events.onAutoShuffle();
        await this.wait(620);
      }
      this.events.onTurnEnd(this.toRun());
    }
    this.busy = false;
  }

  private async clear(start: Set<number>, births: Birth[], combo: number) {
    const before = this.view.tiles;
    const map = indexMap(before);
    const { hit, blasts } = spreadBlasts(before, map, start);
    const goals = this.view.goals.map((g) => ({ ...g, count: Math.max(0, g.count - [...hit].filter((i) => before[i].color === g.color).length) }));
    const bursts = [...hit].filter((i) => before[i].color >= 0).map((i) => ({ color: before[i].color, row: before[i].row, col: before[i].col }));
    const beams = blasts.map(({ kind, row, col }): Beam => {
      if (kind === 'h') return { x: 0, y: row * CELL + 14, w: 336, h: 20, r: 10 };
      if (kind === 'v') return { x: col * CELL + 14, y: 0, w: 20, h: 384, r: 10 };
      return { x: (col - 1) * CELL, y: (row - 1) * CELL, w: 144, h: 144, r: 72 };
    });
    const born = new Map(births);
    this.set({
      goals, bursts, beams, combo, wave: this.view.wave + 1, score: this.view.score + hit.size * 60 * combo,
      tiles: before.map((t, i) => {
        const kind = born.get(i);
        if (kind === 'rainbow') return { ...t, color: RAINBOW, special: '' };
        if (kind) return { ...t, special: kind };
        return hit.has(i) ? { ...t, popping: true } : t;
      }),
    });
    await this.wait(250);

    // 지운 블록을 판 위로 올려 새 색을 주고, 모든 열을 아래로 채운다.
    const target = new Map<number, number>();
    const above = new Map<number, number>();
    for (let k = 0; k < map[0].length; k++) {
      const alive: number[] = [];
      const dead: number[] = [];
      for (let r = ROWS - 1; r >= 0; r--) (hit.has(map[r][k]) && !born.has(map[r][k]) ? dead : alive).push(map[r][k]);
      dead.forEach((i, j) => above.set(i, -1 - j));
      [...alive, ...dead].forEach((i, j) => target.set(i, ROWS - 1 - j));
    }
    this.set({
      tiles: this.view.tiles.map((t, i) => (above.has(i) ? { ...t, popping: false, jumping: true, special: '', color: randomColor(this.rng), row: above.get(i)! } : t)),
    });
    await this.wait(40);
    this.set({ tiles: this.view.tiles.map((t, i) => ({ ...t, jumping: false, row: target.get(i)! })) });
    await this.wait(290);
    this.set({ bursts: [], beams: [] });
    await this.wait(20);
  }
}
