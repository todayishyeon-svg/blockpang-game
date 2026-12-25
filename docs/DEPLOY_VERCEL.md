# Vercel에 배포하기

화면 파일만 Vercel에 올려요. **로그인, 기록, 보안 규칙은 그대로 Firebase를 써요.** 명령은 모두 직접 실행해요.

- `내게임`은 Vercel 프로젝트 이름, `내프로젝트`는 Firebase 프로젝트 ID로 바꿔 적어요.
- 메뉴 이름은 2026년 12월에 공식 문서에서 확인한 영어 이름이에요. ⚠ 표시는 확인하지 못한 것이에요.
- `vercel.json`이 저장소를 연결해도 자동으로 배포되지 않게 막아요(`git.deploymentEnabled: false`).

## 1. Firebase 먼저 끝내기

[DEPLOY.md](DEPLOY.md)의 **1~4번**(프로젝트와 Firestore, 로그인 방법, 웹 앱 등록, 규칙과 색인 배포)을 먼저 해요. Vercel을 골라도 꼭 필요해요. 규칙이 없으면 기록과 랭킹이 저장되지 않아요.

## 2. 점검 통과하기

```bash
npm run check:release
```

Vercel은 이 점검을 하지 않으니 배포하기 전에 내 컴퓨터에서 통과해야 해요.

## 3. 프로젝트를 만들고 환경 변수 넣기

```bash
npx vercel@latest login
npx vercel@latest project create 내게임
npx vercel@latest link --project 내게임
```

Vercel 화면에서 프로젝트를 열고 **Settings > Environment Variables**에 여섯 개를 **Production과 Preview 모두**에 넣어요. 값은 내 `.env`를 보고 직접 넣어요.

| 이름 | 값 |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | `.env`와 같은 값 |
| `VITE_FIREBASE_AUTH_DOMAIN` | `.env`와 같은 값. Vercel 주소로 바꾸지 않아요 |
| `VITE_FIREBASE_PROJECT_ID` | `.env`와 같은 값 |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `.env`와 같은 값 |
| `VITE_FIREBASE_APP_ID` | `.env`와 같은 값 |
| `VITE_USE_FIREBASE_EMULATOR` | `false` |

하나라도 비었거나 마지막 값이 `false`가 아니면 빌드가 멈추고 빠진 이름만 알려 줘요. `VITE_`로 시작하는 값은 방문자에게 보여요. 서비스 계정 키 같은 비밀값은 넣지 마세요.

## 4. 올라갈 파일 확인하기

```bash
npx vercel@latest deploy --dry --json
```

아무것도 올리지 않고 목록만 보여 줘요. `.env`, `docs`, `tests`, `.emulator-data`, 서비스 계정 JSON이 **없어야** 하고, `src`, `public`, `tools`, `package-lock.json`, `site.config.ts`, `vite.config.ts`가 **있어야** 해요.

## 5. 배포하기

> **새 프로젝트의 첫 배포는 `--prod`를 붙이지 않아도 바로 실제 주소로 공개돼요.** 미리보기로 먼저 볼 수 없으니 1~4번을 끝낸 뒤에 하세요.

```bash
npx vercel@latest deploy          # 첫 배포는 실제 주소, 그다음부터는 미리보기
npx vercel@latest deploy --prod   # 두 번째부터 실제 주소에 배포할 때
```

실제 주소가 정해지면 `site.config.ts`의 `SITE_URL`에 적고 한 번 더 `--prod`로 배포해요. 그래야 공유 미리보기의 그림과 주소가 맞아요. 바꾸지 않으면 Firebase 주소를 가리켜서, Firebase Hosting에 배포하지 않았다면 그림이 나오지 않아요.

## 6. 승인된 도메인에 Vercel 주소 넣기

Firebase 콘솔의 **Security > Authentication > Settings > Authorized domains > Add domain**에 실제 Vercel 주소(예: `내게임.vercel.app`)를 넣어요. `https://`와 `/`는 빼요.

넣지 않으면 `auth/unauthorized-domain` 오류로 Google 로그인이 안 돼요. 게임 화면에는 "시작하지 못했어요"나 "연결하지 못했어요"라고만 나와요. 게스트 시작은 되는데 Google만 안 되면 여기부터 확인해요.

## 7. API 키 제한에 주소 넣기

[DEPLOY.md 7번](DEPLOY.md)처럼 웹사이트 제한을 걸었다면 두 주소가 모두 있어야 해요.

- `내게임.vercel.app/*`
- `내프로젝트.firebaseapp.com/*` (`VITE_FIREBASE_AUTH_DOMAIN`의 값)

## 8. 휴대폰으로 확인하기

- [ ] 게스트로 시작돼요
- [ ] 한 판을 끝내면 결과가 나오고, 새로고침해도 기록이 있어요
- [ ] Google 계정에 연결돼요
- [ ] 랭킹에 내 기록이 보여요
- [ ] `/ranking`에서 새로고침해도 랭킹 화면이 나와요

## 9. 값을 바꾸거나 되돌리기

**환경 변수를 바꾸면 다시 배포해야 해요.** 이미 배포한 것은 옛 값을 계속 써요.

이전 배포로 되돌리려면 둘 중 하나로 해요.

- 화면: 프로젝트 첫 화면의 **Production Deployment**에서 **Instant Rollback**
- 명령: `npx vercel@latest rollback`

무료(Hobby) 요금제는 바로 앞의 배포로만 되돌릴 수 있어요. 되돌려도 환경 변수, 보안 규칙, 저장된 기록은 그대로예요. **되돌린 뒤에는 새로 배포해도 실제 주소가 자동으로 바뀌지 않아요.** 고친 배포를 `npx vercel@latest promote 배포주소`로 직접 올려요.

## 미리보기 주소에서 알아 둘 것

- 미리보기 주소는 배포할 때마다 달라져요. 승인된 도메인에 없는 주소라서 Google 로그인이 안 될 수 있어요. 게스트로 확인하세요.
- 기본 설정(Standard Protection)에서는 실제 주소가 아닌 곳을 Vercel에 로그인한 사람만 볼 수 있어요. ⚠ 내 팀의 기본값은 다를 수 있으니 **Settings > Deployment Protection**에서 확인하세요.
- 미리보기도 실제 Firestore를 써요. 여기서 만든 기록은 진짜 랭킹에 남아요.
- ⚠ 무료 요금제로 상업적인 서비스를 해도 되는지는 확인하지 못했어요. 광고나 결제를 붙이기 전에 [요금제 안내](https://vercel.com/docs/plans/hobby)를 확인하세요.

## 출처

[vercel.json](https://vercel.com/docs/project-configuration/vercel-json) · [자동 배포 끄기](https://vercel.com/docs/project-configuration/git-configuration) · [Node.js 버전](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) · [.vercelignore](https://vercel.com/docs/deployments/vercel-ignore) · [vercel deploy](https://vercel.com/docs/cli/deploy) · [vercel project](https://vercel.com/docs/cli/project) · [환경 변수](https://vercel.com/docs/environment-variables) · [Instant Rollback](https://vercel.com/docs/instant-rollback) · [vercel rollback](https://vercel.com/docs/cli/rollback) · [Deployment Protection](https://vercel.com/docs/deployment-protection) · [Firebase 로그인 문제 해결](https://firebase.google.com/docs/auth/faq-and-troubleshooting)
