/**
 * 예시 랭킹 10개를 Firestore 에뮬레이터에 넣는다. 실행: npm run seed
 * 규칙을 건너뛰는 'owner' 토큰은 에뮬레이터만 받아 준다. 실제 서버에는 쓸 수 없다.
 */
import rankings from './sampleRankings.json';

const PROJECT = 'demo-block-pang';
const host = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(host)) stop('에뮬레이터 주소가 아니라서 멈췄어요. 아무것도 넣지 않았어요.');

const root = `projects/${PROJECT}/databases/(default)/documents`;
async function call(method: string, body: object): Promise<unknown> {
  const response = await fetch(`http://${host}/v1/${root}:${method}`, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  }).catch(() => stop('Firestore 에뮬레이터에 연결하지 못했어요. npm run emulators를 먼저 켜 주세요.'));
  if (!response.ok) stop(`에뮬레이터가 요청을 거절했어요(${response.status}).`);
  return response.json();
}

const documents = rankings.map((row, i) => ({
  name: `${root}/rankings/sample-${String(i + 1).padStart(2, '0')}`,
  fields: {
    nickname: { stringValue: row.nickname },
    totalScore: { integerValue: row.totalScore },
    clearedStages: { integerValue: row.clearedStages },
    comment: { stringValue: row.comment },
    hidden: { booleanValue: row.hidden },
    isSample: { booleanValue: row.isSample },
    updatedAt: { timestampValue: new Date(row.updatedAt).toISOString() },
  },
}));

const found = (await call('batchGet', { documents: documents.map((d) => d.name) })) as { missing?: string }[];
const missing = new Set(found.map((item) => item.missing));
const writes = documents.filter((d) => missing.has(d.name)).map((update) => ({ update, currentDocument: { exists: false } }));

if (writes.length === 0) {
  console.log(`예시 랭킹 ${documents.length}개가 이미 있어서 넣지 않았어요.`);
} else {
  await call('commit', { writes });
  console.log(`예시 랭킹 ${writes.length}개를 넣었어요.`);
}
