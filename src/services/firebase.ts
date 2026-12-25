import type { FirebaseApp } from 'firebase/app';
import { deleteApp, getApps, initializeApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import { browserPopupRedirectResolver, connectAuthEmulator, getAuth, initializeAuth, inMemoryPersistence, signOut } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore/lite';
import { connectFirestoreEmulator, getFirestore, setLogLevel } from 'firebase/firestore/lite';
import { env } from '../app/env';

const MERGE_APP = 'merge-';
let opened = 0;

/** 개발과 테스트에서는 실제 프로젝트 대신 에뮬레이터에 연결한다. 앱을 만든 직후 한 번만 부른다. */
function connectEmulators(target: Auth, store: Firestore) {
  if (!env.emulator) return;
  const { host, auth: authPort, firestore } = env.emulator;
  connectAuthEmulator(target, `http://${host}:${authPort}`, { disableWarnings: true });
  connectFirestoreEmulator(store, host, firestore);
}

// 개발 서버가 이 파일을 다시 불러와도 이미 만든 앱을 그대로 쓴다.
const existing = getApps().find(({ name }) => !name.startsWith(MERGE_APP));
// SDK의 경고에는 사용자 번호가 든 주소가 찍힌다. 실패는 errors.ts가 화면에 알린다.
setLogLevel('error');
const app = existing ?? initializeApp(env.firebase);
export const auth = getAuth(app);
// 가벼운 SDK를 쓴다. 기본 SDK는 모든 요청을 한 줄로 세워서, 답이 없는 구매 하나가 그 뒤의 확인과 저장까지 막는다.
// 오프라인 캐시는 없다. 보조 저장은 src/services/local.ts가 맡는다.
export const db = getFirestore(app);
if (!existing) connectEmulators(auth, db);

export interface MergeApp { auth: Auth; db: Firestore; close(): Promise<void> }

/** 게스트로 남은 채 기존 계정에 로그인해 볼 보조 앱. 로그인은 메모리에만 둬서 새로고침하면 사라진다. 앞의 앱이 아직 닫히는 중일 수 있어 이름을 매번 새로 짓는다. */
export function openMergeApp(): MergeApp {
  const second: FirebaseApp = initializeApp(env.firebase, `${MERGE_APP}${Date.now()}-${++opened}`);
  const secondAuth = initializeAuth(second, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
  const secondDb = getFirestore(second);
  connectEmulators(secondAuth, secondDb);
  return {
    auth: secondAuth, db: secondDb,
    async close() {
      await signOut(secondAuth).catch(() => {});
      await deleteApp(second).catch(() => {});
    },
  };
}
