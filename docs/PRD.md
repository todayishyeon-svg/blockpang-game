# 블록팡 (Block Pang) PRD: 웹 버전

2026년 12월 25일 · @현

블록팡은 제한된 이동 횟수 안에 목표를 달성하는 스테이지형 3매치 퍼즐이다. 먼저 웹에 출시하고 같은 게임을 앱인토스에 맞춘다. 화면은 ‘UI·UX 화면 디자인’ 탭, 구현은 ‘코딩’ 탭에 정리한다.

## 제품 요약

한 판이 1\~3분 안에 끝나는 퍼즐이다. 게스트로 바로 시작하고, Google 계정에 연결하면 다른 기기에서도 이어서 한다.

| 항목 | 결정 |
| --- | --- |
| 프로그램명 | 블록팡 (Block Pang) |
| 장르 | 스테이지 클리어형 3매치 퍼즐, 2D HTML5 |
| 출시 순서 | 1차 웹(Firebase Hosting), 2차 앱인토스 |
| 화면 | 모바일 세로 화면, 기준 폭 375px. PC에서는 가운데에 표시 |
| 로그인 | 게스트, Google |
| 저장 | Firestore가 기준, 브라우저 localStorage가 보조 |
| 상점 | 게임에서 모은 코인으로만 구매. 실제 결제 없음 |
| 예시 데이터 | 스테이지 10개, 예시 랭킹 10개 |
| 사용자 입력 데이터 | 닉네임과 한 줄 소감. 사진 올리기 없음 |

## 출시 범위

웹에서 게임과 저장을 완성한 뒤, 게임판은 그대로 두고 로그인과 저장 부분만 앱인토스에 맞게 바꾼다.

| 구분 | 1차 웹 | 2차 앱인토스 |
| --- | --- | --- |
| 로그인 | 게스트, Google | 앱인토스의 게임 사용자 식별값. 로그인 창 없음 |
| 보조 저장 | localStorage | 앱인토스 Storage |
| 랭킹 | 앱 안 랭킹 | 앱 안 랭킹과 토스 리더보드 |
| 공유 | 휴대폰 공유 창, 주소 복사 | 토스 공유 링크 |
| 광고 | 없음 | 이동 추가 보상형 광고, 전면 광고 |
| 배포 | Firebase Hosting | 앱인토스 콘솔 |
| 서버 함수 | 없음 | 식별값을 Firebase 로그인으로 바꾸는 함수 필요 |

