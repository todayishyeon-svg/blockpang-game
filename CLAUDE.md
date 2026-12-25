# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 명령

```bash
npm run dev                                   # 개발 서버
npm test                                      # 모든 테스트
npx vitest run tests/board.test.ts            # 파일 하나
npx vitest run -t "망치는 고른 블록만"          # 이름으로 하나
npm run typecheck
npm run lint
npm run build                                 # 타입 검사 후 dist/ 생성
```

## 현재 상태

디자인의 모든 화면이 예시 데이터로 움직인다. Firebase 로그인·저장, 실제 랭킹, 소리와 진동, Phaser 판은 아직 없다. Google 로그인과 계정 합치기는 `src/data/samples.ts`의 예시 기록을 넣는 흉내다. `.env` 값도 아직 읽지 않는다.

## 구조

- `src/game/rules/board.ts`: 판 규칙. React도 저장도 모르는 순수 함수이고, 난수는 인자로 받는다.
- `src/game/session.ts`: 한 판의 진행(바꾸기 → 지우기 → 떨어지기 → 연쇄). 단계마다 새 `GameView`를 만들고 `Board.tsx`는 CSS 전환으로 움직임을 보여 준다. 저장과 아이템 차감은 `GameEvents` 콜백으로만 알린다. 화면을 떠나면(`stop`) 기다림 없이 차례를 끝까지 계산해 저장한다.
- `src/app/player.ts`: 계정, 기록, 코인, 하던 판을 담는 유일한 저장소. 화면은 `usePlayer()`로 읽고 여기 있는 함수로만 바꾼다. 저장은 `src/services/local.ts`(localStorage를 쓰는 유일한 곳)를 거친다.
- `src/app/App.tsx`: 주소와 문지기. 기록이 없으면 `/`로, 있으면 `/`에서 `/home`으로 보낸다. 목표 안내(S3)는 `/home?goal=번호`다.
- `player`를 바꾸면서 화면을 옮길 때는 한 이벤트 처리 함수 안에서 함께 한다. `BrowserRouter`의 `useTransitions={false}`가 이 둘을 한 번에 그리게 한다.

## 화면 규칙

- 디자인 기준은 375×812다. `Frame`이 배율(`zoom`)을 맞추고, 812px보다 모자란 높이를 `--short`(0~172px)로 준다. 위쪽 여백은 `calc(46px - var(--short) * 0.2)`처럼 줄인다. 640px까지 확인한다.
- 색은 `src/styles/tokens.css` 변수만 쓴다. 버튼은 44px 이상, 문구는 쉬운 한국어 "~해요" 말투로 쓴다.
- 서버가 없어 생기지 않는 상태는 개발 서버에서 `?state=`로 본다: `/?state=blocked|inapp`, `/home?state=saving|busy|auth|read`, `/ranking?state=empty`, `/shop?state=fail`.
- `react-router`를 쓴다(`react-router-dom` 아님).

## 환경 변수

| 파일 | 커밋 | 내용 |
|---|---|---|
| `.env` | 안 함 | 웹 앱의 실제 값. Firebase 설정과 `VITE_USE_FIREBASE_EMULATOR` |
| `.env_example` | 함 | `.env`의 빈 양식. 변수를 추가하면 여기에도 이름만 추가한다 |
| `functions/.secret.local` | 안 함 | 함수 에뮬레이터용 비밀값 `ACCOUNT_HMAC_SECRET` |
| `functions/.env.demo-blockpang` | 함 | 에뮬레이터 프로젝트 `demo-blockpang`에서 쓰는 `APP_NAME` |

- `VITE_`로 시작하는 값은 빌드 결과에 공개된다. 서버 비밀값에는 이 접두사를 쓰지 않는다.
- `VITE_AIT_*`(앱인토스)와 `VITE_OG_IMAGE_URL`은 양식에만 있고 `.env`에는 아직 없다.
- 양식의 이름은 `.env.example`이 아니라 `.env_example`이다.
- `.env`와 `functions/.secret.local`은 Git으로 되살릴 수 없으니 지우거나 덮어쓰지 않는다.
