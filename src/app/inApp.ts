/** Google 로그인이 막히는 앱 속 브라우저인지 가리고, 바깥 브라우저로 여는 일을 모아 둔다. */
const APPS = /KAKAOTALK|Instagram|FBAN|FBAV|FB_IAB|NAVER\(inapp|DaumApps|Line\/|BytedanceWebview|musical_ly/i;
const ANDROID_WEBVIEW = /Android.*; wv\)/;
/** iOS의 앱 속 화면에는 Safari라는 글자가 없다. */
const IOS_WEBVIEW = /(iPhone|iPad|iPod).*AppleWebKit(?!.*Safari\/)/;

export const isInApp = (agent = navigator.userAgent) => APPS.test(agent) || ANDROID_WEBVIEW.test(agent) || IOS_WEBVIEW.test(agent);

/** 바깥 브라우저를 여는 주소. 여는 방법이 없는 앱이면 null */
export function externalUrl(url: string, agent = navigator.userAgent): string | null {
  if (/KAKAOTALK/i.test(agent)) return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
  const { protocol, host, pathname, search } = new URL(url);
  if (/Android/.test(agent)) return `intent://${host}${pathname}${search}#Intent;scheme=${protocol.slice(0, -1)};package=com.android.chrome;end`;
  return null;
}
