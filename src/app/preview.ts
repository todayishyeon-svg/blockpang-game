/**
 * 서버를 붙이기 전에는 생기지 않는 상태를 개발 서버에서 확인하는 스위치.
 * 예: /?state=blocked, /home?state=saving, /shop?state=fail
 */
export const previewState = () => (import.meta.env.DEV ? new URLSearchParams(window.location.search).get('state') : null);
