/** 랭킹 읽기와 쓰기, 신고. 실시간 구독은 쓰지 않는다. */
import type { Firestore, Transaction } from 'firebase/firestore/lite';
import { collection, doc, getCount, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, where } from 'firebase/firestore/lite';
import { codeOf, withTimeout } from './errors';
import { db } from './firebase';
import type { RankingCache, RankingEntry } from './local';
import { localRankings, localReported } from './local';
import type { Save } from './saveData';
import { clearedOf, totalOf } from './saveData';
import { COMMENT_MAX } from './text';

export const TOP = 50;
/** 이 시간 동안은 이 기기에 보관한 목록을 쓴다. */
const KEEP_MS = 5 * 60_000;
/** 새로고침 버튼은 이만큼 지나야 서버를 다시 읽는다. */
const REFRESH_MS = 30_000;

/** 순위를 물어보는 사람. 게스트는 순위가 없다. */
export interface Me { uid: string; guest: boolean; total: number }
export interface RankedRow extends RankingEntry { rank: number }

/** 총점이 같으면 같은 순위다. 내 순위도 "나보다 높은 사람 수 + 1"로 세어서 기준이 같다. */
export const withRanks = (rows: RankingEntry[]): RankedRow[] => rows.map((row) => ({ ...row, rank: rows.findIndex(({ totalScore }) => totalScore === row.totalScore) + 1 }));

/** 예시를 숨길 때는 내 순위에서도 뺀다. 예시가 상위 50명 안에 있다고 보고 읽어 둔 목록에서 센다. */
export const withoutSamples = ({ rows, mine, ...rest }: RankingCache): RankingCache => ({
  ...rest,
  rows: rows.filter((row) => !row.isSample),
  mine: mine && { ...mine, rank: mine.rank - rows.filter((row) => row.isSample && row.totalScore > mine.total).length },
});

const visible = () => [collection(db, 'rankings'), where('hidden', '==', false)] as const;

async function readTop(): Promise<RankingEntry[]> {
  const { docs } = await getDocs(query(...visible(), orderBy('totalScore', 'desc'), limit(TOP)));
  return docs.map((each) => {
    const { nickname, totalScore, clearedStages, comment, isSample, updatedAt } = each.data();
    return { id: each.id, nickname, totalScore, clearedStages, comment, isSample: isSample === true, updatedAt: updatedAt?.toMillis?.() ?? 0 };
  });
}
/** 목록과 같은 색인을 쓰도록 순서를 함께 적는다. */
const countAbove = async (total: number) => (await getCount(query(...visible(), where('totalScore', '>', total), orderBy('totalScore', 'desc')))).data().count;

const ageOf = ({ savedAt }: RankingCache) => Date.now() - savedAt;
const isFresh = (cache: RankingCache) => ageOf(cache) >= 0 && ageOf(cache) < KEEP_MS;
const joins = ({ guest, total }: Me) => !guest && total > 0;
const isMine = ({ mine }: RankingCache, { uid, total }: Me) => mine?.uid === uid && mine.total === total;

/** 다시 읽을 수 있을 때까지 남은 초. 0이면 지금 읽어도 된다. */
export function refreshWait(): number {
  const cache = localRankings.read();
  const left = cache && ageOf(cache) >= 0 ? REFRESH_MS - ageOf(cache) : 0;
  return Math.max(0, Math.ceil(left / 1000));
}

let active: { key: string; work: Promise<RankingCache> } | null = null;
/**
 * 상위 50명과 내 순위를 읽는다. 5분 안에 읽은 것이 있으면 그것을 쓰고, 총점이나 계정이 바뀌었으면 내 순위만 다시 센다.
 * again이면 30초가 지났을 때 모두 다시 읽는다. 실패하면 예외를 던진다.
 */
export function loadRankings(me: Me, again = false): Promise<RankingCache> {
  const key = JSON.stringify([me, again]);
  // 화면이 두 번 그려져도(StrictMode) 서버는 한 번만 읽는다.
  if (active?.key === key) return active.work;
  const work = read(me, again && refreshWait() === 0).finally(() => { if (active?.work === work) active = null; });
  active = { key, work };
  return work;
}
async function read(me: Me, again: boolean): Promise<RankingCache> {
  const cache = localRankings.read();
  const kept = cache && isFresh(cache) && !again ? cache : null;
  if (kept && (!joins(me) || isMine(kept, me))) return kept;
  const [rows, rank] = await withTimeout(Promise.all([kept?.rows ?? readTop(), joins(me) ? countAbove(me.total).then((above) => above + 1) : null]));
  const next = { savedAt: kept?.savedAt ?? Date.now(), rows, mine: rank === null ? null : { uid: me.uid, total: me.total, rank } };
  localRankings.write(next);
  return next;
}

/**
 * 세이브를 쓰는 트랜잭션에서 랭킹도 함께 고칠 준비를 한다. 모든 읽기가 쓰기보다 먼저여야 해서, 읽기만 하고 쓰는 함수를 돌려준다.
 * 관리자가 정한 hidden은 그대로 둔다. comment가 null이면 있던 소감을 남긴다. 0점이면 올리지 않는다.
 */
export async function prepareRanking(transaction: Transaction, from: Firestore, uid: string, save: Save, comment: string | null): Promise<() => void> {
  const totalScore = totalOf(save);
  if (totalScore === 0) return () => {};
  const ref = doc(from, 'rankings', uid);
  const snapshot = await transaction.get(ref);
  const old = snapshot.exists() ? snapshot.data() : null;
  const said = typeof old?.comment === 'string' && old.comment.length <= COMMENT_MAX ? old.comment : '';
  const next = { nickname: save.nickname, totalScore, clearedStages: clearedOf(save), comment: comment ?? said, hidden: old?.hidden === true, isSample: false };
  if (old && Object.entries(next).every(([key, value]) => old[key] === value)) return () => {};
  return () => void transaction.set(ref, { ...next, updatedAt: serverTimestamp() });
}

export const REASONS = { abuse: '욕설', privacy: '개인정보', spam: '광고', other: '기타' } as const;
export type Reason = keyof typeof REASONS;
/** gone은 지워졌거나 이미 숨긴 기록이다. */
export type ReportOutcome = 'sent' | 'already' | 'gone';

export const canReport = (me: string, { id, isSample }: RankingEntry) => id !== me && !isSample;

/** 신고 내용은 아무도 앱에서 읽을 수 없다. 같은 이름의 문서가 있으면 규칙이 거절하므로 한 사람이 한 번만 신고한다. */
export async function reportRanking(me: string, target: string, reason: Reason): Promise<ReportOutcome> {
  const reported = localReported(me);
  const known = reported.read() ?? [];
  if (known.includes(target)) return 'already';
  const remember = () => reported.write([...known, target]);
  try {
    await withTimeout(setDoc(doc(db, 'reports', `${me}_${target}`), { from: me, target, reason, createdAt: serverTimestamp() }));
  } catch (error) {
    if (codeOf(error) !== 'permission-denied') throw error;
    // 이미 신고했거나 대상이 사라져서 거절됐다. 대상을 읽어 어느 쪽인지 가린다.
    const found = await withTimeout(getDoc(doc(db, 'rankings', target))).then((each) => each.exists(), (failure: unknown) => {
      if (codeOf(failure) === 'permission-denied') return false;
      throw failure;
    });
    if (!found) return 'gone';
    remember();
    return 'already';
  }
  remember();
  return 'sent';
}
