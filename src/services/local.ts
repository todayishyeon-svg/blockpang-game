/** localStorage를 쓰는 유일한 곳. 저장소가 막혀 있어도 게임은 계속된다. */
const PREFIX = 'blockpang:';

export function readLocal(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null');
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // 시크릿 모드 등에서 저장이 막히면 이번 방문 동안만 기억한다.
  }
}
