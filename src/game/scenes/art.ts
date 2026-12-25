/** 블록과 효과를 코드로 그려 한 장의 텍스처에 모은다. 색은 tokens.css에서 읽는다. */
import type { Textures } from 'phaser';
import type { Block } from '../rules';

export const ART = 'art';
export const BOARD = 'board';
export const RIM = 'rim';

export const frameOf = ({ color, special }: Block) => `${color}:${special ?? ''}`;
export const blockOf = (frame: string): Block => {
  const [color, special] = frame.split(':');
  return { color: Number(color), special: (special || null) as Block['special'] };
};

export const readColor = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim() || '#000000';

const NAMES = ['red', 'sky', 'green', 'orange', 'yellow', 'purple'];
/** 색마다 다른 가운데 무늬. 96 x 96 칸에 그린다. */
const MARKS = [
  'M48 70C30 58 22 48 22 37.5C22 29 28.5 23.5 36 23.5C41 23.5 45.5 26 48 30.5C50.5 26 55 23.5 60 23.5C67.5 23.5 74 29 74 37.5C74 48 66 58 48 70Z',
  'M48 16C55 27 69 38 69 51A21 21 0 0 1 27 51C27 38 41 27 48 16Z',
  'M48 23L71 62H25Z',
  'M29 27H67V65H29Z',
  'M48 21L55.3 36.9L72.7 39L59.9 50.9L63.3 68L48 59.5L32.7 68L36.1 50.9L23.3 39L40.7 36.9Z',
  'M48 18L73 45L48 72L23 45Z',
];
const STAR = 'M48 16L57.7 33.7L77.5 37.4L63.7 52.1L66.2 72.1L48 63.5L29.8 72.1L32.3 52.1L18.5 37.4L38.3 33.7Z';
const ARROWS = 'M12 45L25 32V58ZM84 45L71 32V58Z';

type Pen = CanvasRenderingContext2D;

function box(pen: Pen, x: number, y: number, w: number, h: number, r: number) {
  pen.beginPath();
  pen.roundRect(x, y, w, h, r);
}
function shade(pen: Pen, top: number, bottom: number, from: string, to: string, end = 1) {
  const gradient = pen.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, from);
  gradient.addColorStop(end, to);
  return gradient;
}
function line(pen: Pen, path: string, color: string, width: number, alpha = 1) {
  pen.globalAlpha = alpha;
  pen.strokeStyle = color;
  pen.lineWidth = width;
  pen.stroke(new Path2D(path));
  pen.globalAlpha = 1;
}
function solid(pen: Pen, path: string, color: string, width = 0, alpha = 1) {
  pen.globalAlpha = alpha;
  pen.fillStyle = color;
  pen.fill(new Path2D(path));
  pen.globalAlpha = 1;
  if (width) line(pen, path, color, width, alpha);
}
function oval(pen: Pen, x: number, y: number, rx: number, ry: number, color: string, turn = 0, alpha = 1) {
  pen.globalAlpha = alpha;
  pen.fillStyle = color;
  pen.beginPath();
  pen.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  pen.fill();
  pen.globalAlpha = 1;
}

function drawFace(pen: Pen, color: number) {
  const face = readColor(`block-${NAMES[color]}-face`);
  if (color === 0) {
    line(pen, 'M33.5 42.5Q37 36.5 40.5 42.5M55.5 42.5Q59 36.5 62.5 42.5', face, 3.2);
    solid(pen, 'M41.5 47.5Q48 50 54.5 47.5Q53.5 57.5 48 57.5Q42.5 57.5 41.5 47.5Z', face, 2);
    for (const x of [33, 63]) oval(pen, x, 48, 4, 2.6, readColor('block-red'));
  } else {
    for (const x of [39.5, 56.5]) {
      oval(pen, x, 47, 3.8, 5, face);
      oval(pen, x + 1.5, 45, 1.6, 1.6, readColor('white'));
    }
    for (const x of [33.5, 62.5]) oval(pen, x, 55, 3.6, 2.3, readColor('block-sky'));
    line(pen, 'M42 56Q48 63 54 56', face, 3.2);
  }
}

