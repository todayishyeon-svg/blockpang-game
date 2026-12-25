# 블록팡 (Block Pang)

웹에서 하는 스테이지형 3매치 퍼즐이에요. 요구사항은 [docs/PRD.md](docs/PRD.md), 개발 규칙은 [CLAUDE.md](CLAUDE.md)에 있어요.

## 준비

- Node.js 24
- Java 25 이상 (에뮬레이터를 켤 때만 필요해요)

```bash
npm ci
cp .env_example .env      # .env가 없을 때만. 이미 있으면 덮어쓰지 마세요
```

`VITE_USE_FIREBASE_EMULATOR=true`이면 나머지 값은 비워 둬도 돼요. `false`인데 빈 값이 있으면 게임 대신 비어 있는 변수 이름을 보여 줘요. 배포용 빌드(`npm run build`)는 모든 값이 있고 이 값이 `false`일 때만 돼요.

## 실행

```bash
npm run dev:all           # 에뮬레이터를 켜고, 예시 랭킹을 넣고, 개발 서버까지 한 번에
npm run dev               # 개발 서버만 http://localhost:5173
npm run emulators         # 에뮬레이터만. Auth 9099, Firestore 8080, 관리 화면 http://localhost:4000
npm run seed              # 켜져 있는 에뮬레이터에 예시 랭킹 10개 넣기. 이미 있으면 넣지 않아요
```

`dev:all`은 `dev`, `emulators`와 함께 켤 수 없어요. 끌 때는 Ctrl+C를 **한 번만** 누르고 `Export complete`가 나올 때까지 기다리세요. 데이터가 `.emulator-data`에 남아 다음에 다시 불러와요. 창을 바로 닫으면 저장되지 않아요. 처음부터 다시 하려면 에뮬레이터를 끄고 이 폴더를 지우세요.

게스트 로그인과 기록 저장에 에뮬레이터가 필요해요. `npm run dev`만 켜면 시작 화면에서 더 나아갈 수 없어요.

## 검사

```bash
npm test                                      # 에뮬레이터가 필요 없는 모든 테스트
npm run test:rules                            # 보안 규칙과 서버 저장 테스트. 전용 에뮬레이터를 다른 포트(8180)에 따로 켰다가 꺼요
npm run test:auth                             # 계정 연결과 합치기 테스트. test:rules와 같은 포트를 써서 동시에 돌리지 않아요
npx vitest run tests/save.test.ts             # 파일 하나
npx vitest run -t "망치는 고른 블록만"          # 이름으로 하나
npm run lint
npm run typecheck
npm run build:dev                             # 에뮬레이터에 연결하는 빌드. dist-dev/에 만들어요. npm run preview:dev로 열어요
npm run build                                 # 배포용 빌드. dist/에 만들어요
```

## 배포

```bash
npm run check:release                         # 배포 전에 모든 검사와 빌드를 차례로. 약 3분
```

Firebase Hosting은 [docs/DEPLOY.md](docs/DEPLOY.md), Vercel은 [docs/DEPLOY_VERCEL.md](docs/DEPLOY_VERCEL.md)를 순서대로 따라 해요. 남은 확인은 [docs/RELEASE_CHECK.md](docs/RELEASE_CHECK.md), 서버 요청이 실패했을 때의 안내는 [docs/FAILURE_MESSAGES.md](docs/FAILURE_MESSAGES.md)에 있어요.

## 난이도 확인

```bash
npm run simulate                              # 스테이지마다 800판(약 45초)
npm run simulate -- 100                       # 판 수를 줄여 빠르게
```

자동 사용자가 스테이지마다 게임을 해 보고 성공률과 점수를 표로 보여 줘요. 예상 성공률과 6%p 넘게 다르거나 최고 점수가 상한(15,000점)에 가까우면 따로 알려 줘요. 판 수가 같으면 결과도 항상 같아요.

## 지금 되는 것

게스트로 시작해서 게임을 하고, 새로고침해도 하던 판을 이어 하고, 모은 코인으로 상점에서 아이템을 사서 쓸 수 있어요. 게스트 기록을 Google 계정에 연결하거나, 이미 쓰던 계정의 기록과 합칠 수 있어요. 랭킹에서 상위 50명과 내 순위를 보고, 불쾌한 글을 신고하고, 결과를 친구에게 공유할 수 있어요. 신고를 확인하고 글을 숨기는 방법은 [docs/ADMIN.md](docs/ADMIN.md)에 있어요.

공유 이미지는 `public/og.png`(1200×630)이고, 미리보기에 넣을 전체 주소는 `site.config.ts`에만 있어요.

에뮬레이터에서는 진짜 Google 대신 연습용 로그인 창이 열려요. `Add new account`를 눌러 아무 이메일이나 넣으면 돼요.

