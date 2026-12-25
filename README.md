# 블록팡 (Block Pang)

웹에서 하는 스테이지형 3매치 퍼즐이에요. 요구사항은 [docs/PRD.md](docs/PRD.md), 개발 규칙은 [CLAUDE.md](CLAUDE.md)에 있어요.

## 준비

- Node.js 24
- Java 25 이상 (에뮬레이터를 켤 때만 필요해요)

```bash
npm ci
cp .env_example .env      # .env가 없을 때만. 이미 있으면 덮어쓰지 마세요
```

`VITE_USE_FIREBASE_EMULATOR=true`이면 나머지 값은 비워 둬도 돼요. `false`인데 빈 값이 있으면 게임 대신 비어 있는 변수 이름을 보여 줘요.

## 실행

```bash
npm run dev:all           # 에뮬레이터를 켜고, 예시 랭킹을 넣고, 개발 서버까지 한 번에
npm run dev               # 개발 서버만 http://localhost:5173
npm run emulators         # 에뮬레이터만. Auth 9099, Firestore 8080, 관리 화면 http://localhost:4000
npm run seed              # 켜져 있는 에뮬레이터에 예시 랭킹 10개 넣기. 이미 있으면 넣지 않아요
```

`dev:all`은 `dev`, `emulators`와 함께 켤 수 없어요. 끌 때는 Ctrl+C를 **한 번만** 누르고 `Export complete`가 나올 때까지 기다리세요. 데이터가 `.emulator-data`에 남아 다음에 다시 불러와요. 창을 바로 닫으면 저장되지 않아요. 처음부터 다시 하려면 에뮬레이터를 끄고 이 폴더를 지우세요.

지금은 화면이 Firebase를 부르지 않아서 에뮬레이터 없이도 모든 화면을 볼 수 있어요.

## 검사

```bash
npm test                                      # 에뮬레이터가 필요 없는 모든 테스트
npm run test:rules                            # 보안 규칙과 서버 저장 테스트. 전용 에뮬레이터를 다른 포트(8180)에 따로 켰다가 꺼요
npx vitest run tests/board.test.ts            # 파일 하나
npx vitest run -t "망치는 고른 블록만"          # 이름으로 하나
npm run lint
npm run typecheck
npm run build                                 # 타입 검사를 먼저 하고 dist/를 만들어요
```

## 난이도 확인

```bash
npm run simulate                              # 스테이지마다 800판(약 45초)
npm run simulate -- 100                       # 판 수를 줄여 빠르게
```

자동 사용자가 스테이지마다 게임을 해 보고 성공률과 점수를 표로 보여 줘요. 예상 성공률과 6%p 넘게 다르거나 최고 점수가 상한(15,000점)에 가까우면 따로 알려 줘요. 판 수가 같으면 결과도 항상 같아요.

## 지금 되는 것

디자인의 모든 화면이 예시 데이터로 움직여요. Google 로그인, 계정 합치기, 랭킹은 흉내예요. 게임판은 임시로 React가 그리고, 개발 3단계에서 Phaser로 바꿔요. Firestore 보안 규칙은 준비됐지만 화면과는 아직 연결하지 않았어요.

## 구조

- `src/app/router.tsx`: 모든 주소와 문지기(loader). 저장값을 바꾸고 화면을 옮겨도 엉뚱한 곳으로 가지 않도록 검사는 loader에서만 해요.
- `src/app/env.ts`: 환경 변수를 읽는 유일한 곳이에요.
- `src/app/player.ts`: 계정, 기록, 코인, 하던 판을 담는 저장소. 화면은 `usePlayer()`로 읽어요.
- `src/game/rules/index.ts`: PRD 게임 규칙의 공개 함수예요. 받은 상태는 바꾸지 않고, 새 상태와 애니메이션용 단계별 기록을 돌려줘요. 난수 상태도 게임 상태 안에 있어서 같은 시드와 같은 행동이면 결과가 같아요.
- `src/data/stages.json`: 실제 스테이지 10개. `src/data/stages.ts`가 형식을 검사해서 읽어요. 지금 화면은 디자인 예시인 `sampleStages.json`을 써요.
- `src/game/rules/board.ts`: 지금 화면이 쓰는 임시 규칙이에요. 3단계에서 Phaser 판을 붙일 때 위의 규칙으로 바꿔요.
- `src/game/session.ts`: 한 판의 진행. 저장은 콜백으로만 알려요.
- `src/services/save.ts`: 세이브 저장. `loadSave(uid)`, `finishRun(result)`, `flush()`를 쓰고 `subscribeSave`로 바뀐 값을 들어요. 이 기기에 먼저 저장하고, 서버에는 트랜잭션으로 합쳐서 써요. 화면과는 아직 연결하지 않았어요.
- `src/services/saveData.ts`: 세이브 형식, 코인 계산, 합치기. 순수 함수만 있어요.
- `src/services/local.ts`: localStorage를 쓰는 유일한 곳. 막히면 메모리로 대신해요.
- `src/services/errors.ts`: 오류 코드를 화면 문장으로 바꾸고, 8초까지만 기다려요.
- `firestore.rules`: 보안 규칙. `docs/PRD.md`의 코드와 똑같이 유지해요. 식을 1,000개까지만 계산할 수 있어서, 검사를 더할 때는 `npm run test:rules`로 꼭 확인해요.
- `firebase.test.json`: 규칙 테스트 전용 포트. 개발용 에뮬레이터의 데이터를 지우지 않게 나눠 뒀어요.
- `tools/seed`: 예시 랭킹. 에뮬레이터 주소가 아니면 바로 멈춰요.
- `src/components/Frame.tsx`: 375×812 디자인을 화면에 맞추는 틀. 모자란 높이를 CSS 변수 `--short`로 줘요.

서버가 없어 생기지 않는 상태는 개발 서버에서 주소로 볼 수 있어요: `/?state=blocked|inapp`, `/home?state=saving|busy|auth|read`, `/ranking?state=empty`, `/shop?state=fail`