function drawBlock(pen: Pen, color: number) {
  const name = `block-${NAMES[color]}`;
  const [base, light, dark, edge, mark, markLine] = ['', '-light', '-shade', '-line', '-mark', '-mark-line'].map((part) => readColor(name + part));
  const white = readColor('white');
  box(pen, 2, 2, 92, 92, 23);
  pen.fillStyle = edge;
  pen.fill();
  box(pen, 5, 5, 86, 86, 20);
  pen.fillStyle = shade(pen, 5, 91, base, dark);
  pen.fill();
  box(pen, 6.5, 6.5, 83, 80, 18.5);
  pen.globalAlpha = 0.8;
  pen.strokeStyle = light;
  pen.lineWidth = 2.5;
  pen.stroke();
  pen.globalAlpha = 1;
  box(pen, 11.5, 10.5, 73, 71, 15);
  pen.fillStyle = shade(pen, 10.5, 81.5, light, base, 0.6);
  pen.fill();
  line(pen, 'M12.5 66V67A14 14 0 0 0 26.5 80.5H69.5A14 14 0 0 0 83.5 67V66', dark, 2.5, 0.55);

  pen.save();
  pen.translate(0, 2.2);
  solid(pen, MARKS[color], light, 9);
  pen.restore();
  line(pen, MARKS[color], markLine, 8);
  solid(pen, MARKS[color], mark, 3);
  if (color < 2) drawFace(pen, color);
  if (color === 4) line(pen, 'M37 41L44.5 39.5L47.5 32', readColor('gold-light'), 4);
  oval(pen, 21.5, 19, 7.5, 4.2, white, -0.663, 0.9);
  oval(pen, 31.5, 14.8, 2.1, 2.1, white, 0, 0.9);
  solid(pen, 'M69 77.5Q79 76 80.5 65.5Q74 67.5 69 77.5Z', white, 0, 0.45);
}

function drawArrows(pen: Pen, turn: number) {
  pen.save();
  pen.translate(48, 45);
  pen.rotate(turn);
  pen.translate(-48, -45);
  solid(pen, ARROWS, readColor('ink'), 9);
  solid(pen, ARROWS, readColor('white'), 4);
  pen.restore();
}

function drawBomb(pen: Pen) {
  box(pen, 10, 9, 76, 72, 19);
  pen.strokeStyle = readColor('ink');
  pen.lineWidth = 9;
  pen.stroke();
  pen.lineCap = 'butt';
  pen.setLineDash([13, 8]);
  pen.strokeStyle = readColor('white');
  pen.lineWidth = 5;
  pen.stroke();
}

function drawRainbow(pen: Pen) {
  const white = readColor('white');
  box(pen, 4, 7, 88, 86, 24);
  pen.fillStyle = readColor('ink');
  pen.fill();
  box(pen, 4, 3, 88, 83, 24);
  pen.fillStyle = readColor('block-rainbow');
  pen.fill();
  [0, 1, 2, 3, 4, 5].forEach((color) => {
    const start = -Math.PI / 2 + color * Math.PI / 3;
    pen.beginPath();
    pen.moveTo(48, 45);
    pen.arc(48, 45, 31, start, start + Math.PI / 3);
    pen.closePath();
    pen.fillStyle = readColor(`block-${NAMES[color]}`);
    pen.fill();
  });
  pen.beginPath();
  pen.arc(48, 45, 31, 0, Math.PI * 2);
  pen.strokeStyle = white;
  pen.lineWidth = 4;
  pen.stroke();
  solid(pen, 'M48 30L52.1 39.3L62.3 40.4L54.7 47.2L56.8 57.1L48 52L39.2 57.1L41.3 47.2L33.7 40.4L43.9 39.3Z', white, 4);
  solid(pen, 'M13 27C13 17 19 11.5 28 11.5H52C56 11.5 56 15 52 15.5C36 17 23 19 18 28C16 31.5 13 32 13 27Z', white, 0, 0.7);
}

/** 얼음은 블록 위에 덮는 서리 낀 네 귀퉁이와 테두리다. 가운데는 비워서 아래 무늬와 특수 표시가 보이게 한다. */
function drawIce(pen: Pen) {
  const [ice, edge, white] = ['ice', 'ice-line', 'white'].map(readColor);
  box(pen, 1, 1, 94, 94, 20);
  pen.globalAlpha = 0.14;
  pen.fillStyle = ice;
  pen.fill();
  pen.globalAlpha = 1;
  for (const [inset, width, color] of [[2, 4, edge], [5.5, 4, white]] as const) {
    box(pen, inset, inset, 96 - inset * 2, 96 - inset * 2, 22 - inset);
    pen.strokeStyle = color;
    pen.lineWidth = width;
    pen.stroke();
  }
  const corners = 'M6 14Q6 6 14 6H31L22 13L24 21L14 23L6 31ZM90 82Q90 90 82 90H65L74 83L72 75L82 73L90 65ZM82 6Q90 6 90 14V27L83 21L76 14L69 6ZM14 90Q6 90 6 82V69L13 75L20 82L27 90Z';
  solid(pen, corners, ice);
  line(pen, corners, edge, 2.5);
  line(pen, 'M12 20L20 12M76 84L84 76', white, 4);
}

