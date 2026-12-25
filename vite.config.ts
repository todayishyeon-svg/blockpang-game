import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // 보안 규칙과 계정 연결 테스트는 에뮬레이터가 필요해서 npm run test:rules와 test:auth로만 실행한다.
  // 화면 테스트 파일은 첫 줄의 @vitest-environment로 jsdom을 고른다.
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: mode === 'rules' ? configDefaults.exclude : [...configDefaults.exclude, 'tests/rules/**', 'tests/auth/**'],
  },
}));
