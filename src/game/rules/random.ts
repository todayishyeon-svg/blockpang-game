/** 난수 상태를 가진 것. 뽑을 때마다 rng가 다음 상태로 바뀐다. */
export interface RandomSource { rng: number }

/** 0 이상 n 미만의 정수를 뽑는다(mulberry32). */
export function randomInt(source: RandomSource, n: number): number {
  source.rng = (source.rng + 0x6d2b79f5) >>> 0;
  let t = source.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return Math.floor((((t ^ (t >>> 14)) >>> 0) / 0x100000000) * n);
}
