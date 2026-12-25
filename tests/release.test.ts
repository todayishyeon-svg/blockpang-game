import { expect, it } from 'vitest';
import { findLeftovers, findMisuse, isSecretPath, SECRETS } from '../tools/release/scan';

// 점검 도구가 이 파일을 비밀값으로 여기지 않게 나눠 적는다.
const KEY = `AI${'za'}${'x'.repeat(35)}`;
const PRIVATE = `-----BEGIN ${'PRIVATE'} KEY-----`;

it.each(['.env', '.env.local', 'a/.env.production', 'functions/.secret.local', 'my-service-account.json', '비밀키.pem', 'x/serviceAccountKey.json', 'p-firebase-adminsdk-1.json', 'key.pem'])('비밀 파일을 알아본다: %s', (path) => expect(isSecretPath(path)).toBe(true));
it.each(['.env_example', 'src/app/env.ts', 'functions/.env.demo-blockpang', 'package.json'])('다른 파일은 괜찮다: %s', (path) => expect(isSecretPath(path)).toBe(false));

it('열쇠를 알아본다', () => {
  expect(KEY).toMatch(new RegExp(SECRETS['AIza로 시작하는 API 키']));
  expect(PRIVATE).toMatch(new RegExp(SECRETS['비밀 키']));
});

it.each<[string, string]>([
  ['에뮬레이터 주소', 'x="127.0.0.1"'], ['에뮬레이터 주소', 'http://127.0.0.1/x'], ['에뮬레이터 주소', 'http://[::1]:8080'], ['에뮬레이터 프로젝트 이름', 'projectId:"demo-other"'], ['에뮬레이터 주소', 'fetch(`http://127.0.0.1:9099`)'], ['에뮬레이터 주소', '{auth:9099}'], ['에뮬레이터 주소', 'http://localhost:8080'],
  ['demo-key', "a='demo-key'"], ['에뮬레이터 프로젝트 이름', 'demo-block-pang'], ['예시 랭킹의 닉네임', '팡팡왕'], ['예시 랭킹의 닉네임', '\\uD321\\ud321\\uc655'], ['비밀 키', PRIVATE],
])('빌드 결과에 남은 %s을(를) 찾는다: %s', (name, text) => expect(findLeftovers(text, ['팡팡왕'])).toEqual([name]));
it('라이브러리에 원래 있는 글은 괜찮다', () => {
  expect(findLeftovers('new URL(`http://localhost`); /^(localhost|127\\.0\\.0\\.1)$/; 팡팡', ['팡팡왕'])).toEqual([]);
});

it.each<[string, string, string]>([
  ['src/screens/A.tsx', "import { getAuth } from 'firebase/auth';", 'src/services 밖에서 Firebase를 직접 씀'],
  ['src/game/a.ts', "const x = await import('firebase/firestore/lite')", 'src/services 밖에서 Firebase를 직접 씀'],
  ['src/screens/A.tsx', "await import(/* vite */ 'firebase/auth')", 'src/services 밖에서 Firebase를 직접 씀'],
  ['src/services/a.ts', "import admin from 'firebase-admin/app';", '관리자용 Firebase를 화면에서 씀'],
  ['index.html', '<meta content="https://blockpang.web.app/">', '배포 주소가 직접 적혀 있음'],
  ['src/services/a.ts', "import { getStorage } from 'firebase/storage';", 'Firebase Storage를 씀'],
  ['src/game/a.ts', "import { buy } from '../services/shop';", 'src/game에서 services를 씀'],
  ['src/screens/A.tsx', "const url = 'https://blockpang.vercel.app';", '배포 주소가 직접 적혀 있음'],
])('%s의 잘못을 찾는다: %s', (path, text, problem) => expect(findMisuse(path, text)).toEqual([problem]));
it('services에서 쓰는 것은 괜찮다', () => expect(findMisuse('src/services/a.ts', "import { getAuth } from 'firebase/auth';")).toEqual([]));
