import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // 화면 테스트 파일은 첫 줄의 @vitest-environment로 jsdom을 고른다.
  test: { include: ['tests/**/*.test.{ts,tsx}'] },
});