## 구조

- `src/app/router.tsx`: 모든 주소. 게임 화면은 시작할 때 내려받아요.
- `src/app/gates.tsx`: 문지기. 로그인 확인, 세이브 불러오기, 스테이지 번호 검사를 차례대로 하고, 준비된 값만 안쪽 화면에 넘겨요.
- `src/app/env.ts`: 환경 변수를 읽는 유일한 곳이에요. 에뮬레이터 쪽 값은 배포용 빌드에서 통째로 빠져요.
- `site.config.ts`: 배포할 주소. 배포처를 고른 뒤 여기만 바꿔요.
- `firebase.json`의 `hosting`과 `vercel.json`: 두 배포처의 설정. 같은 결과가 나오는지 `tests/hosting.test.ts`가 비교해요.
- `tools/release`: 배포 전 점검. 비밀값이나 개발용 값이 섞였는지 찾아요.
- `src/app/inApp.ts`: 카카오톡 같은 앱 속 브라우저인지 가리는 유일한 곳. 바깥 브라우저를 여는 주소도 만들어요.
- `src/app/run.ts`: 한 판의 시작, 이어하기, 끝내기. 결과를 세이브에 반영해요.
- `src/services/auth.ts`: 게스트와 Google 시작, 계정 연결, 로그아웃, 계정 삭제. 로그인 상태를 `subscribeAuth`로 알려요.
- `src/services/link.ts`: 계정 연결과 기록 합치기의 순서. 기존 기록은 보조 Firebase 앱으로 읽고, 합치기를 누를 때까지 기본 앱은 게스트로 남아요.
- `src/services/pending.ts`: 끊긴 합치기(`pendingMerge`)를 남기고, 로그인할 때마다 이어서 옮겨요. 어디서 끊겨도 다시 하면 같은 결과가 돼요.
- `src/services/erase.ts`: 기록 삭제. 랭킹, 세이브, 이 기기의 값, 계정 순서로 지워요.
- `src/game/rules/index.ts`: PRD 게임 규칙의 공개 함수예요. 받은 상태는 바꾸지 않고, 새 상태와 애니메이션용 단계별 기록을 돌려줘요. 난수 상태도 게임 상태 안에 있어서 같은 시드와 같은 행동이면 결과가 같아요.
- `src/game/GameCanvas.tsx`: Phaser 게임판을 React 화면에 붙이고 떼는 곳이에요. `src/game/scenes/BoardScene.ts`가 규칙의 기록을 순서대로 재생하고, 화면과는 `src/game/bus.ts`의 이벤트로만 이야기해요.
- `src/data/stages.json`: 실제 스테이지 10개. `src/data/stages.ts`가 형식을 검사해서 읽어요.
- `src/services/save.ts`: 세이브 저장. `loadSave(uid)`, `finishRun(result)`, `flush()`를 쓰고 `subscribeSave`로 바뀐 값을 들어요. 이 기기에 먼저 저장하고, 서버에는 트랜잭션으로 합쳐서 써요.
- `src/services/saveData.ts`: 세이브 형식, 코인 계산, 합치기. 순수 함수만 있어요.
- `src/services/shop.ts`: 상점 구매. `buy(item)`은 서버에 저장된 뒤에만 코인을 바꾸고, 8초를 넘으면 서버를 다시 읽어 확인해요. 가격은 `saveData.ts`의 `PRICES`에 있고, 보안 규칙의 값과 같은지 테스트가 확인해요.
- `src/services/ranking.ts`: 랭킹 읽기(5분 보관), 내 순위, 신고. 세이브 트랜잭션에서 랭킹을 함께 쓰는 `prepareRanking`도 여기 있어요.
- `src/services/text.ts`: 닉네임과 소감의 글자 수와 내용 검사. 금지어는 `src/data/bannedWords.ts`에만 있어요.
- `src/services/local.ts`: localStorage를 쓰는 유일한 곳. 막히면 메모리로 대신해요.
- `src/services/errors.ts`: 오류 코드를 화면 문장으로 바꾸고, 8초까지만 기다려요.
- `firestore.rules`: 보안 규칙. `docs/PRD.md`의 코드와 똑같이 유지해요. 식을 1,000개까지만 계산할 수 있어서, 검사를 더할 때는 `npm run test:rules`로 꼭 확인해요.
- `firebase.test.json`: 규칙 테스트 전용 포트. 개발용 에뮬레이터의 데이터를 지우지 않게 나눠 뒀어요.
- `tools/seed`: 예시 랭킹. 에뮬레이터 주소가 아니면 바로 멈춰요.
- `src/components/Frame.tsx`: 375×812 디자인을 화면에 맞추는 틀. 모자란 높이를 CSS 변수 `--short`로 줘요.
