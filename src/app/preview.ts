import { useSearchParams } from 'react-router';

/**
 * 서버를 연결하기 전에는 생기지 않는 상태를 개발 서버에서 확인하는 스위치.
 * 예: /ranking?state=loading, /shop?state=fail
 */
export function usePreview() {
  const [params] = useSearchParams();
  return import.meta.env.DEV ? params.get('state') : null;
}
