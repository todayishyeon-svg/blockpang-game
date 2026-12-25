import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const routerDom = { regex: '^react-router-dom(/|$)', message: 'react-router를 쓴다.' };
const firebase = { regex: '^(@?firebase|firebase-admin)(/|$)', message: 'firebase는 src/services, tools, tests에서만 가져온다.' };
const outside = { regex: '^[.]{1,2}/(.*/)?(services|app|screens)(/|$)', message: '게임 폴더는 저장, 계정, 화면을 모른다. 콜백으로 알린다.' };
const libraries = { regex: '^(react|react-dom|react-router|phaser)(/|$)', message: '게임 규칙은 순수 TypeScript다.' };

const storage = {
  selector: 'MemberExpression[object.name=/^(window|globalThis|self)$/][property.name=/^(local|session)Storage$/]',
  message: 'src/services/local.ts로만 쓴다.',
};
/** import 문과 import() 호출을 함께 막는다. 선택자의 정규식에는 /를 쓸 수 없어 \x2F로 바꾼다. */
const restrict = (bans, syntax = []) => ({
  'no-restricted-imports': ['error', { patterns: bans }],
  'no-restricted-syntax': ['error', ...syntax, ...bans.map(({ regex, message }) => ({
    selector: `ImportExpression[source.value=/${regex.replaceAll('/', '\\x2F')}/]`, message,
  }))],
});

export default defineConfig(
  { ignores: ['dist', 'dist-dev', 'node_modules'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  { rules: restrict([routerDom]) },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
    rules: {
      ...restrict([routerDom, firebase], [storage]),
      'no-restricted-globals': ['error', { name: 'localStorage', message: storage.message }, { name: 'sessionStorage', message: storage.message }],
    },
  },
  { files: ['src/services/**'], rules: restrict([routerDom], [storage]) },
  { files: ['src/services/local.ts'], rules: { 'no-restricted-globals': 'off' } },
  { files: ['src/game/**'], rules: restrict([routerDom, firebase, outside], [storage]) },
  { files: ['src/game/rules/**'], rules: restrict([routerDom, firebase, outside, libraries], [storage]) },
);
