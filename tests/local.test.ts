import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { STAGES } from '../src/data/stages';
import { createGame } from '../src/game/rules';
import { fakeStorage, saveOf } from './save.helpers';

let storage: ReturnType<typeof fakeStorage>;
let local: typeof import('../src/services/local');
beforeEach(async () => {
  storage = fakeStorage();
  vi.stubGlobal('localStorage', storage);
  vi.resetModules();
  local = await import('../src/services/local');
});
afterEach(() => vi.unstubAllGlobals());

const record = { save: saveOf(), pending: true, runId: 'r1', tempName: false };
const row = { id: 'a', nickname: '팡팡왕', totalScore: 1, clearedStages: 1, comment: '', isSample: true, updatedAt: 1 };
const game = createGame(STAGES[6], 1);
const session = { runId: 'r1', seed: 1, rev: 3, status: 'playing' as const, game, used: { hammer: 1, shuffle: 2 }, reward: null };

it('정해진 이름으로 저장하고 그대로 읽는다', () => {
  local.localSession('u1').write(session);
  local.localSave('u1').write(record);
  local.localPendingMerge.write({ uid: 'u1', save: saveOf() });
  local.localSettings.write({ bgm: true, sfx: false, vibration: true });
  local.localRankings.write({ savedAt: 5, rows: [row], mine: null });
  expect([...storage.data.keys()]).toEqual(['u1:session', 'u1:save', 'pendingMerge', 'settings', 'rankings'].map((name) => `blockpang:v2:${name}`));
  expect(local.localSession('u1').read()).toEqual(session);
  expect(local.localSave('u1').read()).toEqual(record);
  expect(local.localPendingMerge.read()).toEqual({ uid: 'u1', save: saveOf() });
  expect(local.localSettings.read()).toEqual({ bgm: true, sfx: false, vibration: true });
  expect(local.localRankings.read()).toEqual({ savedAt: 5, rows: [row], mine: null });
  for (const mine of [{ uid: 9, total: 1, rank: 1 }, { uid: 'u1', total: 1, rank: 0 }, 'x']) {
    storage.data.set('blockpang:v2:rankings', JSON.stringify({ savedAt: 5, rows: [], mine }));
    expect(local.localRankings.read()).toBeNull();
  }
  expect(local.localSave('u2').read()).toBeNull();
  local.localSave('u1').remove();
  expect(local.localSave('u1').read()).toBeNull();
  expect(local.canPersist()).toBe(true);
});

it.each<[string, string]>([
  ['JSON이 아님', '{'], ['빈 글자', ''], ['null', 'null'], ['배열', '[]'], ['숫자', '1'], ['빈 객체', '{}'],
  ['세이브가 손상됨', JSON.stringify({ ...record, save: { ...record.save, replayClears: 'x' } })],
  ['빈 판 번호', JSON.stringify({ ...record, runId: '' })],
  ['표시가 빠짐', JSON.stringify({ ...record, pending: undefined })],
])('손상된 값은 모두 무시한다: %s', (_, text) => {
  for (const name of ['u1:session', 'u1:save', 'pendingMerge', 'settings', 'rankings']) storage.data.set(`blockpang:v2:${name}`, text);
  const slots = [local.localSession('u1'), local.localSave('u1'), local.localPendingMerge, local.localSettings, local.localRankings];
  expect(slots.map((slot) => slot.read())).toEqual([null, null, null, null, null]);
  expect(local.canPersist()).toBe(true);
});

it('손상된 하던 판과 랭킹 한 줄도 무시한다', () => {
  storage.data.set('blockpang:v2:u1:session', JSON.stringify({ runId: 'r1', game: { version: 1, score: -1 } }));
  storage.data.set('blockpang:v2:rankings', JSON.stringify({ savedAt: 5, rows: [row, { ...row, totalScore: 'x' }] }));
  expect([local.localSession('u1').read(), local.localRankings.read()]).toEqual([null, null]);
});

it('하던 판이 없는 것과 손상된 것을 구분한다', () => {
  const slot = local.localSession('u1');
  const put = (value: unknown) => storage.data.set('blockpang:v2:u1:session', typeof value === 'string' ? value : JSON.stringify(value));
  expect(slot.damaged()).toBe(false);
  slot.write(session);
  expect(slot.damaged()).toBe(false);
  const saved = JSON.parse(storage.data.get('blockpang:v2:u1:session')!) as typeof session;
  const reward = { coins: 60, newStars: 1, isBest: true };
  for (const bad of ['{', '', '[]', { ...saved, status: 'cleared', reward }, { ...saved, status: 'paused' }, { ...saved, reward }, { ...saved, seed: -1 }, { ...saved, rev: undefined }, { ...saved, used: null }, { ...saved, game: { ...saved.game, score: 5 } }]) {
    put(bad);
    expect([slot.read(), slot.damaged()], JSON.stringify(bad).slice(0, 40)).toEqual([null, true]);
  }
  slot.remove();
  expect(slot.damaged()).toBe(false);
});

it('정해지지 않은 값은 읽어도 나오지 않는다', () => {
  storage.data.set('blockpang:v2:pendingMerge', JSON.stringify({ uid: 'u1', save: { ...saveOf(), idToken: 'x' }, idToken: 'x' }));
  expect(JSON.stringify(local.localPendingMerge.read())).not.toContain('idToken');
});

it.each(['broken', 'full'] as const)('저장소를 못 쓰면(%s) 메모리로 대신하고 알린다. 풀리면 다시 저장한다', (reason) => {
  const heard = vi.fn();
  local.subscribeStorage(heard);
  local.localSave('u1').write({ ...record, runId: 'old' });
  storage[reason] = true;
  local.localSave('u1').write(record);
  expect(local.localSave('u1').read()).toEqual(record);
  expect(local.canPersist()).toBe(false);
  expect(heard).toHaveBeenCalledTimes(1);
  storage[reason] = false;
  // 저장소에 남은 옛 값이 아니라 메모리의 새 값을 읽는다
  expect(local.localSave('u1').read()).toEqual(record);
  expect(local.canPersist()).toBe(false);
  local.localSave('u1').write(record);
  expect(local.canPersist()).toBe(true);
  expect(heard).toHaveBeenCalledTimes(2);
  expect(JSON.parse(storage.data.get('blockpang:v2:u1:save')!)).toEqual(record);
});

it('저장소가 풀리면 메모리에 있던 다른 값도 옮기고, 지운 값은 지운다', () => {
  local.localPendingMerge.write({ uid: 'u1', save: saveOf() });
  storage.broken = true;
  local.localSettings.write({ bgm: true, sfx: true, vibration: true });
  local.localPendingMerge.remove();
  expect(local.localPendingMerge.read()).toBeNull();
  storage.broken = false;
  local.localSave('u1').write(record);
  expect(local.canPersist()).toBe(true);
  expect([...storage.data.keys()].sort()).toEqual(['blockpang:v2:settings', 'blockpang:v2:u1:save']);
});

it('localStorage에 손대기만 해도 오류가 나는 브라우저', () => {
  vi.stubGlobal('localStorage', undefined);
  expect(local.localSettings.read()).toBeNull();
  expect(local.canPersist()).toBe(false);
  local.localSettings.write({ bgm: false, sfx: false, vibration: false });
  expect(local.localSettings.read()).toEqual({ bgm: false, sfx: false, vibration: false });
  local.localSettings.remove();
  expect(local.localSettings.read()).toBeNull();
});
