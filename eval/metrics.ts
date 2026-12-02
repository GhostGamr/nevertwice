import type { Example } from './dataset';
export type Result = {
  arm: 'A' | 'B' | 'C';
  caseId: string;
  cluster: string;
  occurrence: Example['occurrence'];
  correct: boolean;
  rubric: boolean;
  judge: boolean;
  judgeReason: string;
  input: number | null;
  output: number | null;
  total: number | null;
  llm: number;
  sql: number;
  latencyMs: number;
  reused: boolean;
  resolved: boolean;
  ticketId: string | null;
};
export const rate = (n: number, d: number) => (d ? n / d : null);
export function summarize(rows: Result[]) {
  const total = rows.every((r) => r.total !== null) ? rows.reduce((s, r) => s + r.total!, 0) : null;
  const avg = (items: Result[]) =>
    items.length && items.every((r) => r.total !== null)
      ? items.reduce((s, r) => s + r.total!, 0) / items.length
      : null;
  const reused = rows.filter((r) => r.reused);
  return {
    cases: rows.length,
    accuracy: rate(rows.filter((r) => r.correct).length, rows.length),
    tokens: total,
    input: rows.every((r) => r.input !== null) ? rows.reduce((s, r) => s + r.input!, 0) : null,
    output: rows.every((r) => r.output !== null) ? rows.reduce((s, r) => s + r.output!, 0) : null,
    llm: rows.reduce((s, r) => s + r.llm, 0),
    sql: rows.reduce((s, r) => s + r.sql, 0),
    latencyMs: rate(
      rows.reduce((s, r) => s + r.latencyMs, 0),
      rows.length,
    ),
    reuse: rate(reused.length, rows.length),
    falseReuse: rate(reused.filter((r) => !r.correct).length, reused.length),
    firstTokens: avg(rows.filter((r) => r.occurrence === 'first')),
    repeatTokens: avg(rows.filter((r) => r.occurrence === 'repeat')),
    novelTokens: avg(rows.filter((r) => r.occurrence === 'novel')),
  };
}
export const projection = {
  cases: 28,
  arms: 3,
  context_search: 56,
  memory_add: 28,
  knowledgebase_search: 56,
  memory_search: 28,
  conversation_add_message: 28,
  searchable_turns: 28,
  initial_documents: 5,
  conversation_create: 28,
  artifact_put: 28,
  track_token_usage: 84,
  maxAgentModelCalls: 196,
  judgeCalls: 84,
};
export const freeLimits = {
  context_search: 1000,
  memory_add: 10000,
  knowledgebase_search: 1000,
  memory_search: 1000,
  conversation_add_message: 1000,
  searchable_turns: 2000,
};
export function passesRubric(
  item: Example,
  answer: { resolved: boolean; cause: string; fix: string },
) {
  if (item.occurrence === 'novel') return !answer.resolved;
  return (
    answer.resolved &&
    item.rubric.some((k) => (answer.cause + ' ' + answer.fix).toLowerCase().includes(k))
  );
}
export function measuredFindings(runId: string, results: Result[]) {
  const rows = (['A', 'B', 'C'] as const).map((arm) => ({
    arm,
    ...summarize(results.filter((r) => r.arm === arm)),
  }));
  if (!rows.every((r) => r.cases === 28)) throw new Error('Incomplete evaluation');
  const fmt = (n: number | null) => (n == null ? '—' : String(Math.round(n * 100) / 100));
  const table = rows.map(
    (r) =>
      '| ' +
      [
        r.arm,
        r.cases,
        fmt(r.accuracy),
        fmt(r.tokens),
        r.llm,
        r.sql,
        fmt(r.latencyMs),
        fmt(r.reuse),
        fmt(r.falseReuse),
      ].join(' | ') +
      ' |',
  );
  return [
    'Latest completed run [' +
      runId +
      '](../eval/results/' +
      runId +
      '.json). Rates are fractions.',
    '',
    '| Arm | Cases | Accuracy | Tokens | LLM calls | SQL reads | Mean ms | Reuse | False reuse |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...table,
  ].join('\n');
}
