import { useSyncExternalStore } from 'react';
import { SAMPLE_ACCOUNT } from '../data/samples';
import type { SavedRun } from '../game/session';
import { LAST_STAGE } from '../game/stages';
import { starsFor } from '../game/rules/board';
import { readLocal, writeLocal } from '../services/local';

export type ItemKind = 'hammer' | 'shuffle' | 'plus3';
export type Wallet = { coins: number } & Record<ItemKind, number>;
export interface StageRecord { stars: number; best: number }
export interface StageResult { stage: number; score: number; stars: number; isBest: boolean; coins: number; newStars: number }
export type SettingKey = 'bgm' | 'sfx' | 'vibration';

export interface Player {
  account: 'none' | 'guest' | 'google';
  nickname: string;
  comment: string;
  unlocked: number;
  stages: StageRecord[];
  wallet: Wallet;
  run: SavedRun | null;
  result: StageResult | null;
  hideLinkOffer: boolean;
  settings: Record<SettingKey, boolean>;
}

const KEY = 'blockpang:player.v1';
const emptyStages = (): StageRecord[] => Array.from({ length: LAST_STAGE }, () => ({ stars: 0, best: 0 }));

/** 처음 시작할 때와 기록을 지웠을 때의 값. */
const freshRecords = () => ({
  comment: '', unlocked: 1, stages: emptyStages(), run: null, result: null,
  wallet: { coins: 200, hammer: 0, shuffle: 0, plus3: 0 },
});

const sampleRecords = () => ({
  ...freshRecords(), comment: SAMPLE_ACCOUNT.comment, unlocked: SAMPLE_ACCOUNT.unlocked, wallet: { ...SAMPLE_ACCOUNT.wallet },
  stages: emptyStages().map((empty, i) => SAMPLE_ACCOUNT.stages[i] ?? empty),
});

const newPlayer = (): Player => ({ account: 'none', nickname: '', hideLinkOffer: false, settings: { bgm: true, sfx: true, vibration: true }, ...freshRecords() });

function load(): Player {
  const saved = readLocal(KEY) as Partial<Player> | null;
  return saved && Array.isArray(saved.stages) && saved.stages.length === LAST_STAGE ? { ...newPlayer(), ...saved } : newPlayer();
}

let player = load();
const listeners = new Set<() => void>();

function set(patch: Partial<Player>) {
  player = { ...player, ...patch };
  writeLocal(KEY, player);
  listeners.forEach((notify) => notify());
}

export const getPlayer = () => player;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const usePlayer = () => useSyncExternalStore(subscribe, getPlayer);

/** 저장된 값을 다시 읽는다. 다른 탭에서 바뀌었을 때와 테스트에서 쓴다. */
export function reloadPlayer() {
  player = load();
  listeners.forEach((notify) => notify());
}

export function summaryOf({ stages }: Pick<Player, 'stages'>) {
  return {
    total: stages.reduce((sum, s) => sum + s.best, 0),
    stars: stages.reduce((sum, s) => sum + s.stars, 0),
    cleared: stages.filter((s) => s.stars > 0).length,
  };
}

export const sampleAccountSummary = () => summaryOf(sampleRecords());

export const startAsGuest = () => set({ ...newPlayer(), account: 'guest', nickname: '블록0375' });
export const startWithGoogle = () => set({ ...newPlayer(), account: 'google', nickname: SAMPLE_ACCOUNT.nickname, ...sampleRecords() });
export const linkAccount = () => set({ account: 'google' });
export const signOut = () => set(newPlayer());
export const eraseRecords = () => set(freshRecords());

/** 스테이지마다 더 좋은 기록을 남긴다. 코인과 아이템은 계정에 있던 것을 쓴다. */
export function mergeAccount() {
  const account = sampleRecords();
  set({
    account: 'google', wallet: account.wallet, comment: player.comment || account.comment, unlocked: Math.max(player.unlocked, account.unlocked),
    stages: player.stages.map((mine, i) => ({ stars: Math.max(mine.stars, account.stages[i].stars), best: Math.max(mine.best, account.stages[i].best) })),
  });
}

export const setNickname = (nickname: string) => set({ nickname });
export const setComment = (comment: string) => set({ comment });
export const setSetting = (key: SettingKey, on: boolean) => set({ settings: { ...player.settings, [key]: on } });
export const hideLinkOffer = () => set({ hideLinkOffer: true });

export function buyItem(item: ItemKind, price: number): boolean {
  const { wallet } = player;
  if (wallet.coins < price) return false;
  set({ wallet: { ...wallet, coins: wallet.coins - price, [item]: wallet[item] + 1 } });
  return true;
}

export const spendItem = (item: ItemKind) => set({ wallet: { ...player.wallet, [item]: Math.max(0, player.wallet[item] - 1) } });
export const saveRun = (run: SavedRun | null) => set({ run });

/** 이동 +3은 한 판에 한 번만 쓴다. */
export function continueRun(): boolean {
  const { run, wallet } = player;
  if (!run || run.continued || wallet.plus3 < 1) return false;
  set({ wallet: { ...wallet, plus3: wallet.plus3 - 1 }, run: { ...run, moves: run.moves + 3, continued: true } });
  return true;
}

export function finishStage({ stage, moves, score }: SavedRun) {
  const stars = starsFor(moves);
  const old = player.stages[stage - 1];
  const newStars = Math.max(0, stars - old.stars);
  const coins = newStars * 50 + 10;
  set({
    run: null,
    unlocked: Math.max(player.unlocked, Math.min(LAST_STAGE, stage + 1)),
    wallet: { ...player.wallet, coins: player.wallet.coins + coins },
    stages: player.stages.map((s, i) => (i === stage - 1 ? { stars: Math.max(s.stars, stars), best: Math.max(s.best, score) } : s)),
    result: { stage, score, stars, isBest: score > old.best, coins, newStars },
  });
}
