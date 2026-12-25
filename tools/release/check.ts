import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { loadEnv } from 'vite';
import { releaseProblems } from './env.ts';
import { findLeftovers, findMisuse, isSecretPath, SECRETS } from './scan.ts';

/** 배포해도 되는지 차례로 확인한다. 실패해도 끝까지 가서 문제를 한 번에 보여 준다. 배포는 하지 않는다. */
type Result = { name: string; problems: string[]; seconds: number };
const results: Result[] = [];

function step(name: string, work: () => string[]) {
  console.log(`\n━━ ${name}`);
  const start = Date.now();
  let problems: string[];
  try {
    problems = work();
  } catch (error) {
    problems = [`점검을 끝내지 못했어요: ${error instanceof Error ? error.message.split('\n')[0] : '알 수 없는 오류'}`];
  }
  results.push({ name, problems, seconds: Math.round((Date.now() - start) / 1000) });
  problems.forEach((each) => console.log(`✗ ${each}`));
  if (problems.length === 0) console.log('✓ 통과');
  return problems.length === 0;
}
const run = (command: string) => (spawnSync(command, { shell: true, stdio: 'inherit' }).status === 0 ? [] : [`${command} 실패`]);
// 한글 파일 이름을 따옴표와 숫자로 바꾸지 않게 한다.
const GIT = ['-c', 'core.quotePath=false'];
const git = (...args: string[]) => execFileSync('git', [...GIT, ...args], { encoding: 'utf8', maxBuffer: 1 << 29 });
const filesIn = (folder: string) => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((each) => each.isFile()).map((each) => `${each.parentPath}/${each.name}`.replaceAll('\\', '/'));

// 이름으로 나누고 나머지는 저장 묶음에 넣어서, 새 테스트 파일이 어디에도 안 들어가는 일이 없게 한다.
const tests = readdirSync('tests').filter((name) => /\.test\.tsx?$/.test(name));
const isScreen = (name: string) => name.endsWith('.tsx');
const isRule = (name: string) => /^(rules|stages)\./.test(name);
const isDeploy = (name: string) => /^(hosting|release|env)\./.test(name);
const vitest = (pick: (name: string) => boolean) => run(`npx vitest run ${tests.filter(pick).map((name) => `tests/${name}`).join(' ')}`);

const early = releaseProblems(loadEnv('production', process.cwd(), 'VITE_'));
if (early.length > 0) console.log(`⚠ 지금 값으로는 배포용 빌드가 실패해요. 나머지 점검은 계속할게요.\n${early.map((each) => `  - ${each}`).join('\n')}`);

step('lint', () => run('npm run lint'));
step('typecheck', () => run('npm run typecheck'));
step('게임 규칙 테스트', () => vitest(isRule));
step('저장 테스트', () => vitest((name) => !isRule(name) && !isScreen(name) && !isDeploy(name)));
step('보안 규칙 테스트', () => run('npm run test:rules'));
step('계정 연결과 합치기 테스트', () => run('npm run test:auth'));
step('화면 테스트', () => vitest(isScreen));
step('두 배포처 설정 비교와 점검 도구 테스트', () => vitest(isDeploy));
const built = step('배포용 빌드', () => run('npm run build'));

step('빌드 결과에 개발용 값이 없는지', () => {
  if (!built) return ['빌드가 실패해서 확인하지 못했어요. dist에 남은 것은 예전 결과이니 올리지 마세요'];
  const nicknames = (JSON.parse(readFileSync('tools/seed/sampleRankings.json', 'utf8')) as { nickname: string }[]).map(({ nickname }) => nickname);
  return filesIn('dist').flatMap((path) => [
    ...(isSecretPath(path) ? [`${path}: 올리면 안 되는 파일`] : []),
    ...findLeftovers(readFileSync(path, 'utf8'), nicknames).map((each) => `${path}: ${each}`),
  ]);
});

step('저장소 전체 기록에 비밀값이 없는지', () => {
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true') return ['기록이 일부만 있어요. git fetch --unshallow를 한 뒤 다시 해 주세요'];
  const everPaths = git('log', '--all', '-m', '--name-only', '--format=').split('\n');
  const nowPaths = git('ls-files', '--cached', '--others', '--exclude-standard').split('\n');
  const problems = [...new Set([...everPaths, ...nowPaths])].filter((path) => path && isSecretPath(path)).map((path) => `기록에 있으면 안 되는 파일: ${path}`);
  // isSecretPath가 봐주는 옛 파일. 앱 이름 말고 다른 값이 들어오면 알린다.
  const old = 'functions/.env.demo-blockpang';
  if (existsSync(old) && readFileSync(old, 'utf8').split(/\r?\n/).some((line) => line.trim() && !/^\s*(#|APP_NAME=)/.test(line))) problems.push(`${old}: APP_NAME 말고 다른 값이 있음`);
  for (const [name, pattern] of Object.entries(SECRETS)) {
    // 값은 출력하지 않고 어느 커밋의 어느 파일인지만 알린다.
    const past = git('log', '--all', '-m', '--text', '-G', pattern, '--format=@%h', '--name-only').split('\n').filter(Boolean);
    let commit = '';
    for (const line of past) {
      if (line.startsWith('@')) commit = line.slice(1);
      else problems.push(`${name}: 커밋 ${commit}의 ${line}`);
    }
    const now = spawnSync('git', [...GIT, 'grep', '-lE', '--untracked', '--text', '-e', pattern], { encoding: 'utf8' });
    if (now.status !== 0 && now.status !== 1) throw new Error('git grep 실패');
    problems.push(...now.stdout.split('\n').filter(Boolean).map((path) => `${name}: 지금 폴더의 ${path}`));
  }
  return problems;
});

step('Firebase를 정해진 곳에서만 쓰는지', () => filesIn('src').filter((path) => /\.tsx?$/.test(path)).flatMap((path) => findMisuse(path, readFileSync(path, 'utf8')).map((each) => `${path}: ${each}`)).concat(findMisuse('index.html', readFileSync('index.html', 'utf8')).map((each) => `index.html: ${each}`)));

console.log('\n━━ 결과');
results.forEach(({ name, problems, seconds }) => console.log(`${problems.length === 0 ? '✓' : '✗'} ${name} (${seconds}초)${problems.length > 0 ? ` - ${problems.length}건` : ''}`));
const failed = results.filter(({ problems }) => problems.length > 0);
if (built) console.log(`\n공유 미리보기 주소: ${/og:url" content="([^"]+)"/.exec(readFileSync('dist/index.html', 'utf8'))?.[1] ?? '찾지 못함'} (site.config.ts에서 바꿔요)`);
console.log(failed.length === 0 ? '\n모두 통과했어요. 배포 순서는 docs/DEPLOY.md(Firebase)나 docs/DEPLOY_VERCEL.md를 보세요.' : `\n${failed.length}가지를 고친 뒤 다시 실행해 주세요. 아직 배포하지 마세요.`);
process.exitCode = failed.length === 0 ? 0 : 1;
