/** 서버를 붙이기 전까지 화면에 보이는 예시 기록이다. */
export interface RankingRow { rank: number; name: string; comment: string; score: number }

export const SAMPLE_RANKING: RankingRow[] = [
  { rank: 1, name: '말랑콩', comment: '', score: 512300 },
  { rank: 2, name: '젤리도둑', comment: '', score: 487900 },
  { rank: 3, name: '퐁퐁이', comment: '', score: 461250 },
  { rank: 4, name: '새벽세시', comment: '한 판만 하려다 새벽', score: 438700 },
  { rank: 5, name: '하트수집가', comment: '빨강 하트만 봐요', score: 402150 },
  { rank: 6, name: '톡톡박사', comment: '무지개 블록 최고', score: 377600 },
  { rank: 7, name: '구름빵집', comment: '빵 굽는 동안 한 판', score: 356900 },
  { rank: 8, name: '두칸만더', comment: '두 칸이 모자라요', score: 331200 },
  { rank: 9, name: '마지막한수', comment: '이동 1번 남기고 성공', score: 318450 },
  { rank: 10, name: '초록세모', comment: '삼각형이 제일 좋아', score: 301000 },
];

/** 예시 목록 밖의 점수는 모두 이 순위로 보인다. */
export const SAMPLE_MY_RANK = 27;

/** Google 계정으로 들어왔을 때 보이는 예시 기록. */
export const SAMPLE_ACCOUNT = {
  nickname: '블록4821',
  comment: '하트는 못 참지',
  unlocked: 7,
  wallet: { coins: 320, hammer: 2, shuffle: 1, plus3: 1 },
  stages: [[3, 9800], [3, 14200], [2, 15600], [3, 21400], [2, 24300], [3, 43100]].map(([stars, best]) => ({ stars, best })),
};