두 버전의 로그인이 다른 이유는 앱인토스가 미니앱 안에서 토스 로그인 외의 로그인과 소셜 로그인을 허용하지 않기 때문이다([서비스 오픈 정책](https://developers-apps-in-toss.toss.im/intro/guide)). 웹의 기록을 토스 버전으로 옮기는 기능은 정책을 확인한 뒤 정한다.

2차의 자세한 연동과 출시 절차는 [앱인토스 버전 PRD](https://claude.ai/artifact/DcHqZ7ZCXncDG1q7XsSgB8)에 있다.

## 무료 사용량

1차 웹은 무료 요금제(Spark)로 시작할 수 있다. 가장 먼저 부딪힐 한도는 저장이 아니라 내려받는 용량이다.

| 항목 | 하루 무료 한도 | 블록팡 사용량 | 대략의 여유 |
| --- | --- | --- | --- |
| Hosting 전송 | 360MB | 첫 방문에 1.5MB | 새 방문자 약 240명 |
| Firestore 쓰기 | 20,000회 | 한 판에 최대 2회 | 약 10,000판 |
| Firestore 읽기 | 50,000회 | 랭킹 한 번에 약 51회 | 랭킹 보기 약 980번 |

한도는 [Firebase 요금표](https://firebase.google.com/pricing?hl=EN)의 값이고, 여유는 목표 용량을 달성했을 때의 계산이다. 각 항목은 따로 계산했으며 다른 읽기와 재방문은 넣지 않았다.

## 개발 단계

| 단계 | 하는 일 | 완료 기준 |
| --- | --- | --- |
| 1. 디자인 | 9개 화면을 모바일 페이지로 제작, 표지 이미지 3장 | 화면 사이를 이동할 수 있고 예시 데이터가 보임 |
| 2. 규칙과 저장 | 게임 규칙, services, 보안 규칙 | 규칙 테스트가 에뮬레이터에서 모두 통과 |
| 3. 게임판 | Phaser 퍼즐판, 효과, 소리 | 스테이지 10개를 끝까지 할 수 있음 |
| 4. 메뉴와 계정 | 로그인, 상점, 랭킹, 계정 연결 | 다른 기기에서 같은 기록이 보임 |
| 5. 웹 출시 | Firebase Hosting 배포 | 실제 휴대폰의 크롬과 사파리에서 전체 흐름 통과 |
| 6. 앱인토스 | 식별, 저장, 리더보드, 광고, 공유 교체 | 토스 앱 QR 테스트와 검수 통과 |

## 결정할 사항

- [ ] ‘블록팡’과 ‘Block Pang’ 이름의 상표와 기존 앱을 확인한다.
- [ ] 웹 게임도 출시 전에 이용등급이 필요한지 게임물관리위원회나 관할 기관에 확인한다.
- [ ] 개인정보 처리방침에 적을 내용을 정한다. Google 로그인에서 받는 이메일을 저장하지 않는 것을 기본으로 한다.
- [ ] 소감 신고를 누가 얼마나 자주 확인할지 정한다.
- [ ] 상점 가격과 코인 지급량을 테스트한 뒤 조정한다.

## 출처

- [앱인토스 서비스 오픈 정책](https://developers-apps-in-toss.toss.im/intro/guide)
- [앱인토스 토스 로그인 안내](https://developers-apps-in-toss.toss.im/guide/authentication/intro)
- [Google의 앱 안 웹 화면 로그인 차단](https://developers.googleblog.com/2021/06/upcoming-security-changes-to-googles-oauth-2.0-authorization-endpoint.html)
- [Firebase 계정 연결](https://firebase.google.com/docs/auth/web/account-linking)
- [Firebase 보안 규칙의 로그인 정보](https://firebase.google.com/docs/rules/rules-and-auth)
- [Firebase 요금표](https://firebase.google.com/pricing?hl=EN)
- [Phaser 4.3.0](https://www.npmjs.com/package/phaser)

# UI·UX 화면 디자인

## 디자인 방향

첨부된 로고 두 장을 기준으로, 파랑에서 보라로 이어지는 하늘 위에 광택 있는 젤리 블록이 터지는 밝은 분위기로 만든다. 첫 번째 로고는 블록 모양의 기준, 두 번째 로고는 배경과 터지는 효과의 기준이다.

### 블록 6종

색을 구분하기 어려운 사용자도 알아볼 수 있도록 색마다 무늬를 다르게 한다. 색상값은 로고를 보고 정한 제안값이다.

| 번호 | 블록 | 색상값 | 가운데 무늬 | 표정 |
| --- | --- | --- | --- | --- |
| 0 | 빨강 | #F0525A | 하트 | 웃는 얼굴 |
| 1 | 하늘 | #35BEE0 | 물방울 | 웃는 얼굴 |
| 2 | 초록 | #5CC93B | 삼각형 | 없음 |
| 3 | 주황 | #F58A2C | 네모 | 없음 |
| 4 | 노랑 | #FFCB3D | 별 | 없음 |
| 5 | 보라 | #A65BE0 | 마름모 | 없음 |

로고에는 빨강·하늘·주황이 모두 네모 무늬로 나온다. 게임에서는 구분을 위해 빨강을 하트, 하늘을 물방울로 바꾼다.

### 화면 색과 글자

| 쓰임 | 값 |
| --- | --- |
| 배경 그러데이션 | 위 #4CC3F0, 가운데 #6F7FE8, 아래 #A84FD0 |
| 게임판 바탕 | #2B2F77, 불투명도 70% |
| 주 버튼 | 바탕 #FFC928, 글자 #5A2A00 |
| 보조 버튼 | 바탕 #FFFFFF, 글자 #3B2C85 |
| 본문 글자 | 밝은 판 위 #2A2550, 배경 위 #FFFFFF |
| 제목 글꼴 | Jua 또는 이와 비슷한 둥근 글꼴 |
| 본문 글꼴 | Pretendard, 최소 14px |
| 모서리 | 카드 20px, 버튼 16px, 블록 12px |

## 화면 흐름

화면은 9개다. 처음 온 사용자는 로그인하지 않고 게스트로 바로 시작할 수 있다.

*Diagram: 게스트는 로그인 없이 바로 홈으로 간다 (화면 9개의 이동 경로)*

+ S1 시작 · 게스트, Google
+ S2 홈 (highlighted) · 스테이지 지도, 코인
+ S3 목표 안내 · 목표와 이동 횟수
+ S4 게임 (highlighted) · 7열 8행 퍼즐판
+ S7 랭킹 · 순위, 소감
+ S9 상점 · 아이템 3종
+ S8 설정 · 계정 연결, 소리
+ S5 성공 · 별, 점수, 코인
+ S6 실패 · 다시 하기
+ S1 시작 → S2 홈
+ S2 홈 → S3 목표 안내
+ S3 목표 안내 → S4 게임
+ S4 게임 → S6 실패: 실패
+ S6 실패 → S4 게임: 이동 +3 사용
+ S4 게임 → S5 성공: 목표 달성
+ S5 성공 → S3 목표 안내: 다음
+ S2 홈 → S8 설정
+ S2 홈 → S9 상점
+ S2 홈 → S7 랭킹

성공과 실패 화면에는 홈으로 가는 버튼을 둔다. 실패 화면에는 처음부터 다시 하기 버튼도 둔다. 첫 판에서는 손가락 그림으로 이동 방법을 한 번 보여 준다.

## 화면별 요구사항

| 화면 | 들어가는 것 | 동작 |
| --- | --- | --- |
| S1 시작 | 전체 화면 표지, 로고, 게스트로 시작, Google로 계속하기 | 로그인한 적이 있으면 버튼 없이 S2로 이동 |
| S2 홈 | 로고, 코인, 총점, 별 개수, 스테이지 1\~10 지도, 상점·랭킹·설정 버튼 | 열린 스테이지를 누르면 S3. 하던 판이 있으면 이어하기 카드 표시 |
| S3 목표 안내 | 스테이지 번호, 목표, 이동 횟수, 내 최고 점수, 시작 버튼 | 아래에서 올라옴. 바깥을 누르면 닫힘 |
| S4 게임 | 목표 남은 수, 남은 이동, 점수, 퍼즐판, 아이템, 일시정지 | 이동 5회 이하면 숫자를 강조 |
| S5 성공 | 별 1\~3개, 점수, 받은 코인, 한 줄 소감, 다음·공유·홈 버튼 | 소감은 선택 입력, 20자 이내 |
| S6 실패 | 남은 목표, 이동 3회 아이템 사용, 다시 하기, 홈 | 이동 아이템은 한 판에 1번 |
| S7 랭킹 | 상위 50명, 닉네임·총점·소감, 내 순위 고정 줄 | 게스트는 보기만 가능. 줄마다 신고 메뉴 |
| S8 설정 | 배경음, 효과음, 진동, 닉네임, 계정 연결, 로그아웃, 기록 삭제, 문의 | 게스트가 로그아웃하면 기록을 잃는다고 먼저 경고 |
| S9 상점 | 코인, 아이템 3종, 가격, 가진 개수, 구매 버튼 | 코인이 모자라면 버튼을 끄고 모자란 양을 표시 |

공유는 휴대폰의 공유 창을 열고, 지원하지 않는 브라우저에서는 주소를 복사한다.

닉네임은 처음에 ‘블록’과 숫자 4자리로 자동으로 정하고, 설정에서 2\~10자로 바꿀 수 있다.

## 계정 연결 화면

게스트에게 기록이 이 브라우저에만 연결돼 있다는 점을 알리고, 원할 때 Google 계정에 연결하게 한다.

| 상황 | 화면 |
| --- | --- |
| 게스트가 첫 별 3개를 받음 | 결과 화면 아래에 연결 권유 카드. 닫으면 다시 띄우지 않음 |
| 연결 성공 | 연결했어요. 다른 기기에서도 이어서 할 수 있어요 |
| 이미 다른 기록이 있는 Google 계정 | 두 기록의 총점, 별, 깬 스테이지를 나란히 보여 주고 합치기와 취소 제공 |
| 합치기 완료 | 두 기록에서 더 좋은 점수와 별을 남겼어요 |
| 카카오톡 같은 앱 안의 브라우저 | Google 버튼 대신 크롬이나 사파리로 열기 안내. 게스트 시작은 그대로 가능 |

## 상점

실제 결제 없이 게임에서 모은 코인으로만 아이템을 산다. 가격은 출시 뒤 조정할 제안값이다.

| 아이템 | 가격 | 효과 | 사용 |
| --- | --- | --- | --- |
| 망치 | 100 | 고른 블록 1개 제거. 이동 횟수를 쓰지 않음 | 게임 중 |
| 섞기 | 80 | 판 전체를 섞음. 이동 횟수를 쓰지 않음 | 게임 중 |
| 이동 +3 | 150 | 목표를 못 채웠을 때 이동 3회 추가 | 실패 화면, 한 판에 1번 |

코인은 처음에 200개를 주고, 새로 얻은 별마다 50개, 스테이지를 깰 때마다 10개를 더 준다.

## 게임 화면

퍼즐판은 7열 8행으로 잡아 375px 화면에서도 한 칸이 48px이 되게 한다. 손가락으로 누르기 쉬운 크기 44px을 넘기기 위한 선택이다.

### 배치 (375 × 812px 기준)

| 위에서부터 | 높이 | 내용 |
| --- | --- | --- |
| 안전 영역 | 기기 값 | 노치와 브라우저 막대 자리. 게임 요소를 두지 않음 |
| 상태 막대 | 56px | 스테이지 번호, 점수, 일시정지 |
| 목표 카드 | 88px | 왼쪽에 목표 블록과 남은 수, 오른쪽에 남은 이동 |
| 퍼즐판 | 384px | 가로 336px, 좌우 여백 약 20px |
| 아이템 막대 | 64px | 망치, 섞기 버튼과 남은 개수 |
| 아래 여백 | 나머지 | 연쇄 문구 표시. 하단 안전 영역 확보 |

화면이 짧은 기기에서는 목표 카드를 64px로 줄이고, 그래도 부족하면 퍼즐판 전체를 비율대로 줄인다.

### 조작과 반응

| 상황 | 화면 | 소리·진동 | 길이 |
| --- | --- | --- | --- |
| 블록 밀기 또는 두 칸 차례로 누르기 | 두 블록 자리 교환 | 짧은 톡 소리 | 0.15초 |
| 맞지 않는 이동 | 원래 자리로 돌아감. 이동 횟수는 줄지 않음 | 낮은 소리 | 0.25초 |
| 3개 이상 맞춤 | 커졌다가 조각으로 터짐 | 팡 소리, 약한 진동 | 0.25초 |
| 연쇄 | 배수 문구 ‘2연쇄’ 표시, 소리 높이 상승 | 연쇄마다 한 음씩 높게 | 0.4초 |
| 특수 블록 발동 | 줄 빛, 폭발 원, 무지개 빛줄기 | 강한 진동 | 0.35초 |
| 5초 동안 조작 없음 | 가능한 이동 한 쌍이 살짝 흔들림 | 없음 | 1초 반복 |
| 가능한 이동 없음 | 판 전체를 섞음. 이동 횟수는 줄지 않음 | 섞이는 소리 | 0.6초 |
| 성공 | 색종이, 별이 하나씩 등장 | 성공 음악 | 1.5초 |

## 상태별 문구와 접근성

| 상태 | 문구 |
| --- | --- |
| 잠긴 스테이지 | 앞 스테이지를 먼저 깨 주세요 |
| 하던 판이 있음 | 하던 판이 있어요. 이어서 할까요? |
| 서버 저장이 늦어짐 | 이 기기에 저장했어요. 연결되면 서버에도 저장할게요 |
| 기록 읽기 실패 | 기록을 불러오지 못했어요. 다시 시도해 주세요 |
| 권한 오류 | 로그인이 풀렸어요. 다시 로그인해 주세요 |
| 하루 사용량 초과 | 지금 이용자가 많아요. 기록은 이 기기에 저장했어요 |
| 로그인 창이 막힘 | 브라우저가 로그인 창을 막았어요. 팝업을 허용해 주세요 |
| 로그인 창을 닫음 | 안내하지 않음 |
| 구매 실패 | 구매하지 못했어요. 코인은 그대로예요 |
| 랭킹이 비어 있음 | 아직 기록이 없어요. 첫 번째로 이름을 올려 보세요 |

- 색과 무늬를 함께 써서 블록을 구분한다.
- 글자와 배경의 명암비는 4.5:1 이상, 버튼은 가로세로 44px 이상으로 만든다.
- 기기의 ‘동작 줄이기’가 켜져 있으면 흔들림과 조각 효과를 끈다.
- 게임판 밖의 모든 버튼에는 화면 낭독기가 읽을 이름을 붙인다.
- PC에서는 가운데 최대 폭 480px로 보여 주고, 양옆은 배경 그러데이션으로 채운다.

## 표지 이미지 (제미나이용 프롬프트)

필요한 이미지는 앱 아이콘, 공유 이미지, 시작 화면 표지 3장이다. 제미나이에 로고 두 장을 함께 올리고 아래 프롬프트를 붙여 넣는다.

| 이미지 | 크기 | 쓰임 |
| --- | --- | --- |
| 앱 아이콘 | 1024 × 1024px, PNG | 브라우저 아이콘, 홈 화면 추가. 나중에 600px로 줄여 앱인토스에도 사용 |
| 공유 이미지 | 1200 × 630px, PNG | 링크를 보냈을 때 보이는 그림 |
| 시작 화면 표지 | 1080 × 1920px, WebP | S1 배경. 300KB 이하로 압축 |

### 앱 로고

```
첨부한 두 이미지는 우리 게임 '블록팡'의 로고야. 같은 글자 모양과 블록 스타일을 유지해서 정사각형 앱 아이콘을 만들어 줘.
- 비율 1:1, 모서리까지 배경을 꽉 채움. 둥근 모서리, 테두리, 투명 배경 없음
- 배경: 위는 하늘색, 아래는 보라색 그러데이션, 가운데에서 퍼지는 노란 빛
- 가운데: 노란 입체 글자 '블록팡' 한 줄. 갈색 외곽선과 흰색 바깥선
- 글자 위: 웃는 빨간 블록 1개와 하늘색 블록 1개
- 글자 아래: 별 무늬 노란 블록, 마름모 무늬 보라 블록
- 작은 크기에서도 읽히게 장식은 5개 이하
- 다른 글자, 워터마크, 사람 얼굴 없음
```

### 공유 이미지

```
첨부한 로고와 같은 스타일로 링크 공유용 가로 이미지를 만들어 줘.
- 비율 1200:630, 최소 가로 1200px
- 왼쪽 절반: 'Block Pang 블록팡' 로고
- 오른쪽 절반: 빨강, 하늘, 초록, 주황, 노랑, 보라 젤리 블록이 놓인 퍼즐판 일부. 가운데 노란 별 블록 3개가 빛나며 터지는 순간
- 배경: 하늘색에서 보라색으로 이어지는 하늘, 옅은 구름, 방사형 빛
- 중요한 요소는 가장자리에서 8% 이상 안쪽에 배치
- 로고 외의 글자, 버튼, 워터마크, 사람 얼굴 없음
```

### 시작 화면 표지

```
첨부한 두 번째 이미지를 바탕으로 세로형 게임 시작 화면을 만들어 줘.
- 비율 9:16
- 로고는 화면 위에서 40% 높이에 배치하고 글자 모양은 그대로 유지
- 로고 주변으로 보석 블록과 별이 바깥으로 튀어 나가는 장면
- 화면 아래 25%는 진행 막대를 올릴 수 있게 구름과 그러데이션만 남김
- 로고 외의 글자, 워터마크, 사람 얼굴 없음
```

한글 획이 틀어지면 글자를 빼고 배경만 다시 만든 뒤, 원본 로고 PNG를 위에 올린다.

# 코딩

## 역할 분리

Phaser는 게임판만, React는 메뉴만, services는 데이터만 맡는다. 세 부분은 이벤트와 함수로만 연결한다.

*Diagram: 데이터 요청은 모두 services를 거친다 (React, Phaser, services의 연결)*

+ 브라우저
  + React + CSS · 로그인, 메뉴, 설정, 상점, 랭킹
  + Phaser 4 Scene · 루프, 입력, 효과, 소리
  + services (highlighted) · 로그인, 세이브, 랭킹, 상점
  + 게임 규칙 · 맞춤, 낙하, 점수, 아이템
+ localStorage · 하던 판, 설정, 미전송 기록
+ Firestore · 세이브, 랭킹, 신고
+ Firebase Auth · 게스트, Google
+ React + CSS ↔ Phaser 4 Scene: 점수, 남은 이동, 판 종료 · 이벤트로만 전달
+ React + CSS ↔ services
+ Phaser 4 Scene ↔ 게임 규칙
+ services ↔ localStorage
+ services ↔ Firestore
+ services ↔ Firebase Auth

| 기술 | 맡는 일 | 하지 않는 일 |
| --- | --- | --- |
| Phaser 4 | 게임 루프, 물리, 충돌, 애니메이션, 입력, 사운드 | Firebase 호출, 메뉴 화면 |
| React 18 + CSS | 로그인, 메뉴, 설정, 상점, 랭킹 | 좌표나 속도 같은 매 프레임 값 보관 |
| Firebase | 인증, 세이브, 랭킹, 배포 | 사진 저장. Firebase Storage는 켜지 않음 |
| Vite + TypeScript | 개발 서버, 빌드, 타입 검사 | - |
| react-router 7 | 메뉴 화면 이동과 공유 주소 | 게임판 안의 장면 전환 |

Phaser는 4.3.0을 기준으로 버전을 고정한다. 3매치는 칸 단위로 판정하므로 맞춤과 낙하 결과는 게임 규칙 모듈이 계산한다. 물리 엔진은 블록이 터질 때 튀는 조각에만 쓴다.

### 지켜야 할 규칙

- 매 프레임 바뀌는 값은 React state에 넣지 않는다. Scene 안의 변수로만 둔다.
- 점수, 남은 이동, 목표처럼 가끔 바뀌는 값만 이벤트로 React에 전달한다.
- Scene은 `firebase/*`나 services를 import하지 않는다. 판이 끝났다는 이벤트를 보내면 React 쪽에서 services를 부른다.
- 화면 컴포넌트도 Firebase를 직접 부르지 않고 services의 함수만 쓴다.

### 이벤트 목록

| 이벤트 | 방향 | 내용 |
| --- | --- | --- |
| `game:start` | React → Phaser | 스테이지, 이어할 판 |
| `game:use-item` | React → Phaser | 아이템 종류 |
| `game:pause`, `game:resume` | React → Phaser | 없음 |
| `hud:changed` | Phaser → React | 점수, 남은 이동, 남은 목표 |
| `turn:ended` | Phaser → React | 이어하기용 판 상태 |
| `game:cleared`, `game:failed` | Phaser → React | 점수, 별, 쓴 아이템 |

### 게임이 두 번 만들어지는 문제 막기

React StrictMode는 개발 중에 effect를 두 번 실행한다. 정리 함수에서 이벤트를 해제하고 `game.destroy(true)`를 부른다.

```tsx
useEffect(() => {
  const game = new Phaser.Game({ ...gameConfig, parent: hostRef.current! });
  const off = [
    bus.on('hud:changed', setHud),
    bus.on('game:cleared', onCleared),
    bus.on('game:failed', onFailed),
  ];
  return () => {
    off.forEach((stop) => stop());
    game.destroy(true);
  };
}, []);
```

- `bus.on`은 등록을 해제하는 함수를 돌려주도록 만든다. Scene도 `shutdown` 때 자기가 등록한 이벤트를 해제한다.
- `destroy`는 다음 프레임에 실제로 정리된다. 두 번째 인자 `noReturn`을 `true`로 주면 같은 페이지에서 게임을 다시 만들 수 없으므로 쓰지 않는다.
- `onCleared`처럼 바뀌는 함수는 ref에 담아, 화면이 다시 그려져도 게임을 새로 만들지 않게 한다.

## 게임 규칙

움직일 때마다 ‘교환, 맞춤 검사, 제거, 낙하, 채우기’를 더 맞는 것이 없을 때까지 반복한다.

### 한 번의 이동 처리 순서

1. 이웃한 두 블록을 교환한다. 대각선 교환은 허용하지 않는다.
2. 가로나 세로로 같은 색 3개 이상이 없으면 되돌리고 이동 횟수를 줄이지 않는다.
3. 있으면 이동 횟수를 1 줄이고 맞춘 블록을 제거한다.
4. 제거된 칸 위의 블록을 떨어뜨리고 빈칸을 새 블록으로 채운다.
5. 새로 맞는 것이 있으면 연쇄 단계를 1 올리고 3번으로 돌아간다. 이때 이동 횟수는 더 줄지 않는다.
6. 목표 달성, 이동 소진, 가능한 이동 유무를 차례로 확인한다.

### 특수 블록

| 블록 | 만드는 법 | 효과 | 만들 때 점수 |
| --- | --- | --- | --- |
| 가로줄 | 가로로 4개 | 그 줄 7칸 제거 | 50 |
| 세로줄 | 세로로 4개 | 그 줄 8칸 제거 | 50 |
| 폭탄 | ㄱ자 또는 T자 | 주변 3 × 3칸 제거 | 80 |
| 무지개 | 한 줄로 5개 이상 | 바꾼 블록과 같은 색 모두 제거 | 150 |

- 특수 블록은 움직인 자리에 생긴다. 연쇄로 생기면 맞춘 줄의 가운데에 생긴다.
- 특수 블록끼리 바꾸면 색과 상관없이 둘 다 발동한다. 무지개끼리 바꾸면 판 전체를 제거한다.
- 다른 효과에 휘말려 제거된 특수 블록도 발동한다.

### 얼음, 점수, 별

- **얼음:** 칸에 깔려 있고, 그 칸의 블록이 제거될 때 깨진다. 블록은 얼음 위에서 평소처럼 움직인다.
- **점수:** 제거한 블록 1개당 10점에 연쇄 단계를 곱한다. 배수는 5를 넘지 않는다.
- **남은 이동 보너스:** 성공했을 때 남은 이동 1회당 100점을 더한다. 아이템으로 받은 이동은 제외한다.
- **별:** 목표를 달성하면 1개, 스테이지별 기준 점수를 넘으면 2개와 3개를 준다.
- **총점:** 스테이지별 최고 점수의 합계이며, 랭킹에 이 값을 쓴다.
- **첫 판:** 시작하자마자 맞는 줄이 없고 가능한 이동이 하나 이상 있는 판만 사용한다.
- **무작위 값:** 판마다 시드 값을 정해 같은 시드와 같은 이동이면 항상 같은 결과가 나오게 한다. 테스트와 오류 재현에 이 성질을 쓴다.

### 아이템

- **망치:** 고른 칸 1개를 제거하고 낙하와 연쇄를 처리한다. 특수 블록을 고르면 그 효과가 발동한다.
- **섞기:** 얼음은 그대로 두고 블록만 섞는다. 섞은 뒤에는 가능한 이동이 하나 이상 있어야 한다.
- **이동 +3:** 실패했을 때 한 번만 쓸 수 있다. 늘어난 이동은 남은 이동 보너스에서 뺀다.

## 데이터 저장

이동할 때마다 브라우저에 저장하고, Firestore에는 체크포인트에서만 저장한다. 그래서 새로고침해도 하던 판이 남고 무료 사용량도 아낀다.

### 저장소별 역할

| 데이터 | 브라우저 localStorage | Firestore |
| --- | --- | --- |
| 하던 판 | 이동이 끝날 때마다 저장 | 저장하지 않음 |
| 세이브(점수, 별, 아이템, 닉네임) | 마지막 값과 미전송 표시 | 체크포인트마다 저장. 기준이 되는 값 |
| 소리·진동 설정 | 바꿀 때마다 저장 | 저장하지 않음 |
| 랭킹 | 5분 동안 보관 | 총점이나 소감이 바뀔 때만 저장 |

### 체크포인트

- 스테이지 성공 또는 실패
- 상점 구매
- 닉네임이나 소감 변경
- 계정 연결과 기록 합치기

하던 판은 기기를 바꾸면 이어지지 않는다. 깬 스테이지와 아이템은 다른 기기에서도 이어진다.

### 세이브 형식

```ts
type ItemCount = { hammer: number; shuffle: number; moves: number };

// saves/{uid}
type Save = {
  version: 1;
  nickname: string;
  stages: Record<string, { best: number; stars: 0 | 1 | 2 | 3 }>; // 키 '1'~'10'
  replayClears: number;   // 스테이지를 깬 전체 횟수
  bought: ItemCount;      // 지금까지 산 개수
  used: ItemCount;        // 지금까지 쓴 개수
  updatedAt: Timestamp;
};

// rankings/{uid}
type RankingRow = {
  nickname: string; totalScore: number; clearedStages: number;
  comment: string; hidden: boolean; isSample: boolean; updatedAt: Timestamp;
};
```

코인 잔액은 따로 저장하지 않고 아래 식으로 계산한다. 잔액을 직접 고칠 수 없고, 두 기록을 합칠 때도 계산이 맞는다.

`코인 = 200 + 50 × 별 합계 + 10 × replayClears - (100 × 망치 + 80 × 섞기 + 150 × 이동) 산 개수`

### 브라우저와 서버 맞추기

- 세이브의 숫자는 모두 늘어나기만 한다. 두 값이 다르면 항목마다 큰 값을 남긴다.
- 합친 결과의 코인이 0보다 작아지면 `bought`와 `used`를 더 많이 산 쪽의 값으로 통일한다.
- 구매는 Firestore 트랜잭션으로 처리한다. 인터넷이 없으면 구매할 수 없고 코인도 줄지 않는다.
- 판이 끝나면 localStorage에 먼저 저장하고 미전송으로 표시한다. Firestore 저장이 끝나면 표시를 지운다.
- 인터넷이 끊기면 Firestore 저장은 오류 없이 계속 기다린다([Firebase SDK 이슈](https://github.com/firebase/firebase-js-sdk/issues/8696)). 8초가 지나면 안내를 보여 주고, 앱을 다시 열 때 미전송 기록을 보낸다.
- localStorage 키는 `blockpang:v2:{uid}:session`처럼 사용자별로 나눈다. 로그인 토큰은 직접 저장하지 않는다.
- 시크릿 모드처럼 localStorage를 쓸 수 없으면 게임은 계속하고, 새로고침하면 하던 판이 사라진다고 알린다.

## 로그인과 기록 합치기

처음에는 게스트로 시작하고, 원할 때 `linkWithPopup`으로 Google 계정에 연결한다. 연결에 성공하면 uid가 그대로여서 데이터를 옮길 필요가 없다.

| 상황 | 처리 |
| --- | --- |
| 게스트로 시작 | `signInAnonymously` |
| Google로 시작 | `signInWithPopup` |
| 게스트가 Google 연결 | `linkWithPopup` 뒤 `getIdToken(true)`로 토큰 갱신 |
| `auth/credential-already-in-use` | 기본 앱은 게스트로 둔 채 보조 앱으로 기존 기록을 읽어 비교한 뒤 합침 |
| `auth/popup-blocked` | 팝업 허용 안내와 다시 시도 |
| `auth/popup-closed-by-user`, `auth/cancelled-popup-request` | 조용히 원래 화면으로 |

### 이미 연결된 계정일 때

기존 계정의 세이브는 그 계정으로 로그인해야 읽을 수 있다. 비교한 뒤 취소할 수 있도록, 합치기가 끝날 때까지 기본 앱은 게스트로 둔다.

1. 연결을 시도하기 전에 게스트 세이브를 `pendingMerge`로 localStorage에 남긴다.
2. 오류가 나면 이름이 `merge`인 보조 Firebase 앱을 메모리 저장 방식의 Auth로 만든다.
3. `GoogleAuthProvider.credentialFromError`로 인증 정보를 꺼내 보조 앱에 로그인한다. 값이 `null`이면 "기존 기록 확인하기" 버튼을 보여 주고, 누르면 보조 앱에서 `signInWithPopup`을 연다.
4. 보조 앱으로 기존 세이브를 읽어 두 기록을 비교하는 화면을 보여 준다.
5. 취소하면 보조 앱을 로그아웃하고 지운 뒤 `pendingMerge`도 지운다. 게스트 기록은 그대로다.
6. 합치기를 누르면 기존 계정의 uid를 `pendingMerge`에 적고, 보조 앱의 트랜잭션에서 스테이지마다 높은 점수와 많은 별을 남겨 기존 계정에 저장한다.
7. 저장에 성공한 뒤에만 게스트의 `saves` 문서와 게스트 계정을 지운다.
8. `updateCurrentUser`로 기본 앱의 사용자를 기존 계정으로 바꾸고, 로컬 값을 새 uid로 옮긴 뒤 `pendingMerge`와 보조 앱을 지운다.

게스트가 하던 판은 새 uid로 옮긴다. 기존 계정에도 하던 판이 이 기기에 있으면 게스트의 판을 남긴다.

### 합치다가 끊겼을 때

앱을 열 때 `pendingMerge`가 있으면 "기록 합치기를 마저 해 주세요"라고 알린다. 로그인 창은 자동으로 열지 않는다. 큰 값만 남기므로 여러 번 실행해도 결과가 같다.

합치기를 누른 뒤에 끊겼으면 그때 고른 Google 계정에만 합친다. 다른 Google 계정으로 로그인하면 합치지 않고 `pendingMerge`를 남겨 두며, 원래 계정으로 로그인하라고 알린다. 게스트로 로그인돼 있으면 취소한 뒤 다른 계정에 연결할 수 있다.

| 다시 열었을 때 | 처리 |
| --- | --- |
| 게스트로 로그인돼 있음 | 홈에 카드를 보여 주고, 누르면 2번부터 다시 한다 |
| 로그인이 풀려 있음 | 시작 화면에 안내를 보여 주고, 합치려던 Google 계정으로 로그인하면 `pendingMerge`를 합친다 |
| 다른 Google 계정으로 로그인함 | 합치지 않고, 홈에서 합치려던 계정으로 다시 로그인하라고 알린다 |
| 로그인이 풀린 뒤 새 게스트로 시작 | 새 게스트가 기록과 `pendingMerge`를 이어받는다 |
| 이미 기존 계정으로 바뀜 | 로컬 값을 옮기고 저절로 마친다 |

로그아웃하거나 브라우저 기록을 지운 게스트의 문서는 앱이 지울 수 없다. 남은 문서는 관리자 도구로 한 달에 한 번 정리한다.

## 보안 규칙

웹 설정값은 공개돼도 괜찮고, 실제 보호는 보안 규칙이 맡는다. 서비스 계정 키는 프런트엔드와 저장소에 넣지 않는다.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    function signedIn() { return request.auth != null; }
    function isOwner(uid) { return signedIn() && request.auth.uid == uid; }
    function linked() {
      return 'google.com' in request.auth.token.firebase.identities;
    }

    // 규칙은 요청 하나에 식을 1,000개까지만 계산한다. 그래서 같은 검사를 두 번 하지 않는다.
    function stage(m, id) {
      return m.get(id, { 'best': 0, 'stars': 0 });
    }
    function validBest(s) {
      return s.size() == 2 && s.best is int && s.best >= 0 && s.best <= 15000;
    }
    // 별이 정수인지는 validSave에서 코인으로 확인한다.
    function validStages(m) {
      let a = stage(m, '1');
      let b = stage(m, '2');
      let c = stage(m, '3');
      let d = stage(m, '4');
      let e = stage(m, '5');
      let f = stage(m, '6');
      let g = stage(m, '7');
      let h = stage(m, '8');
      let i = stage(m, '9');
      let j = stage(m, '10');
      return m.keys().hasOnly(['1','2','3','4','5','6','7','8','9','10'])
        && [a.stars, b.stars, c.stars, d.stars, e.stars,
            f.stars, g.stars, h.stars, i.stars, j.stars].hasOnly([0, 1, 2, 3])
        && validBest(a) && validBest(b) && validBest(c) && validBest(d)
        && validBest(e) && validBest(f) && validBest(g) && validBest(h)
        && validBest(i) && validBest(j);
    }
    function stars(m) {
      return m.get(['1', 'stars'], 0) + m.get(['2', 'stars'], 0)
        + m.get(['3', 'stars'], 0) + m.get(['4', 'stars'], 0)
        + m.get(['5', 'stars'], 0) + m.get(['6', 'stars'], 0)
        + m.get(['7', 'stars'], 0) + m.get(['8', 'stars'], 0)
        + m.get(['9', 'stars'], 0) + m.get(['10', 'stars'], 0);
    }
    function score(m) {
      return m.get(['1', 'best'], 0) + m.get(['2', 'best'], 0)
        + m.get(['3', 'best'], 0) + m.get(['4', 'best'], 0)
        + m.get(['5', 'best'], 0) + m.get(['6', 'best'], 0)
        + m.get(['7', 'best'], 0) + m.get(['8', 'best'], 0)
        + m.get(['9', 'best'], 0) + m.get(['10', 'best'], 0);
    }
    // used가 0 이상이고 bought를 넘지 않으므로 bought도 0 이상이다.
    function validItems(bought, used) {
      return bought.size() == 3 && used.size() == 3
        && bought.hammer is int && bought.shuffle is int && bought.moves is int
        && used.hammer is int && used.shuffle is int && used.moves is int
        && used.hammer >= 0 && used.hammer <= bought.hammer
        && used.shuffle >= 0 && used.shuffle <= bought.shuffle
        && used.moves >= 0 && used.moves <= bought.moves;
    }
    function coins(d) {
      return 200 + 50 * stars(d.stages) + 10 * d.replayClears
        - 100 * d.bought.hammer - 80 * d.bought.shuffle - 150 * d.bought.moves;
    }
    // 공백, 보이지 않는 글자, 한글 채움 문자(U+3164)만으로 된 이름은 막는다.
    function validName(n) {
      return n is string && n.size() >= 2 && n.size() <= 10
        && n.matches('(?s).*[^\\s\\p{Z}\\p{C}\\x{3164}].*');
    }
    function validSave(d) {
      // 별이 하나라도 소수면 코인도 소수가 된다.
      let balance = coins(d);
      return d.keys().hasOnly(['version', 'nickname', 'stages', 'replayClears',
          'bought', 'used', 'updatedAt'])
        && d.version == 1 && validName(d.nickname) && validStages(d.stages)
        && d.replayClears is int && d.replayClears >= 0 && d.replayClears <= 10000
        && validItems(d.bought, d.used)
        && balance is int && balance >= 0
        && d.updatedAt == request.time;
    }

    match /saves/{uid} {
      allow read, delete: if isOwner(uid);
      allow create, update: if isOwner(uid) && validSave(request.resource.data);
    }

    function validRanking(uid, d) {
      return d.keys().hasOnly(['nickname', 'totalScore', 'clearedStages',
          'comment', 'hidden', 'isSample', 'updatedAt'])
        && validName(d.nickname)
        && d.comment is string && d.comment.size() <= 20
        && d.clearedStages is int && d.clearedStages >= 0 && d.clearedStages <= 10
        && d.totalScore
          == score(getAfter(/databases/$(db)/documents/saves/$(uid)).data.stages)
        && d.isSample == false
        && d.updatedAt == request.time;
    }
    match /rankings/{uid} {
      allow read: if isOwner(uid) || (signedIn() && resource.data.hidden == false);
      allow create: if isOwner(uid) && linked()
        && validRanking(uid, request.resource.data)
        && request.resource.data.hidden == false;
      allow update: if isOwner(uid) && linked()
        && validRanking(uid, request.resource.data)
        && request.resource.data.hidden == resource.data.hidden;
      // 숨긴 글을 지우고 다시 만들어 숨김을 푸는 것을 막는다.
      allow delete: if isOwner(uid) && (resource == null || resource.data.hidden == false);
    }

    // 내가 아니고, 랭킹에 보이는 실제 사람만 신고할 수 있다.
    function visible(target) {
      let row = get(/databases/$(db)/documents/rankings/$(target)).data;
      return row.hidden == false && row.isSample == false;
    }
    match /reports/{id} {
      allow create: if signedIn()
        && request.resource.data.keys().hasOnly(['from', 'target', 'reason', 'createdAt'])
        && request.resource.data.from == request.auth.uid
        && request.resource.data.target is string
        && request.resource.data.reason in ['abuse', 'privacy', 'spam', 'other']
        && id == request.auth.uid + '_' + request.resource.data.target
        && request.resource.data.createdAt == request.time
        && request.resource.data.target != request.auth.uid
        && visible(request.resource.data.target);
    }
  }
}
```

이 코드는 `firestore.rules`와 같아야 한다. 고칠 때는 두 파일을 함께 고치고, `npm run test:rules`를 통과시킨 뒤에만 배포한다.

### 규칙만으로 막을 수 없는 것

- 게임이 브라우저에서 실행되므로, 상한 안의 가짜 점수는 막지 못한다. 스테이지마다 15,000점을 상한으로 두고, 이상한 기록은 콘솔에서 숨긴다.
- 소감의 금지어 검사는 브라우저에서만 한다. 신고가 들어온 글은 콘솔에서 `hidden`을 켜서 숨긴다.
- 랭킹에 상품이나 보상을 걸게 되면 Cloud Functions로 점수를 다시 계산하는 방식을 먼저 추가한다.

### 설정값과 에뮬레이터

```
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_USE_FIREBASE_EMULATOR=true
```

- 위 내용을 `.env_example`로 저장하고, 실제 값은 `.env`에만 넣는다. `.env`는 저장소에 올리지 않는다.
- 개발 중에는 Auth와 Firestore 에뮬레이터에 연결한다. 실제 데이터와 무료 사용량을 건드리지 않는다.
- 에뮬레이터를 켠 값으로 배포용 빌드를 만들면 빌드를 실패시킨다.

### 실패 안내

- Firestore 요청은 모두 services의 한 함수로 감싸 오류 코드를 한국어 문장으로 바꾼다.
- 읽기에 실패하면 문구와 다시 시도 버튼을 보여 준다. 저장에 실패하면 이 기기에 남아 있다고 알린다.
- 입력한 닉네임과 소감은 저장에 실패해도 지우지 않는다.

## 예시 데이터

스테이지 10개는 앱에 포함된 파일로 두어 Firestore 읽기를 쓰지 않는다. 예시 랭킹 10개는 처음 실행할 때 에뮬레이터에 한 번만 넣는다.

### 스테이지 10개

| 번호 | 목표 | 이동 | 색 수 | 별 2개 | 별 3개 | 예상 성공률 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 1,000점 | 15 | 5 | 1,900 | 2,300 | 99% |
| 2 | 빨강 20 | 18 | 5 | 2,500 | 3,200 | 95% |
| 3 | 하늘 20, 노랑 20 | 18 | 5 | 2,700 | 3,500 | 86% |
| 4 | 빨강 18, 하늘 18, 주황 18 | 26 | 6 | 2,600 | 3,200 | 79% |
| 5 | 1,500점 | 20 | 6 | 2,100 | 2,600 | 77% |
| 6 | 초록 18, 보라 18 | 24 | 6 | 2,400 | 3,000 | 75% |
| 7 | 얼음 10 | 27 | 6 | 2,700 | 3,300 | 65% |
| 8 | 얼음 15 | 27 | 6 | 2,700 | 3,400 | 60% |
| 9 | 얼음 12, 노랑 20 | 28 | 6 | 2,800 | 3,500 | 55% |
| 10 | 얼음 20, 2,200점 | 30 | 6 | 3,100 | 3,800 | 44% |

예상 성공률은 위 규칙으로 스테이지마다 800판을 자동 실행한 결과다. 자동 사용자는 60% 확률로 좋은 수를 고르고 나머지는 아무 수나 둔다. 실제 사용자의 성공률은 다를 수 있으므로 출시 전 테스트에서 이동 횟수를 다시 조정한다.

색 수가 5이면 보라를 뺀다. 얼음은 위에서 5번째 줄을 먼저 채우고, 4번째와 6번째 줄을 가운데부터 채운다.

```json
{
  "id": 9,
  "kinds": 6,
  "moves": 28,
  "ice": 12,
  "goal": { "ice": 12, "collect": { "4": 20 } },
  "stars": [2800, 3500]
}
```

### 예시 랭킹 10개

| 순위 | 닉네임 | 총점 | 깬 스테이지 | 한 줄 소감 | 날짜 |
| --- | --- | --- | --- | --- | --- |
| 1 | 팡팡왕 | 31,480 | 10 | 무지개 두 개면 끝! | 2026-12-24 |
| 2 | 보라젤리 | 29,850 | 10 | 연쇄가 제일 재밌어요 | 2026-12-23 |
| 3 | 별사냥꾼 | 28,210 | 10 | 10판 드디어 깼다 | 2026-12-24 |
| 4 | 퇴근길블록 | 26,940 | 10 | 지하철에서 딱 좋음 | 2026-12-22 |
| 5 | 초록세모 | 25,310 | 9 | 얼음은 세로줄로 | 2026-12-23 |
| 6 | 커피한판 | 23,680 | 9 | 마지막 판 도전 중 | 2026-12-21 |
| 7 | 하늘블록 | 21,040 | 8 | 9판 노랑이 모자라요 | 2026-12-22 |
| 8 | 느긋한곰 | 17,220 | 7 | 천천히 해도 재밌네 | 2026-12-20 |
| 9 | 오렌지톡 | 12,460 | 5 | 폭탄 소리 좋아요 | 2026-12-21 |
| 10 | 첫판이야 | 7,350 | 3 | 오늘 시작했어요 | 2026-12-24 |

예시 랭킹은 가상의 기록이므로 `isSample: true`로 저장하고 화면에 ‘예시’라고 표시한다. 출시 버전에서는 Firestore의 실제 기록만 보여 주고 예시는 숨긴다.

## 성능과 테스트

| 항목 | 목표 |
| --- | --- |
| 첫 방문에 내려받는 용량 | 1.5MB 이하. Phaser 4.3.0이 압축 뒤 약 0.4MB |
| 홈 화면까지 | 2초 이내 |
| 퍼즐판 움직임 | 초당 60장, 저사양 기기에서 30장 이상 |
| 스테이지 한 판의 Firestore 쓰기 | 2회 이하 |
| 랭킹 한 번 보기 | 읽기 약 51회, 5분 동안 다시 읽지 않음 |

블록과 효과는 코드로 그려 이미지 용량을 줄인다. Phaser는 게임을 시작할 때 불러오고, 이름이 바뀌지 않는 파일은 오래 보관하도록 Hosting을 설정한다.

- [ ] 게임 규칙: 3·4·5개 맞춤, ㄱ자·T자, 연쇄, 특수 블록 조합, 섞기, 아이템
- [ ] StrictMode에서 게임 화면을 10번 드나들어도 캔버스와 소리가 하나만 있음
- [ ] 이동 직후, 애니메이션 중, 결과 화면에서 새로고침해도 기록 유지
- [ ] 인터넷을 끊고 깬 기록이 다시 연결한 뒤 저장됨
- [ ] 게스트 연결 성공, 이미 쓰는 계정 합치기, 합치는 도중 새로고침
- [ ] 보안 규칙: 남의 세이브 읽기, 코인보다 비싼 구매, 게스트의 랭킹 등록, 세이브와 다른 총점이 모두 거부됨
- [ ] `src/game`에서 `firebase`와 `services`를 import하면 검사 실패
- [ ] iOS 사파리, Android 크롬, 카카오톡 안의 브라우저에서 시작 가능

## 폴더 구조와 구현 순서

```
block-pang/
├─ src/
│  ├─ app/          라우팅, 환경 변수 확인
│  ├─ screens/      S1~S3, S5~S9 (React)
│  ├─ game/
│  │  ├─ rules/     맞춤, 낙하, 점수, 아이템 (순수 TypeScript)
│  │  ├─ scenes/    Phaser Scene
│  │  ├─ bus.ts     타입이 정해진 이벤트 통로
│  │  └─ GameCanvas.tsx
│  ├─ services/
│  │  ├─ auth.ts    게스트, Google, 연결, 합치기
│  │  ├─ save.ts    localStorage와 Firestore 세이브
│  │  ├─ ranking.ts
│  │  ├─ shop.ts
│  │  ├─ local.ts   localStorage
│  │  └─ errors.ts  오류 문구
│  ├─ components/
│  └─ data/         stages.json
├─ tools/           예시 랭킹 등록, 게스트 문서 정리
├─ tests/           게임 규칙, 보안 규칙
├─ firestore.rules, firestore.indexes.json, firebase.json
└─ .env_example
```

1. **뼈대:** Vite, React, 라우팅, 환경 변수, 에뮬레이터를 연결한다.
2. **규칙과 저장:** 게임 규칙 모듈, services, 보안 규칙을 테스트와 함께 만든다.
3. **게임판:** Phaser Scene, 이벤트 통로, 효과와 소리를 붙인다.
4. **메뉴:** 로그인, 홈, 상점, 랭킹, 설정, 결과 화면을 만든다.
5. **계정 연결:** 연결과 합치기, 실패 상황을 마무리한다.
6. **배포:** 규칙과 색인을 먼저, 웹을 나중에 Firebase Hosting에 배포한다. 모든 주소가 `index.html`로 열리게 설정한다.
