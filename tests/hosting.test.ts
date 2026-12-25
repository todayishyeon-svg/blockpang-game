/** Firebase Hosting과 Vercel이 같은 주소에 같은 화면과 보관 기간을 주는지 확인한다. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { expect, it } from 'vitest';

type Rule = { source: string; destination?: string; headers?: { key: string; value: string }[] };
type Hosting = { rewrites: Rule[]; headers: Rule[] };
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const firebase = json('firebase.json').hosting as Hosting & Record<string, unknown>;
const vercel = json('vercel.json') as Hosting & Record<string, unknown>;

/** Firebase는 !로 시작하면 나머지 모두라는 뜻이다. */
const byGlob = (source: string, path: string) => (source.startsWith('!') ? !posix.matchesGlob(path, source.slice(1)) : posix.matchesGlob(path, source));
/** Vercel은 괄호 안이 정규식이고 주소 전체와 견준다. 여기서는 :이름 꼴을 쓰지 않는다. */
const byPattern = (source: string, path: string) => new RegExp(`^${source}$`).test(path);

const FILES = ['/index.html', '/og.png', '/assets/index-abc123.js'];
/** 있는 파일이 먼저이고, 없으면 rewrites, 그것도 아니면 404. 두 곳의 공식 문서가 같은 순서다. 헤더는 같은 이름이면 뒤의 것이 이긴다. */
const answer = ({ rewrites, headers }: Hosting, matches: typeof byGlob) => (path: string) => ({
  file: FILES.includes(path) ? path : path === '/' ? '/index.html' : rewrites.find(({ source }) => matches(source, path))?.destination ?? 404,
  cache: headers.filter(({ source }) => matches(source, path)).flatMap((rule) => rule.headers!).filter(({ key }) => key === 'Cache-Control').at(-1)?.value,
});
const LONG = 'public, max-age=31536000, immutable';

it.each<[string, string | number, string]>([
  ['/', '/index.html', 'no-cache'], ['/index.html', '/index.html', 'no-cache'], ['/ranking', '/index.html', 'no-cache'], ['/stage/3', '/index.html', 'no-cache'], ['/play/10', '/index.html', 'no-cache'],
  ['/no/such/page', '/index.html', 'no-cache'], ['/assetsx', '/index.html', 'no-cache'], ['/og.png', '/og.png', 'no-cache'],
  ['/assets/index-abc123.js', '/assets/index-abc123.js', LONG], ['/assets/old-000.js', 404, LONG], ['/assets/a/b.js', 404, LONG],
])('두 배포처의 답이 같다: %s', (path, file, cache) => {
  expect(answer(firebase, byGlob)(path)).toEqual({ file, cache });
  expect(answer(vercel, byPattern)(path)).toEqual({ file, cache });
});

it('같은 폴더를 올리고, 주소 모양을 바꾸거나 자동으로 배포하지 않는다', () => {
  expect(firebase.public).toBe('dist');
  expect(vercel).toMatchObject({ framework: 'vite', buildCommand: 'npm run build', outputDirectory: 'dist', git: { deploymentEnabled: false } });
  for (const key of ['cleanUrls', 'trailingSlash', 'redirects', 'i18n']) expect([key, firebase[key], vercel[key]]).toEqual([key, undefined, undefined]);
});

it('Vercel에 올리지 않는 파일에 빌드에 필요한 것이 없다', () => {
  const ignored = (...args: string[]) => execFileSync('git', ['ls-files', '--exclude-from=.vercelignore', ...args], { encoding: 'utf8' }).split('\n').filter(Boolean);
  expect([...new Set(ignored('--cached', '--ignored').map((path) => path.split('/')[0]))].sort()).toEqual(['docs', 'functions', 'tests']);
});
