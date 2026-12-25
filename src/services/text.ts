/** 닉네임과 소감의 글자 수와 내용 검사. 글자 수는 firestore.rules의 size()와 같이 센다. */
import { ALLOWED, BANNED } from '../data/bannedWords';

export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 10;
export const COMMENT_MAX = 20;

/** 앞에서부터 max까지만 남긴다. 이모지 하나가 반으로 잘리지 않게 보이는 글자 단위로 자른다. 자모가 나뉜 한글은 먼저 합쳐서 센다. */
export function clip(text: string, max: number): string {
  let kept = '';
  for (const { segment } of new Intl.Segmenter('ko').segment(text.normalize('NFC'))) {
    if (kept.length + segment.length > max) break;
    kept += segment;
  }
  return kept;
}

/** 저장하기 직전에 다듬는다. 맥에서 자모가 나뉘어 붙여 넣어진 한글을 합친다. */
export const tidy = (text: string) => text.normalize('NFC').trim();

const PHONE = /(?<!\d)(?:\+?82[\s.\-)/_]*0?|0)(?:10|1[16-9]|2|[3-6]\d|70)[\s.\-)/_]*\d{3,4}[\s.\-/_]*\d{4}/;
/** 골뱅이 뒤가 영어나 메일 회사 이름일 때만. "10판 @홈에서"는 괜찮다. */
const EMAIL = /[\p{L}\d][._%+-]*\s*@\s*(?:[a-z\d]|네이버|지메일|한메일|다음|카카오)/u;
/** me, tv, co는 흔한 낱말이라 점 바로 뒤에 붙은 것만 본다. "Good. Me too"는 괜찮다. */
const LINK = /https?:|www\.|[\p{L}\d]\s?\.\s?(?:com|net|org|kr|xyz|shop)(?![a-z])|[\p{L}\d]\s?\.(?:io|me|gg|site|co|link|ly|app|dev|tv|info|biz|top|club|online|store)(?![a-z])/u;
/** 낱자(ㅅㅂ)는 NFKC에서 다른 글자로 바뀌므로 금지어도 똑같이 바꿔 견준다. */
const WORDS = BANNED.map((word) => word.normalize('NFKC'));
const isLatin = (word: string) => /^[a-z]+$/.test(word);
/** 붙여 쓰거나 글자 사이에 기호를 넣은 말. 영어는 "finish-it"을 잡지 않게 붙여 쓴 것만 본다. */
const JOINED = WORDS.map((word) => new RegExp([...word].join(isLatin(word) ? '' : '[^\\p{L}\\d\\s]*'), 'u'));
/**
 * 글자 사이를 하나라도 띄어 쓴 말. "다시 발사"를 잡지 않게 앞이 다른 글자와 붙지 않은 것만 본다.
 * 세 글자부터는 "오픈 채팅방"처럼 뒤에 말이 이어져도 막는다. 두 글자와 영어는 우연히 겹치는 말이 많아 뒤도 본다.
 */
const SPACED = WORDS.filter((word) => word.length > 1).map((word) => new RegExp(`(?<![\\p{L}\\d])${[...word].join('[^\\p{L}\\d]*')}${word.length > 2 && !isLatin(word) ? '' : '(?![\\p{L}\\d])'}`, 'u'));
/** 보이지 않는 글자와 한글 채움 문자 */
const UNSEEN = /[\p{Cf}\u115F\u1160\u3164\uFFA0]/gu;

/** 쓸 수 없는 글이면 화면에 보여 줄 안내, 괜찮으면 null. 걸린 말은 알려 주지 않는다. */
export function textProblem(text: string): string | null {
  // 전각 글자, 대문자, 보이지 않는 글자로 피해 가지 못하게 한다.
  const plain = text.normalize('NFKC').toLowerCase().replace(UNSEEN, '');
  if (PHONE.test(plain) || EMAIL.test(plain) || LINK.test(plain)) return '전화번호, 이메일, 링크는 쓸 수 없어요';
  const rest = ALLOWED.reduce((left, word) => left.replaceAll(word, ' '), plain);
  return [...JOINED, ...SPACED].some((word) => word.test(rest)) ? '쓸 수 없는 말이 들어 있어요. 다른 말로 바꿔 주세요' : null;
}
