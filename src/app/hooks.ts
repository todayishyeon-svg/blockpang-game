import { useSyncExternalStore } from 'react';
import { useOutletContext } from 'react-router';
import type { User } from '../services/auth';
import { getAuthState, subscribeAuth } from '../services/auth';
import type { Save } from '../services/save';
import { getLinkState, subscribeLink } from '../services/link';
import { getSaveState, subscribeSave } from '../services/save';

export const useAuth = () => useSyncExternalStore(subscribeAuth, getAuthState);
export const useLink = () => useSyncExternalStore(subscribeLink, getLinkState);
export const useSave = () => useSyncExternalStore(subscribeSave, getSaveState);

/** 문지기(gates.tsx) 안쪽 화면이 쓰는 값. 로그인과 세이브가 있을 때만 화면이 그려진다. */
export interface GameContext extends User { save: Save }
export const useGame = () => useOutletContext<GameContext>();
export interface StageContext extends GameContext { stageId: number }
export const useStage = () => useOutletContext<StageContext>();
