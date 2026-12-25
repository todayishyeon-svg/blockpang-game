/**
 * 공유 미리보기(og 태그)에 넣을 실제 주소. 전체 주소가 꼭 필요한 곳은 여기뿐이다.
 * 배포할 곳을 고른 뒤 예를 들어 'https://내주소.vercel.app'처럼 적고, 다시 빌드해서 배포한다.
 * 비워 두면 Firebase Hosting의 기본 주소를 쓴다. 게임 안의 공유 버튼은 이 값과 상관없이 지금 열린 주소를 보낸다.
 */
const SITE_URL = '';

export const siteUrl = (projectId: string) => (SITE_URL || `https://${projectId}.web.app`).replace(/\/+$/, '');
