/** 배포 전에 들어가면 안 되는 것을 글에서 찾는다. 파일을 읽는 일은 check.ts가 한다. 찾은 값은 돌려주지 않는다. */

/** 저장소 기록에 있으면 안 되는 파일. .env_example은 값이 비어 있어 괜찮다. */
export function isSecretPath(path: string): boolean {
  const name = path.split('/').at(-1)!;
  // 옛 서버 함수의 에뮬레이터용 설정. 앱 이름만 들어 있고, 내용의 열쇠 검사는 그대로 받는다.
  if (path === 'functions/.env.demo-blockpang') return false;
  return /^\.env(\..*)?$/.test(name) || name === '.secret.local' || /(service[-_]?account|firebase-adminsdk).*\.json$/i.test(name) || /\.(pem|p12)$/i.test(name);
}

/** git log -G에도 그대로 넘긴다. */
export const SECRETS = {
  'AIza로 시작하는 API 키': 'AIza[0-9A-Za-z_-]{20,}',
  '비밀 키': '-----BEGIN [A-Z ]*PRIVATE KEY-----',
} as const;

const EMULATOR = {
  '에뮬레이터 주소': /(["'`])127\.0\.0\.1\1|\/\/(?:127\.0\.0\.1|0\.0\.0\.0|\[::1\])|(?:127\.0\.0\.1|localhost):\d|\b(?:auth|firestore):(?:9099|8080)\b/,
  'demo-key': /demo-key/,
  '에뮬레이터 프로젝트 이름': /demo-block-pang|projectId:\s*["'`]demo-/,
};
const escaped = (word: string) => [...word].map((c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`).join('');

/** 빌드 결과에 남은 개발용 값의 이름. nicknames는 예시 랭킹의 닉네임 */
export function findLeftovers(text: string, nicknames: string[]): string[] {
  const found = Object.entries(EMULATOR).filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
  const lower = text.toLowerCase();
  if (nicknames.some((name) => text.includes(name) || lower.includes(escaped(name)))) found.push('예시 랭킹의 닉네임');
  if (Object.values(SECRETS).slice(1).some((pattern) => new RegExp(pattern).test(text))) found.push('비밀 키');
  return found;
}

/** src 파일이 하면 안 되는 일. path는 저장소 기준이고 /로 나눈다. */
export function findMisuse(path: string, text: string): string[] {
  const found: string[] = [];
  const imports = [...text.matchAll(/(?:\bfrom|\bimport|\brequire)\s*\(?\s*(?:\/\*.*?\*\/\s*)*['"`]([^'"`]+)['"`]/g)].map(([, name]) => name);
  if (imports.some((name) => /^@?firebase(-admin)?(\/|$)/.test(name)) && !path.startsWith('src/services/')) found.push('src/services 밖에서 Firebase를 직접 씀');
  if (imports.some((name) => /^@?firebase\/storage/.test(name)) || /\bgetStorage\b|firebasestorage/.test(text)) found.push('Firebase Storage를 씀');
  if (imports.some((name) => /^firebase-admin(\/|$)/.test(name))) found.push('관리자용 Firebase를 화면에서 씀');
  if (path.startsWith('src/game/') && imports.some((name) => /^\.{1,2}\/(.*\/)?services(\/|$)/.test(name))) found.push('src/game에서 services를 씀');
  if (/[\w}-]\.(?:web\.app|firebaseapp\.com|vercel\.app)\b/.test(text)) found.push('배포 주소가 직접 적혀 있음');
  return found;
}
