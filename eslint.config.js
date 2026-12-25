import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const noRouterDom = { name: 'react-router-dom', message: 'react-router를 쓴다.' };
const noFirebase = { regex: '^@?firebase(/|$)', message: 'firebase는 src/services, tools, tests에서만 가져온다.' };
const noServices = { group: ['**/services', '**/services/**', '**/app/**'], message: '게임 폴더는 저장과 계정을 모른다. 콜백으로 알린다.' };
const noReact = { group: ['react', 'react-dom', 'react/*', 'react-router'], message: '게임 규칙은 순수 TypeScript다.' };
const restrict = (...patterns) => ({ 'no-restricted-imports': ['error', { paths: [noRouterDom], patterns }] });

export default defineConfig(
  { ignores: ['dist', 'node_modules'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  { rules: restrict() },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
    rules: {
      ...restrict(noFirebase),
      'no-restricted-globals': ['error', { name: 'localStorage', message: 'src/services/local.ts로만 쓴다.' }, 'sessionStorage'],
    },
  },
  { files: ['src/services/**'], rules: { ...restrict(), 'no-restricted-globals': 'off' } },
  { files: ['src/game/**'], rules: restrict(noFirebase, noServices) },
  { files: ['src/game/rules/**'], rules: restrict(noFirebase, noServices, noReact) },
);
