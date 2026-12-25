/** 랭킹 화면이 쓰는 조회를 흉내 낸다. 문서 하나를 읽을 때마다 reads가 1 늘어난다. */
type Row = Record<string, unknown>;
type Step = (rows: [string, Row][]) => [string, Row][];
export function fakeQueries(docs: Map<string, Row>, before: (work: string) => void | Promise<void> = () => {}) {
  const counts = { reads: 0, lists: 0, counts: 0 };
  const run = ([name, ...steps]: [string, ...Step[]]) => steps.reduce((rows, step) => step(rows), [...docs].filter(([path]) => path.startsWith(`${name}/`)).map(([path, row]): [string, Row] => [path.slice(name.length + 1), row]));
  return {
    counts,
    api: {
      collection: (_: unknown, name: string) => name,
      where: (field: string, op: string, value: unknown): Step => (rows) => rows.filter(([, row]) => (op === '==' ? row[field] === value : (row[field] as number) > (value as number))),
      orderBy: (field: string): Step => (rows) => [...rows].sort(([, a], [, b]) => (b[field] as number) - (a[field] as number)),
      limit: (count: number): Step => (rows) => rows.slice(0, count),
      query: (name: string, ...steps: Step[]) => [name, ...steps],
      getDocs: async (asked: [string, ...Step[]]) => { counts.lists++; await before('list'); const rows = run(asked); counts.reads += rows.length; return { docs: rows.map(([id, row]) => ({ id, data: () => row })) }; },
      getCount: async (asked: [string, ...Step[]]) => { counts.counts++; await before('count'); counts.reads++; const count = run(asked).length; return { data: () => ({ count }) }; },
    },
  };
}
