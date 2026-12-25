/** 닉네임과 소감의 글자 수와 내용 검사. 글자 수는 firestore.rules의 size()와 같이 센다. */
import { ALLOWED, BANNED } from '../data/bannedWords';

export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 10;
export const COMMENT_MAX = 20;

/** 앞에서부터 max까지만 남긴다. 이모지 하나가 반으로 잘리지 않게 보이는 글자 단위로 자른다. */
export function clip(text: string, max: number): string {
  let kept = '';
  for (const { segment } of new Intl.Segmenter('ko').segment(text)) {
    if (kept.length + segment.length > max) break;
    kept += segment;
  }
  return kept;
}

/** 저장하기 직전에 다듬는다. 맥에서 자모가 나뉘어 붙여 넣어진 한글을 합친다. */
export const tidy = (text: string) => text.normalize('NFC').trim();

const PHONE = /(?:\+?82[\s.\-)]*|0)(?:10|1[16-9]|2|[3-6]\d|70)[\s.\-)]*\d{3,4}[\s.-]*\d{4}/;
const EMAIL = /[\p{L}\d][._%+-]*\s*@\s*[\p{L}\d]/u;
const LINK = /https?:|www\.|[\p{L}\d]\s?\.\s?(?:com|net|org|kr|io|me|gg|xyz|shop|site|co|link|ly|app|dev|tv|info|biz|top|club|online|store)(?![a-z])/u;
const escape = (word: string) => [...word].join('[^\\p{L}\\d\\s]*');
/** 낱자(ㅅㅂ)는 NFKC에서 다른 글자로 바뀌므로 금지어도 똑같이 바꿔 견준다. */
const WORDS = BANNED.map((word) => word.normalize('NFKC'));
const HIDDEN = WORDS.map((word) => new RegExp(escape(word), 'u'));
/** 글자 사이를 띄어 쓴 말. "다시 발사"를 잡지 않게 앞뒤가 다른 글자와 붙지 않은 것만 본다. */
const SPACED = WORDS.filter((word) => word.length > 1).map((word) => new RegExp(`(?<![\\p{L}\\d])${[...word].join('\\s+')}(?![\\p{L}\\d])`, 'u'));

/** 쓸 수 없는 글이면 화면에 보여 줄 안내, 괜찮으면 null. 걸린 말은 알려 주지 않는다. */
export function textProblem(text: string): string | null {
  // 전각 글자, 대문자, 보이지 않는 글자로 피해 가지 못하게 한다.
  const plain = text.normalize('NFKC').toLowerCase().replace(/\p{Cf}/gu, '');
  if (PHONE.test(plain) || EMAIL.test(plain) || LINK.test(plain)) return '전화번호, 이메일, 링크는 쓸 수 없어요';
  const rest = ALLOWED.reduce((left, word) => left.replaceAll(word, ' '), plain);
  return [...HIDDEN, ...SPACED].some((word) => word.test(rest)) ? '쓸 수 없는 말이 들어 있어요. 다른 말로 바꿔 주세요' : null;
}
