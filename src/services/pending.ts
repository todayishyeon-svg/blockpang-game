/** 합치는 중인 게스트의 기록(pendingMerge). 어디서 끊겨도 다시 할 수 있게, 옮긴 뒤에만 지운다. */
import { clearLocal, localComment, localPendingMerge, localSave, localSession } from './local';
import { mergeSaves } from './saveData';

/** 게스트의 지금 기록을 남긴다. to는 합칠 계정이고, 주지 않으면 전에 정한 계정을 그대로 둔다. */
export function keepPending(uid: string, to = localPendingMerge.read()?.to) {
  const local = localSave(uid).read();
  if (local) localPendingMerge.write({ uid, save: local.save, ...(to ? { to } : {}) });
  return local?.save ?? null;
}

/**
 * 로그인한 계정이 정해질 때마다 부른다. 남아 있는 게스트 기록을 이 계정으로 옮기고 미전송으로 표시한다.
 * 합치기를 누른 계정이 따로 있으면 다른 Google 계정으로는 옮기지 않는다. 기록이 두 계정에 남지 않게 한다.
 * 큰 값만 남기므로 몇 번을 다시 해도 결과가 같다. 새 게스트로 시작했으면 그 게스트가 이어받고, 합치기는 계속 남겨 둔다.
 */
export function adoptPending(uid: string, guest: boolean) {
  const pending = localPendingMerge.read();
  if (!pending) return;
  if (pending.uid === uid) {
    // 연결에 성공해서 uid가 그대로다.
    if (!guest) localPendingMerge.remove();
    return;
  }
  if (!guest && pending.to && pending.to !== uid) return;
  const from = localSave(pending.uid).read();
  const run = localSession(pending.uid).read();
  const target = localSave(uid).read();
  const latest = from ? { ...from.save, ...mergeSaves(from.save, pending.save) } : pending.save;
  const save = { ...latest, nickname: target?.save.nickname ?? latest.nickname, ...(target ? mergeSaves(target.save, latest) : {}) };
  // 판을 옮기면 판 번호도 함께 옮긴다. 이미 반영한 판을 두 번 반영하지 않는다.
  const runId = run ? (from?.runId ?? null) : (target?.runId ?? from?.runId ?? null);
  localSave(uid).write({ save, pending: true, runId, tempName: target?.pending ? target.tempName : true });
  if (run) localSession(uid).write(run);
  const said = localComment(pending.uid).read();
  if (said) localComment(uid).write(said);
  if (guest) keepPending(uid);
  clearLocal(pending.uid);
  if (!guest) localPendingMerge.remove();
}
