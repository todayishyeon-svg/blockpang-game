import type { ItemCount, RunResult, Save } from '../src/services/saveData';

export const items = (hammer = 0, shuffle = 0, moves = 0): ItemCount => ({ hammer, shuffle, moves });
export const saveOf = (patch: Partial<Save> = {}): Save => ({ version: 1, nickname: '블록팡', stages: {}, replayClears: 0, bought: items(), used: items(), ...patch });
export const run = (patch: Partial<RunResult> = {}): RunResult => ({ runId: 'run-1', stage: 1, cleared: true, score: 2000, stars: 2, ...patch });

/** 브라우저 하나의 저장소. broken이면 시크릿 모드처럼 막힌다. */
export function fakeStorage() {
  const data = new Map<string, string>();
  const guard = () => { if (storage.broken) throw new DOMException('막힘', 'SecurityError'); };
  const storage = {
    broken: false, full: false, data,
    getItem: (key: string) => { guard(); return data.get(key) ?? null; },
    setItem: (key: string, value: string) => { guard(); if (storage.full) throw new DOMException('가득 참', 'QuotaExceededError'); data.set(key, value); },
    removeItem: (key: string) => { guard(); data.delete(key); },
  };
  return storage;
}
