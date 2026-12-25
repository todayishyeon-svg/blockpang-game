import { expect, it } from 'vitest';
import { ALLOWED, BANNED } from '../src/data/bannedWords';
import { clip, COMMENT_MAX, textProblem, tidy } from '../src/services/text';

it('이모지를 반으로 자르지 않고 글자 수를 맞춘다', () => {
  expect(clip('가'.repeat(25), COMMENT_MAX)).toBe('가'.repeat(20));
  expect(clip('😀'.repeat(6), 11)).toBe('😀'.repeat(5));
  // 가족 이모지는 코드 8개, 11칸이다. 다 들어가지 않으면 통째로 뺀다.
  expect(clip('가👨‍👩‍👧‍👦', 11)).toBe('가');
  expect(clip('가👨‍👩‍👧‍👦', 12)).toBe('가👨‍👩‍👧‍👦');
});
it('나뉜 한글 자모를 합치고 앞뒤 공백을 뺀다', () => expect(tidy(` ${'블록팡'.normalize('NFD')} `)).toBe('블록팡'));

it.each(['010-1234-5678', '01012345678', '０１０ １２３４ ５６７８', '+82 10-1234-5678', '02)123-4567', '010.1234.5678 연락', 'a.b@naver.com', '친구 @naver', 'me @ gmail', 'https://a.b', 'www.abc', 'block-pang.web.app', '놀이.com 오세요', 't.me/abc', 'ABC . COM'])('연락처와 링크를 막는다: %s', (text) => {
  expect(textProblem(text)).toBe('전화번호, 이메일, 링크는 쓸 수 없어요');
});

it.each(BANNED)('금지어를 막고, 걸린 말은 알려 주지 않는다: %s', (word) => {
  for (const text of [word, `아 ${word}!`, word.toUpperCase(), [...word].join('.'), [...word].join('\u200b')]) {
    expect(textProblem(text), text).toBe('쓸 수 없는 말이 들어 있어요. 다른 말로 바꿔 주세요');
  }
  if (word.length > 1) expect(textProblem([...word].join(' '))).not.toBeNull();
});

it.each([...ALLOWED, '다시 발사!', '다시발견했다', '새끼손가락으로 깸', '31,480점!', '10판 드디어 깼다', '점수 12,000 돌파', '하루 3판. 끝', '@_@ 어려워', '무지개 두 개면 끝!', '1.5배 재밌음', '지하철에서 딱 좋음', '😀😀', '3시 발표 전에 한 판', ''])('괜찮은 글은 막지 않는다: %s', (text) => {
  expect(textProblem(text)).toBeNull();
});
