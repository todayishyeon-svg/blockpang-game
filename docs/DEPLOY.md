# Firebase Hosting에 배포하기

위에서부터 차례로 해요. **명령은 모두 직접 실행해요.** Vercel에 배포할 때도 1~5번은 꼭 필요해요. 그다음은 [DEPLOY_VERCEL.md](DEPLOY_VERCEL.md)로 가세요.

- `내프로젝트`는 Firebase 프로젝트 ID로 바꿔 적어요.
- 메뉴 이름은 2026년 12월에 공식 문서에서 확인한 영어 이름이에요. 한국어 콘솔에서 보이는 이름은 확인하지 못했어요.
- ⚠ 표시는 공식 문서에서 확인하지 못했거나 직접 봐야 하는 것이에요.
- **예시 랭킹은 실제 Firestore에 넣지 않아요.** `npm run seed`는 에뮬레이터에서만 써요.

## 1. Firebase 프로젝트와 Firestore 만들기

1. [Firebase 콘솔](https://console.firebase.google.com)에서 프로젝트를 만들어요.
2. **Databases & Storage > Firestore**에서 **Create database**를 눌러요.
3. 위치는 서울 **asia-northeast3**를 골라요. 나중에 바꿀 수 없으니 꼭 확인해요.
4. 모드는 **Production mode**를 골라요. 모두 막힌 채로 시작하고, 4번에서 우리 규칙을 올려요.

## 2. 로그인 방법 켜기

**Security > Authentication > Sign-in method**에서 두 가지를 켜고 저장해요.

- **Anonymous**(익명): 게스트로 시작할 때 써요.
- **Google**: 기록을 연결할 때 써요.

Storage는 쓰지 않으니 켜지 않아요.

## 3. 웹 앱을 등록하고 .env에 값 넣기

1. 프로젝트 첫 화면에서 웹 아이콘(또는 **Add app**)을 눌러 앱을 등록해요. 별명은 아무거나 괜찮아요.
2. 화면에 나온 값을 `.env`에 직접 넣어요. 이름은 `.env_example`에 있어요.
3. `VITE_USE_FIREBASE_EMULATOR`를 `false`로 바꿔요. `true`면 배포용 빌드가 멈춰요.

| .env의 이름 | Firebase 화면의 이름 |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
| `VITE_FIREBASE_APP_ID` | `appId` |

`.env`는 커밋하지 않아요. **배포가 끝나면 `VITE_USE_FIREBASE_EMULATOR`를 다시 `true`로 돌려놓아요.** `false`로 두고 `npm run dev`를 켜면 실제 프로젝트에 연결돼요.

공유 미리보기에 쓸 주소는 `site.config.ts`에 있어요. 비워 두면 `https://내프로젝트.web.app`을 써요. 다른 주소로 열 거라면 빌드하기 전에 적어요.

## 4. 규칙과 색인 먼저 배포하기

```bash
npx firebase login
npx firebase deploy --only firestore:rules --project 내프로젝트
npx firebase deploy --only firestore:indexes --project 내프로젝트
```

콘솔의 **Firestore > Indexes**에서 만드는 중이라는 표시가 사라질 때까지 기다려요. 색인이 준비되기 전에는 랭킹을 불러오지 못해요.

## 5. 점검 통과하기

```bash
npm run check:release
```

Java 25가 필요하고, 켜 둔 개발용 에뮬레이터는 끄지 않아도 돼요. 마지막에 `모두 통과했어요`가 나와야 해요. 하나라도 실패하면 배포하지 마세요. 통과하면 `dist`에 배포할 파일이 만들어져 있어요.

## 6. 미리보기로 확인한 뒤 배포하기

```bash
npx firebase hosting:channel:deploy preview --expires 7d --project 내프로젝트
```

나온 주소(`내프로젝트--preview-무작위글자.web.app`)를 휴대폰으로 열어 [RELEASE_CHECK.md](RELEASE_CHECK.md)의 휴대폰 목록을 확인해요.

- 주소를 아는 사람은 누구나 볼 수 있어요.
- **미리보기도 실제 Firestore와 계정을 써요.** 여기서 만든 기록은 진짜 랭킹에 남아요.
- 미리보기에서 Google 로그인을 하려면 그 주소가 승인된 도메인에 있어야 해요. 설치된 Firebase CLI는 채널을 배포할 때 자동으로 추가해요. 로그인이 안 되면 **Security > Authentication > Settings > Authorized domains > Add domain**에서 직접 추가해요.

괜찮으면 둘 중 하나로 실제 주소에 배포해요.

```bash
npx firebase hosting:clone 내프로젝트:preview 내프로젝트:live    # 방금 확인한 파일 그대로 (추천)
npx firebase deploy --only hosting --project 내프로젝트          # 지금 dist에 있는 파일
```

`hosting:clone`에는 사이트 ID를 적어요. 기본 사이트의 ID는 보통 프로젝트 ID와 같아요. 다르면 콘솔의 Hosting에 보이는 이름을 적어요.

## 7. API 키에 웹사이트 제한 걸기

Firebase의 웹 API 키는 방문자에게 보이는 값이에요. 다른 사이트가 가져다 쓰지 못하게 막아요.

1. [Google Cloud 콘솔의 Credentials](https://console.cloud.google.com/apis/credentials)에서 `Browser key`로 시작하는 키를 눌러요.
2. **Application restrictions**에서 **Websites**를 골라요.
3. **Add**로 아래 주소를 하나씩 넣고 **Done**, 마지막에 **Save**를 눌러요.

| 주소 | 까닭 |
| --- | --- |
| `내프로젝트.web.app/*` | 게임 주소 |
| `내프로젝트.firebaseapp.com/*` | 로그인 창이 쓰는 `authDomain`. **빠지면 Google 로그인이 안 돼요** |
| 미리보기 주소 전체 + `/*` | 미리보기에서도 확인할 때만. `*`는 주소 중간에 쓸 수 없어서 그대로 적어요 |
| 직접 연결한 도메인 + `/*` | 있을 때만 |

저장한 뒤 게스트 시작과 Google 로그인을 다시 확인해요. ⚠ 언제부터 적용되는지는 확인하지 못했으니, 바로 안 되면 몇 분 뒤에 다시 해 보세요.

## 8. 이전 배포로 되돌리기

1. 콘솔의 **Hosting & Serverless > Hosting**에서 **Release history**를 봐요.
2. 되돌릴 배포에 마우스를 올리고 ⋮ > **Roll back**을 눌러요.

되돌아가는 것은 화면 파일뿐이에요. **보안 규칙, 색인, 저장된 기록은 그대로예요.** 규칙까지 되돌리려면 예전 커밋의 `firestore.rules`로 4번을 다시 해요.

## 9. 하루 무료 한도 보기

| 항목 | 무료 한도 | 보는 곳 |
| --- | --- | --- |
| Hosting 전송량 | 하루 360MB. ⚠ 공식 문서의 다른 쪽에는 한 달 10GB라고 적혀 있어요 | **Hosting > Usage** |
| Firestore 쓰기 | 하루 20,000회 | **Databases & Storage > Firestore > Usage** |
| Firestore 읽기 | 하루 50,000회 | 위와 같음 |

- Firestore는 태평양 시각 자정쯤(한국은 오후 4~5시) 다시 0부터 세요.
- 처음 온 사람이 게임까지 열면 약 1.2MB를 받아요. 하루 360MB면 새 방문자 약 300명이에요.
- 랭킹을 한 번 읽을 때 약 51회를 읽어요. 5분 동안은 다시 읽지 않아요.
- 무료 요금제에서 Hosting 한도를 넘으면 사이트가 멈출 수 있어요.

## 출처

[Hosting 설정](https://firebase.google.com/docs/hosting/full-config) · [미리보기 채널](https://firebase.google.com/docs/hosting/test-preview-deploy) · [배포 관리와 되돌리기](https://firebase.google.com/docs/hosting/manage-hosting-resources) · [Hosting 한도](https://firebase.google.com/docs/hosting/usage-quotas-pricing) · [Firestore 시작](https://firebase.google.com/docs/firestore/quickstart) · [Firestore 한도](https://firebase.google.com/docs/firestore/quotas) · [Google 로그인](https://firebase.google.com/docs/auth/web/google-signin) · [Firebase API 키](https://firebase.google.com/docs/projects/api-keys) · [API 키 제한](https://docs.cloud.google.com/docs/authentication/api-keys)
