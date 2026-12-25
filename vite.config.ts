import react from '@vitejs/plugin-react';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // 보안 규칙 테스트는 에뮬레이터가 필요해서 npm run test:rules로만 실행한다.
  // 화면 테스트 파일은 첫 줄의 @vitest-environment로 jsdom을 고른다.
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: process.env.FIRESTORE_EMULATOR_HOST ? configDefaults.exclude : [...configDefaults.exclude, 'tests/rules/**'],
  },
});
