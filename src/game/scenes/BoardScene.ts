import * as Phaser from 'phaser';
import type { GameStart, Hud, Item } from '../bus';
import { bus } from '../bus';
import type { Block, Effect, GameState, Result, Step } from '../rules';
import { CELLS, COLS, ROWS, applyMove, areNeighbors, cellAt, colOf, findHint, goalLeft, rowOf, useHammer as hammerAt, useShuffle as shuffleAll } from '../rules';
import { GameSound } from '../sound';
import { ART, BOARD, RIM, blockOf, frameOf, makeArt, readColor } from './art';

/** 캔버스의 디자인 크기. 판 아래 여백까지 덮어서 연쇄 문구를 그 자리에 띄운다. */
export const VIEW = { width: 375, height: 590 };
const CELL = 48;
/** 첫 칸의 왼쪽 위. */
const LEFT = 19.5;
const TOP = 10;
const SWIPE = 14;
const HINT_AFTER = 5000;

/** PRD "조작과 반응"의 길이(밀리초). 낙하는 표에 없어 정한 값이다. */
const TIME = { swap: 150, wrong: 250, pop: 250, chain: 400, special: 350, hint: 1000, shuffle: 600, win: 1500, fall: 200, lose: 500 };
/** 동작 줄이기에서 넘지 않는 길이. */
const REDUCED = 100;
const MAX_SHARDS = 72;
const SHARD_LIFE = 520;

const DEPTH = { board: 0, ring: 1, block: 2, popping: 3, ice: 4, rim: 5, effect: 6, friend: 6, shard: 7, text: 8, finger: 9 };

type Sprite = Phaser.GameObjects.Image;
const middleOf = (cell: number) => ({ x: LEFT + (colOf(cell) + 0.5) * CELL, y: TOP + (rowOf(cell) + 0.5) * CELL });
const inOrder = Array.from({ length: CELLS }, (_, cell) => cell);

/** 퍼즐판. 판정은 rules가 하고, 여기서는 돌려받은 기록을 차례대로 보여 준다. */
export class BoardScene extends Phaser.Scene {
  private state!: GameState;
  private used = { hammer: 0, shuffle: 0 };
  /** 지금 화면에 보이는 만큼의 점수와 목표. 기록을 재생하면서 state를 따라간다. */
  private shown!: Pick<GameState, 'stage' | 'score' | 'bonus' | 'moves' | 'ice' | 'collected'>;
  private lastHud = '';

  private sprites: (Sprite | null)[] = [];
  private spare: Sprite[] = [];
  private iceSprites: Sprite[] = [];
  private rings: Sprite[] = [];
  private friends: Sprite[] = [];
  private finger!: Sprite;
  private chain!: Phaser.GameObjects.Container;
  private shards!: Phaser.Physics.Arcade.Group;

  private busy = true;
  private paused = false;
  private hidden = false;
  private armed = false;
  private guide = false;
  private selected: number | null = null;
  private press: { id: number; cell: number; x: number; y: number } | null = null;
  private hintTimer: Phaser.Time.TimerEvent | null = null;
  private wiggling: Sprite[] = [];

  private audio = new GameSound({ bgm: false, sfx: false, vibration: false });
  private off: (() => void)[] = [];
  private closed = false;

  /** ratio는 화면 배율, onReady는 판을 받을 준비가 됐을 때 한 번 불린다. */
  constructor(private readonly ratio: number, private readonly onReady: () => void) {
    super('board');
  }

