import test from 'node:test';
import assert from 'node:assert/strict';
import { dataset } from '../eval/dataset';
import { passesRubric, projection, summarize, type Result } from '../eval/metrics';
test('28 distinct tickets, balanced clusters and bounded cloud projection', () => {
  assert.equal(new Set(dataset.map((x) => x.subject)).size, 28);
  assert.equal(dataset.filter((x) => x.occurrence === 'repeat').length, 18);
  assert.equal(dataset.filter((x) => x.occurrence === 'novel').length, 4);
  assert.equal(projection.judgeCalls, 84);
  assert.ok(passesRubric(dataset[27], { resolved: false, cause: '', fix: '' }));
});
test('evaluation distinguishes missing usage, first/repeat costs and incorrect reuse', () => {
  const raw = {
    arm: 'C',
    correct: true,
    reused: false,
    occurrence: 'first',
    total: 12,
    input: 8,
    output: 4,
    llm: 2,
    sql: 3,
    latencyMs: 100,
  } as Result;
  const s = summarize([
    raw,
    { ...raw, correct: false, reused: true, occurrence: 'repeat', total: 8 },
  ]);
  assert.equal(s.accuracy, 0.5);
  assert.equal(s.falseReuse, 1);
  assert.equal(s.firstTokens, 12);
  assert.equal(s.repeatTokens, 8);
  assert.equal(summarize([{ ...raw, total: null }]).tokens, null);
  assert.equal(summarize([]).falseReuse, null);
});
