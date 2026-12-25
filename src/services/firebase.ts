import { getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, setLogLevel } from 'firebase/firestore/lite';
import { env } from '../app/env';

// 개발 서버가 이 파일을 다시 불러와도 이미 만든 앱을 그대로 쓴다.
const [existing] = getApps();
// SDK의 경고에는 사용자 번호가 든 주소가 찍힌다. 실패는 errors.ts가 화면에 알린다.
setLogLevel('error');
const app = existing ?? initializeApp(env.firebase);
export const auth = getAuth(app);
// 가벼운 SDK를 쓴다. 기본 SDK는 모든 요청을 한 줄로 세워서, 답이 없는 구매 하나가 그 뒤의 확인과 저장까지 막는다.
// 오프라인 캐시는 없다. 보조 저장은 src/services/local.ts가 맡는다.
export const db = getFirestore(app);

// 포트는 firebase.json과 같아야 한다. 연결은 앱을 처음 만들 때 한 번만 한다.
if (env.useEmulator && !existing) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
