/** 로그인 창이 막혔을 때의 안내. 다시 시도 버튼은 화면마다 원래 버튼이 맡는다. */
export function PopupBlocked() {
  return <p role="alert" className="alert">브라우저가 로그인 창을 막았어요.<br />주소창의 팝업 차단 표시를 눌러 이 사이트의 팝업을 허용한 뒤 다시 시도해 주세요</p>;
}