  create() {
    // StrictMode에서는 준비되기 전에 버려지기도 한다.
    if (this.closed) return;
    makeArt(this.textures, this.ratio);
    // 배율만큼 큰 캔버스에 그리고, 좌표는 디자인의 px을 그대로 쓴다.
    this.cameras.main.setOrigin(0, 0).setZoom(this.ratio);
    const sheet = (key: string, depth: number) => this.add.image(VIEW.width / 2, 202, key).setScale(1 / this.ratio).setDepth(depth);
    sheet(BOARD, DEPTH.board);
    sheet(RIM, DEPTH.rim);
    this.iceSprites = inOrder.map((cell) => this.picture('ice', DEPTH.ice, middleOf(cell)).setVisible(false));
    this.rings = [0, 1].map(() => this.picture('ring', DEPTH.ring).setVisible(false));
    this.friends = [0, 1].map((color) => this.picture(`friend:${color}`, DEPTH.friend).setAngle(color ? 7 : -7));
    this.finger = this.picture('finger', DEPTH.finger).setOrigin(0.3, 0.05).setVisible(false);
    this.chain = this.makeChainText();
    this.shards = this.physics.add.group({ maxSize: MAX_SHARDS });
    this.placeBelow();

    this.input.on('pointerdown', this.onDown, this);
    this.input.on('pointermove', this.onMove, this);
    this.input.on('pointerup', this.onUp, this);
    const { events } = this.game;
    events.on(Phaser.Core.Events.HIDDEN, this.onHidden, this);
    events.on(Phaser.Core.Events.VISIBLE, this.onVisible, this);
    window.addEventListener('pointerdown', this.findCanvas, true);
    window.addEventListener('pointerup', this.audio.unlock);
    window.addEventListener('keyup', this.audio.unlock);
    window.addEventListener('resize', this.placeBelow);
    this.off = [
      bus.on('game:start', (start) => this.begin(start)),
      bus.on('game:use-item', (item) => this.pickItem(item)),
      bus.on('game:pause', () => this.setPaused(true)),
      bus.on('game:resume', () => this.setPaused(false)),
      () => events.off(Phaser.Core.Events.HIDDEN, this.onHidden, this),
      () => events.off(Phaser.Core.Events.VISIBLE, this.onVisible, this),
      () => window.removeEventListener('pointerdown', this.findCanvas, true),
      () => window.removeEventListener('pointerup', this.audio.unlock),
      () => window.removeEventListener('keyup', this.audio.unlock),
      () => window.removeEventListener('resize', this.placeBelow),
    ];
    // game.destroy는 shutdown 없이 destroy만 알린다.
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.close, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.close, this);
    this.onReady();
  }

  /** 등록한 이벤트와 타이머를 모두 해제한다. 여러 번 불러도 된다. */
  close() {
    if (this.closed) return;
    this.closed = true;
    this.off.forEach((stop) => stop());
    this.off = [];
    this.audio.close();
    // 준비되기 전에 닫히면 아직 없다.
    this.tweens?.killAll();
    this.time?.removeAllEvents();
    this.input?.removeAllListeners();
  }

  /** 조각만 매 프레임 살핀다. 다 날아간 조각은 다음에 다시 쓴다. */
  update(_time: number, delta: number) {
    if (this.closed) return;
    for (const shard of this.shards.getChildren() as Phaser.Physics.Arcade.Image[]) {
      if (!shard.active) continue;
      const life = (shard.getData('life') as number) - delta;
      if (life <= 0) shard.disableBody(true, true);
      else shard.setData('life', life).setAlpha(Math.min(1, life / 200));
    }
  }

  /** 화면에 보이는 블록을 칸 순서로 읽는다. 블록이 제자리에 없으면 null이다. */
  readBoard(): (Block | null)[] {
    const board = Array<Block | null>(CELLS).fill(null);
    for (const sprite of this.children.list as Sprite[]) {
      if (!sprite.visible || sprite.alpha !== 1 || !sprite.getData('block')) continue;
      const cell = cellAt(Math.round((sprite.y - TOP) / CELL - 0.5), Math.round((sprite.x - LEFT) / CELL - 0.5));
      const middle = middleOf(cell);
      if (Math.abs(sprite.x - middle.x) < 0.01 && Math.abs(sprite.y - middle.y) < 0.01) board[cell] = blockOf(sprite.frame.name);
    }
    return board;
  }

  readIce = () => this.iceSprites.map(({ visible }) => visible);

  get locked() {
    return this.busy;
  }

  private get reduced() {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }

  private ms(length: number) {
    return this.reduced ? Math.min(length, REDUCED) : length;
  }

  private get canPlay() {
    return !this.busy && !this.paused && this.state?.status === 'playing';
  }

  // ---- 판 시작, 일시정지 ----

  private begin({ game, used, sounds, guide }: GameStart) {
    this.tweens.killAll();
    this.time.removeAllEvents();
    this.wiggling = [];
    this.hintTimer = null;
    this.state = game;
    this.used = { ...used };
    this.guide = guide;
    this.armed = false;
    this.press = null;
    this.chain.setVisible(false);
    this.shards.getChildren().forEach((shard) => (shard as Phaser.Physics.Arcade.Image).disableBody(true, true));
    this.children.list.filter((child) => child.getData('passing')).forEach((child) => child.destroy());
    this.placeBelow();
    this.audio.configure(sounds);
    this.time.addEvent({ delay: 200, loop: true, callback: () => this.audio.tick() });
    this.lastHud = '';
    this.redraw();
    this.unlock();
  }

  private setPaused(paused: boolean) {
    this.paused = paused;
    this.press = null;
    if (paused) this.scene.pause();
    else this.scene.resume();
    this.audio.setPaused(paused || this.hidden);
    if (!paused && this.canPlay) this.rest();
  }

  // 다른 탭으로 가면 Phaser가 게임을 멈춘다. 소리는 따로 멈춰야 한다.
  private onHidden() {
    this.hidden = true;
    this.press = null;
    this.audio.setPaused(true);
  }
  private onVisible() {
    this.hidden = false;
    this.audio.setPaused(this.paused);
  }

  // ---- 입력 ----

  // Phaser는 캔버스 위치를 켜질 때 잰 값으로 기억한다. 그 뒤에 화면 배치가 밀리면 다른 칸이 눌리므로 누르기 직전에 다시 잰다.
  private findCanvas = () => this.scale.updateBounds();

  private cellUnder({ x, y }: { x: number; y: number }) {
    const col = Math.floor((x / this.ratio - LEFT) / CELL);
    const row = Math.floor((y / this.ratio - TOP) / CELL);
    return col >= 0 && col < COLS && row >= 0 && row < ROWS ? cellAt(row, col) : null;
  }

  private onDown(pointer: Phaser.Input.Pointer) {
    if (!this.canPlay) return;
    this.rest();
    const cell = this.cellUnder(pointer);
    this.press = cell === null ? null : { id: pointer.id, cell, x: pointer.x, y: pointer.y };
  }

  private onMove(pointer: Phaser.Input.Pointer) {
    const { press } = this;
    if (!press || pointer.id !== press.id || this.armed || !this.canPlay) return;
    const dx = (pointer.x - press.x) / this.ratio;
    const dy = (pointer.y - press.y) / this.ratio;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
    this.press = null;
    const col = colOf(press.cell) + (Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0);
    const row = rowOf(press.cell) + (Math.abs(dx) > Math.abs(dy) ? 0 : Math.sign(dy));
    this.select(null);
    if (col >= 0 && col < COLS && row >= 0 && row < ROWS) this.swap(press.cell, cellAt(row, col));
  }

  private onUp(pointer: Phaser.Input.Pointer) {
    const { press } = this;
    if (!press || pointer.id !== press.id) return;
    this.press = null;
    if (this.canPlay && this.cellUnder(pointer) === press.cell) this.tap(press.cell);
  }

  private tap(cell: number) {
    const before = this.selected;
    if (this.armed) {
      this.armed = false;
      this.used.hammer++;
      this.run(hammerAt(this.state, cell));
    } else if (before !== null && areNeighbors(before, cell)) {
      this.select(null);
      this.swap(before, cell);
    } else this.select(before === cell ? null : cell);
  }

  private select(cell: number | null) {
    this.selected = cell;
    this.rings.forEach((ring) => ring.setVisible(false));
    if (cell !== null) this.ringAt(0, cell);
  }

  private ringAt(index: number, cell: number) {
    const { x, y } = middleOf(cell);
    this.rings[index].setPosition(x, y).setVisible(true);
  }

  private pickItem(item: Item) {
    if (item === 'hammer') {
      this.armed = !this.armed;
      this.select(null);
    } else if (this.canPlay) {
      this.armed = false;
      this.used.shuffle++;
      this.run(shuffleAll(this.state));
    }
  }

  private swap(from: number, to: number) {
    const result = applyMove(this.state, from, to);
    if (result.ok) this.run(result);
    else void this.whileBusy(() => this.bounce(from, to));
  }

  // ---- 기록 재생 ----

  /** 결과를 먼저 알린 뒤 기록을 재생한다. */
  private run({ state, steps }: Result) {
    this.state = state;
    this.guide = false;
    bus.emit('turn:ended', { game: state, used: { ...this.used } });
    void this.whileBusy(async () => {
      this.shown.moves = state.moves;
      this.sendHud();
      await this.replay(steps);
      // 남은 이동 보너스는 기록에 없어서 마지막에 맞춘다.
      this.follow();
      if (state.status === 'playing') return;
      if (state.status === 'won') await this.celebrate(state.stars);
      else await this.giveUp();
      bus.emit(state.status === 'won' ? 'game:cleared' : 'game:failed', { score: state.score, stars: state.stars, used: { ...this.used } });
    });
  }

  /** 입력을 막고 일을 한다. 도중에 오류가 나도 판을 다시 그리고 입력을 푼다. */
  private async whileBusy(work: () => Promise<void>) {
    this.busy = true;
    this.quiet();
    try {
      await work();
    } catch (error) {
      if (this.closed) return;
      console.error(error);
      this.redraw();
      if (this.state.status !== 'playing') bus.emit(this.state.status === 'won' ? 'game:cleared' : 'game:failed', { score: this.state.score, stars: this.state.stars, used: { ...this.used } });
    } finally {
      if (!this.closed) this.unlock();
    }
  }

  private unlock() {
    this.busy = false;
    if (this.canPlay) this.rest();
  }

  private async replay(steps: Step[]) {
    /** 낙하와 채우기는 함께 움직이고, 다음 기록은 둘 다 끝난 뒤에 시작한다. */
    let dropping: Promise<void>[] = [];
    for (const step of steps) {
      if (step.type === 'fall') dropping.push(this.fall(step.blocks));
      else if (step.type === 'fill') dropping.push(this.fill(step.blocks));
      else {
        await Promise.all(dropping);
        dropping = [];
        if (step.type === 'swap') await this.exchange(step.from, step.to);
        else if (step.type === 'remove') await this.remove(step);
        else if (step.type === 'create') this.createSpecials(step);
        else await this.reshuffle(step.board);
      }
    }
    await Promise.all(dropping);
  }

  private async exchange(from: number, to: number) {
    this.audio.swap();
    await this.slide([from, to], [to, from], this.ms(TIME.swap));
    [this.sprites[from], this.sprites[to]] = [this.sprites[to], this.sprites[from]];
  }

  private async bounce(from: number, to: number) {
    this.audio.wrong();
    const half = this.ms(TIME.wrong) / 2;
    await this.slide([from, to], [to, from], half);
    await this.slide([from, to], [from, to], half);
  }

  /** 두 칸의 블록을 toA와 toB로 옮긴다. */
  private async slide([a, b]: [number, number], [toA, toB]: [number, number], duration: number) {
    await Promise.all([this.tween([this.sprites[a]!], { ...middleOf(toA), duration }), this.tween([this.sprites[b]!], { ...middleOf(toB), duration })]);
  }

  private async remove({ chain, cells, effects, iceBroken, score }: Extract<Step, { type: 'remove' }>) {
    const popped = cells.map((cell) => this.sprites[cell]!);
    for (const { frame } of popped) {
      const { color } = blockOf(frame.name);
      if (color >= 0) this.shown.collected[color]++;
    }
    for (const cell of iceBroken) this.shown.ice[cell] = false;
    this.shown.score += score;
    this.sendHud();
    this.audio.pop(chain);
    if (chain > 1) this.showChain(chain);
    if (effects.length) {
      this.audio.special();
      effects.forEach((effect) => this.showEffect(effect));
    }

    const length = this.ms(effects.length ? TIME.special : TIME.pop);
    this.tweens.killTweensOf(popped);
    popped.forEach((sprite) => sprite.setDepth(DEPTH.popping));
    // 커졌다가, 조각으로 터진다.
    await this.tween(popped, { scale: 1.25 / this.ratio, duration: length * 0.4, ease: 'Quad.easeOut' });
    this.burst(cells, iceBroken);
    for (const cell of iceBroken) this.iceSprites[cell].setVisible(false);
    await this.tween(popped, { alpha: 0, scale: 0.7 / this.ratio, duration: length * 0.6, ease: 'Quad.easeIn' });
    for (const cell of cells) {
      this.release(this.sprites[cell]!);
      this.sprites[cell] = null;
    }
  }

  private createSpecials({ blocks, score }: Extract<Step, { type: 'create' }>) {
    this.shown.score += score;
    this.sendHud();
    for (const { cell, block } of blocks) {
      const sprite = this.place(cell, block).setScale(0.3 / this.ratio);
      void this.tween([sprite], { scale: 1 / this.ratio, duration: this.ms(TIME.fall), ease: this.reduced ? 'Linear' : 'Back.easeOut' });
    }
  }

  private fall(blocks: { from: number; to: number }[]) {
    // 아래 칸부터 적혀 있어서 차례로 옮겨도 겹쳐 쓰지 않는다.
    const moving = blocks.map(({ from, to }) => {
      const sprite = this.sprites[from]!;
      this.sprites[from] = null;
      this.sprites[to] = sprite;
      return this.tween([sprite], { y: middleOf(to).y, duration: this.ms(TIME.fall), ease: 'Quad.easeIn' });
    });
    return Promise.all(moving).then(() => {});
  }

  private fill(blocks: { cell: number; block: Block }[]) {
    const counts = Array<number>(COLS).fill(0);
    for (const { cell } of blocks) counts[colOf(cell)]++;
    const moving = blocks.map(({ cell, block }) => {
      const sprite = this.place(cell, block);
      const { y } = sprite;
      sprite.setY(y - counts[colOf(cell)] * CELL);
      return this.tween([sprite], { y, duration: this.ms(TIME.fall), ease: 'Quad.easeIn' });
    });
    return Promise.all(moving).then(() => {});
  }

  /** 가운데로 모였다가 새 자리로 흩어진다. */
  private async reshuffle(board: Block[]) {
    this.audio.shuffle();
    const half = this.ms(TIME.shuffle) / 2;
    const all = this.sprites.map((sprite) => sprite!);
    await this.tween(all, { x: VIEW.width / 2, y: TOP + ROWS * CELL / 2, duration: half, ease: 'Quad.easeIn' });
    await Promise.all(all.map((sprite, cell) => this.tween([sprite.setFrame(frameOf(board[cell]))], { ...middleOf(cell), duration: half, ease: 'Quad.easeOut' })));
  }

  private tween(targets: Sprite[], config: { x?: number; y?: number; scale?: number; alpha?: number; duration: number; ease?: string }): Promise<void> {
    if (targets.length === 0) return Promise.resolve();
    return new Promise((done) => { this.tweens.add({ targets, ...config, onComplete: () => done() }); });
  }

  private wait(length: number): Promise<void> {
    return new Promise((done) => { this.time.delayedCall(length, () => done()); });
  }

  // ---- 판 그리기 ----

  private picture(frame: string, depth: number, { x, y } = { x: 0, y: 0 }): Sprite {
    return this.add.image(x, y, ART, frame).setScale(1 / this.ratio).setDepth(depth);
  }

  private place(cell: number, block: Block): Sprite {
    const sprite = this.spare.pop() ?? this.picture(frameOf(block), DEPTH.block).setData('block', true);
    const { x, y } = middleOf(cell);
    sprite.setFrame(frameOf(block)).setPosition(x, y).setScale(1 / this.ratio).setAlpha(1).setAngle(0).setDepth(DEPTH.block).setVisible(true);
    this.sprites[cell] = sprite;
    return sprite;
  }

  private release(sprite: Sprite) {
    this.spare.push(sprite.setVisible(false));
  }

  /** 규칙의 판을 애니메이션 없이 그대로 그린다. */
  private redraw() {
    this.sprites.forEach((sprite) => sprite && this.release(sprite));
    // 옮기던 도중이면 어느 칸에도 없는 블록이 있을 수 있다. 보이는 것을 모두 거둔다.
    for (const child of this.children.list as Sprite[]) if (child.visible && child.getData('block')) this.release(child);
    this.sprites = [];
    this.state.board.forEach((block, cell) => this.place(cell, block));
    this.state.ice.forEach((ice, cell) => this.iceSprites[cell].setVisible(ice));
    this.follow();
  }

  private follow() {
    const { stage, score, bonus, moves, ice, collected } = this.state;
    this.shown = { stage, score, bonus, moves, ice: [...ice], collected: [...collected] };
    this.sendHud();
  }

  private sendHud() {
    const hud: Hud = { score: this.shown.score, moves: this.shown.moves, left: goalLeft(this.shown) };
    const text = JSON.stringify(hud);
    if (text === this.lastHud) return;
    this.lastHud = text;
    bus.emit('hud:changed', hud);
  }

  // ---- 안내 ----

  /** 안내를 치우고, 5초 동안 조작이 없으면 다시 보여 준다. */
  private rest() {
    this.quiet();
    const move = findHint(this.state);
    if (!move) return;
    if (this.guide) this.showFinger(move.from, move.to);
    else this.hintTimer = this.time.delayedCall(HINT_AFTER, () => this.showHint(move.from, move.to));
  }

  private quiet() {
    this.hintTimer?.remove();
    this.hintTimer = null;
    this.tweens.killTweensOf(this.wiggling);
    this.wiggling.forEach((sprite) => sprite.setAngle(0));
    this.wiggling = [];
    this.tweens.killTweensOf(this.finger);
    this.finger.setVisible(false);
    if (this.selected === null) this.rings.forEach((ring) => ring.setVisible(false));
    else this.rings[1].setVisible(false);
    if (this.busy) this.select(null);
  }

  private showHint(from: number, to: number) {
    // 흔들 수 없으면 테두리로 알려 준다.
    if (this.reduced) {
      this.select(null);
      this.ringAt(0, from);
      this.ringAt(1, to);
      return;
    }
    this.wiggling = [this.sprites[from]!, this.sprites[to]!];
    const part = TIME.hint / 5;
    this.tweens.add({
      targets: this.wiggling, repeat: -1, repeatDelay: part, ease: 'Sine.easeInOut',
      angle: [0, -7, 7, -4, 0], duration: part * 4, interpolation: 'linear',
    });
  }

  private showFinger(from: number, to: number) {
    const [start, end] = [middleOf(from), middleOf(to)];
    this.finger.setPosition(start.x, start.y).setVisible(true);
    if (this.reduced) {
      this.ringAt(0, from);
      this.ringAt(1, to);
    } else this.tweens.add({ targets: this.finger, ...end, duration: 900, hold: 300, repeat: -1, repeatDelay: 400, ease: 'Sine.easeInOut' });
  }

  // ---- 효과 ----

  /** 판 아래 여백에 친구 둘과 연쇄 문구를 놓는다. 자리가 없는 짧은 화면에서는 문구만 판 위에 띄운다. */
  private readonly placeBelow = () => {
    const host = this.game.canvas.parentElement?.parentElement;
    const scale = this.game.canvas.getBoundingClientRect().width / VIEW.width || 1;
    const room = (host?.getBoundingClientRect().height ?? 0) / scale;
    const roomy = room >= 560;
    const y = Math.min(room, VIEW.height + 20) - 67;
    this.friends.forEach((friend, i) => friend.setPosition(i ? VIEW.width - 45 : 45, y).setVisible(roomy));
    this.chain.setPosition(VIEW.width / 2, roomy ? y - 14 : TOP + ROWS * CELL - 40);
  };

  private makeChainText() {
    const text = (color: string, stroke: string, strokeThickness: number) => this.add.text(0, 0, '', {
      fontFamily: readColor('font-title'), fontSize: 46, color: readColor(color), stroke: readColor(stroke), strokeThickness, padding: { x: 10, y: 8 }, resolution: this.ratio,
    }).setOrigin(0.5);
    return this.add.container(0, 0, [text('white', 'white', 16), text('title', 'title-line', 10)]).setDepth(DEPTH.text).setVisible(false);
  }

  private showChain(chain: number) {
    this.chain.getAll<Phaser.GameObjects.Text>().forEach((text) => text.setText(`${chain}연쇄`));
    this.tweens.killTweensOf([this.chain, ...this.friends]);
    this.chain.setVisible(true).setAlpha(1).setScale(1);
    this.friends.forEach((friend) => friend.setScale(1 / this.ratio));
    // 글은 읽을 수 있어야 해서 동작 줄이기에서도 같은 시간 동안 보여 준다. 움직임만 없다.
    if (this.reduced) this.tweens.add({ targets: this.chain, alpha: 1, duration: TIME.chain, onComplete: () => this.chain.setVisible(false) });
    else {
      this.tweens.add({ targets: this.chain.setScale(0.5), scale: 1, duration: 120, ease: 'Back.easeOut' });
      this.tweens.add({ targets: this.chain, alpha: 0, delay: TIME.chain - 80, duration: 80, onComplete: () => this.chain.setVisible(false) });
      this.tweens.add({ targets: this.friends, scale: 1.12 / this.ratio, duration: 100, yoyo: true, repeat: 1 });
    }
  }

  private colorOf(name: string) {
    return Phaser.Display.Color.HexStringToColor(readColor(name)).color;
  }

  /** 줄 빛, 폭발 원, 무지개 빛줄기. */
  private showEffect({ cell, special, cells, color }: Effect) {
    const { x, y } = middleOf(cell);
    const [white, gold] = [this.colorOf('white'), this.colorOf('gold')];
    const boardX = LEFT + COLS * CELL / 2;
    const boardY = TOP + ROWS * CELL / 2;
    const flash = (shape: Phaser.GameObjects.Shape, grow: object) => {
      shape.setDepth(DEPTH.effect).setData('passing', true);
      this.tweens.add({ targets: shape, ...grow, alpha: 0, duration: this.ms(TIME.special), ease: 'Quad.easeIn', onComplete: () => shape.destroy() });
    };
    const still = this.reduced;
    if (special === 'row') flash(this.add.rectangle(boardX, y, COLS * CELL, 20, white).setStrokeStyle(6, gold).setScale(still ? 1 : 0.2, 1), { scaleX: 1 });
    else if (special === 'col') flash(this.add.rectangle(x, boardY, 20, ROWS * CELL, white).setStrokeStyle(6, gold).setScale(1, still ? 1 : 0.2), { scaleY: 1 });
    else if (special === 'bomb') flash(this.add.circle(x, y, CELL * 1.5, white, 0.75).setStrokeStyle(8, gold).setScale(still ? 1 : 0.2), { scale: 1 });
    else {
      // 판 전체를 지울 때는 빛줄기가 너무 많아서 가장자리 칸으로만 보낸다.
      const ends = color === null ? cells.filter((to) => rowOf(to) % (ROWS - 1) === 0 || colOf(to) % (COLS - 1) === 0) : cells;
      for (const to of ends) {
        if (to === cell) continue;
        const end = middleOf(to);
        const beam = this.add.rectangle(x, y, Math.hypot(end.x - x, end.y - y), 5, white).setStrokeStyle(2, gold).setOrigin(0, 0.5);
        flash(beam.setRotation(Math.atan2(end.y - y, end.x - x)).setScale(still ? 1 : 0.1, 1), { scaleX: 1 });
      }
    }
  }

  /** 조각은 정해 둔 수만 만들어 돌려쓴다. 한꺼번에 많이 터지면 칸마다 나오는 수를 줄인다. */
  private burst(cells: number[], iceBroken: number[]) {
    if (this.reduced) return;
    const each = Math.max(1, Math.min(6, Math.floor(MAX_SHARDS / cells.length)));
    for (const cell of cells) {
      const { x, y } = middleOf(cell);
      const { color } = blockOf(this.sprites[cell]!.frame.name);
      for (let i = 0; i < each; i++) {
        const shard = this.shards.get(x, y, ART) as Phaser.Physics.Arcade.Image | null;
        if (!shard) return;
        const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
        const speed = Phaser.Math.Between(70, 210);
        shard.enableBody(true, x, y, true, true).setFrame(iceBroken.includes(cell) && i % 2 ? 'shard:ice' : `shard:${color < 0 ? i % 6 : color}`);
        shard.setScale(Phaser.Math.FloatBetween(0.6, 1.1) / this.ratio).setDepth(DEPTH.shard).setAlpha(1).setData('life', SHARD_LIFE);
        shard.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed - 110).setAngularVelocity(Phaser.Math.Between(-400, 400));
      }
    }
  }

  /** 색종이가 내리고 별이 하나씩 나온다. */
  private async celebrate(stars: number) {
    this.audio.win();
    const length = this.ms(TIME.win);
    const still = this.reduced;
    const passing = (frame: string, x: number, y: number) => this.picture(frame, DEPTH.text, { x, y }).setData('passing', true);
    if (!still) {
      for (let i = 0; i < 36; i++) {
        const paper = passing(`shard:${i % 6}`, Phaser.Math.Between(10, VIEW.width - 10), -12).setDepth(DEPTH.shard);
        this.tweens.add({
          targets: paper, y: VIEW.height, x: paper.x + Phaser.Math.Between(-50, 50), angle: Phaser.Math.Between(-540, 540),
          delay: Phaser.Math.Between(0, 500), duration: Phaser.Math.Between(800, 1000), onComplete: () => paper.destroy(),
        });
      }
    }
    for (let i = 0; i < stars; i++) {
      const star = passing('star', VIEW.width / 2 + (i - (stars - 1) / 2) * 92, TOP + ROWS * CELL / 2);
      if (!still) this.tweens.add({ targets: star.setScale(0), scale: 1 / this.ratio, delay: 150 + i * 300, duration: 300, ease: 'Back.easeOut' });
    }
    await this.wait(length);
  }

  private async giveUp() {
    this.audio.lose();
    await this.wait(this.ms(TIME.lose));
  }
}
