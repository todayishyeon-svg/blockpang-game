import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { loadEnv } from 'vite';
import { configDefaults, defineConfig } from 'vitest/config';
import { siteUrl } from './site.config.ts';
import { releaseProblems } from './tools/release/env.ts';

/** index.html의 __SITE__를 실제 주소로 바꾼다. 공유 미리보기는 전체 주소만 알아듣는다. */
const site = (projectId: string): Plugin => ({
  name: 'site-url',
  transformIndexHtml: (html) => html.replaceAll('__SITE__', siteUrl(projectId)),
});

export default defineConfig(({ command, mode }) => {
  // npm run build:dev와 preview:dev. .env에 무엇이 있든 에뮬레이터에 연결하고, 배포하는 dist와 다른 폴더에 만든다.
  const emulator = mode === 'emulator';
  if (emulator) process.env.VITE_USE_FIREBASE_EMULATOR = 'true';
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  // dist에는 배포할 수 있는 것만 만든다. Vercel에서는 .env 대신 프로젝트에 등록한 값을 읽는다.
  const problems = command === 'build' && !emulator ? releaseProblems(env) : [];
  if (problems.length > 0) {
    throw new Error(`배포용 빌드를 멈췄어요.\n${problems.map((each) => `  - ${each}`).join('\n')}\n.env(Vercel은 프로젝트의 환경 변수)를 확인해 주세요. 에뮬레이터용 빌드는 npm run build:dev예요.\n`);
  }
  return {
    plugins: [react(), site(env.VITE_FIREBASE_PROJECT_ID ?? '')],
    build: { outDir: emulator ? 'dist-dev' : 'dist' },
    // 보안 규칙과 계정 연결 테스트는 에뮬레이터가 필요해서 npm run test:rules와 test:auth로만 실행한다.
    // 화면 테스트 파일은 첫 줄의 @vitest-environment로 jsdom을 고른다.
    test: {
      include: ['tests/**/*.test.{ts,tsx}'],
      exclude: mode === 'rules' ? configDefaults.exclude : [...configDefaults.exclude, 'tests/rules/**', 'tests/auth/**'],
    },
  };
});
