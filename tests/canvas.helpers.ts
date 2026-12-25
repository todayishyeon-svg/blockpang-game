/** jsdom에는 캔버스가 없다. Phaser가 켜질 만큼만 흉내 낸다. Phaser보다 먼저 가져와야 한다. */
const gradient = { addColorStop() {} };
const answers: Record<string, () => unknown> = {
  createLinearGradient: () => gradient, createRadialGradient: () => gradient, createPattern: () => null,
  measureText: () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
  getImageData: () => ({ data: new Uint8ClampedArray(4 * 64 * 64), width: 64, height: 64 }),
};
const contexts = new WeakMap<HTMLCanvasElement, object>();
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string) {
  if (kind !== '2d') return null;
  const made = contexts.get(this) ?? new Proxy({ canvas: this } as Record<string, unknown>, {
    get: (target, name: string) => target[name] ?? (answers[name] ?? (() => {})),
  });
  contexts.set(this, made);
  return made;
} as never;
globalThis.Path2D = class {} as never;
Object.assign(window, { CanvasRenderingContext2D: class {} });
// jsdom은 그림을 내려받지 않는다. Phaser는 기본 그림이 준비됐다는 소식을 기다린다.
Object.defineProperty(HTMLImageElement.prototype, 'src', { set(this: HTMLImageElement) { queueMicrotask(() => this.onload?.(new Event('load'))); } });
