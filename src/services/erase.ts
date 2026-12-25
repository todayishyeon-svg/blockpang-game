import { doc, runTransaction } from 'firebase/firestore/lite';
import { deleteAccount } from './auth';
import { withTimeout } from './errors';
import { db } from './firebase';
import { clearLocal, localRankings } from './local';
import { holdSave } from './save';

/**
 * 랭킹, 세이브, 이 기기의 값, 로그인 계정 순서로 지운다. 중간에 실패하면 예외를 던지고, 다시 부르면 처음부터 지운다.
 * deleteDoc은 인터넷이 끊기면 나중에 몰래 실행되므로 트랜잭션을 쓴다.
 */
export async function eraseRecords(uid: string): Promise<void> {
  holdSave(true);
  try {
    await withTimeout(runTransaction(db, async (transaction) => {
      const ref = doc(db, 'rankings', uid);
      const ranking = await transaction.get(ref);
      // 관리자가 숨긴 글은 규칙이 지우지 못하게 막는다. 화면에 보이지 않으므로 나머지를 계속 지운다.
      if (ranking.exists() && ranking.data().hidden === false) transaction.delete(ref);
    }));
    await withTimeout(runTransaction(db, async (transaction) => void transaction.delete(doc(db, 'saves', uid))));
    clearLocal(uid);
    // 보관한 랭킹에도 내 이름이 남아 있다.
    localRankings.remove();
    await withTimeout(deleteAccount());
  } finally {
    holdSave(false);
  }
}