function drawFinger(pen: Pen) {
  const [white, ink] = ['white', 'ink'].map(readColor);
  const outline = ['M10 14V4a2 2 0 0 0-4 0v10M18 12v-2a2 2 0 0 0-4 0v2M14 12V9a2 2 0 0 0-4 0v3', 'M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15'];
  outline.forEach((path) => { solid(pen, path, white); line(pen, path, ink, 1.6); });
  solid(pen, 'M7 11h11v5H7z', white);
}

function drawShard(pen: Pen, color: string, light: string) {
  solid(pen, 'M3 5L10 1L15 7L11 15L2 12Z', color);
  solid(pen, 'M3 5L10 1L9 7Z', light);
}

/** ratio는 화면 배율(1~2). 그만큼 크게 그려서 흐리지 않게 한다. */
export function makeArt(textures: Textures.TextureManager, ratio: number) {
  const art = textures.createCanvas(ART, 512 * ratio, 512 * ratio)!;
  let [x, y, row] = [0, 0, 0];
  const put = (name: string, size: number, view: number, draw: (pen: Pen) => void) => {
    const side = Math.ceil(size * ratio);
    if (x + side > art.width) [x, y, row] = [0, y + row + 2, 0];
    const pen = art.context;
    pen.save();
    pen.translate(x, y);
    pen.scale(side / view, side / view);
    pen.lineJoin = 'round';
    pen.lineCap = 'round';
    draw(pen);
    pen.restore();
    art.add(name, 0, x, y, side, side);
    x += side + 2;
    row = Math.max(row, side);
  };

  NAMES.forEach((_, color) => {
    const base = (pen: Pen) => drawBlock(pen, color);
    put(frameOf({ color, special: null }), 46, 96, base);
    put(frameOf({ color, special: 'row' }), 46, 96, (pen) => { base(pen); drawArrows(pen, 0); });
    put(frameOf({ color, special: 'col' }), 46, 96, (pen) => { base(pen); drawArrows(pen, Math.PI / 2); });
    put(frameOf({ color, special: 'bomb' }), 46, 96, (pen) => { base(pen); drawBomb(pen); });
  });
  put(frameOf({ color: -1, special: 'rainbow' }), 46, 96, drawRainbow);
  put('ice', 48, 96, drawIce);
  put('ring', 54, 54, (pen) => {
    box(pen, 2, 2, 50, 50, 14);
    pen.strokeStyle = readColor('white');
    pen.lineWidth = 4;
    pen.stroke();
  });
  put('finger', 58, 24, drawFinger);
  put('star', 84, 96, (pen) => {
    solid(pen, STAR, readColor('star-line'), 22);
    solid(pen, STAR, readColor('gold-shade'), 15);
    solid(pen, STAR, readColor('gold'), 10);
    line(pen, 'M25 39.5L38 36.5L44.5 23', readColor('white'), 5, 0.9);
  });
  [0, 1].forEach((color) => put(`friend:${color}`, 62, 96, (pen) => drawBlock(pen, color)));
  NAMES.forEach((name, color) => put(`shard:${color}`, 14, 16, (pen) => drawShard(pen, readColor(`block-${name}`), readColor(`block-${name}-light`))));
  put('shard:ice', 14, 16, (pen) => drawShard(pen, readColor('ice'), readColor('white')));
  art.refresh();

  const sheet = (key: string, draw: (pen: Pen) => void) => {
    const texture = textures.createCanvas(key, 357 * ratio, 404 * ratio)!;
    texture.context.scale(ratio, ratio);
    draw(texture.context);
    texture.refresh();
  };
  sheet(BOARD, (pen) => {
    box(pen, 2, 2, 353, 400, 20);
    pen.fillStyle = readColor('board');
    pen.fill();
    box(pen, 10.5, 10, 336, 384, 12);
    pen.clip();
    pen.fillStyle = readColor('board-check');
    for (let cell = 0; cell < 56; cell++) {
      const [col, line_] = [cell % 7, Math.floor(cell / 7)];
      if ((col + line_) % 2) pen.fillRect(10.5 + col * 48, 10 + line_ * 48, 48, 48);
    }
  });
  // 테두리는 블록 위에 놓여서, 위에서 떨어지는 블록이 판 밖에 보이지 않게 가린다.
  sheet(RIM, (pen) => {
    for (const [inset, width, color] of [[1, 2, 'board-line'], [4.5, 5, 'board-frame'], [8, 2, 'board-line']] as const) {
      box(pen, inset, inset, 357 - inset * 2, 404 - inset * 2, 22 - inset);
      pen.strokeStyle = readColor(color);
      pen.lineWidth = width;
      pen.stroke();
    }
  });
}
