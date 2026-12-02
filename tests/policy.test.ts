import test from 'node:test';
import assert from 'node:assert/strict';
import { policy, corroborated } from '../server/workflow';
test('exact confidence boundaries and current evidence required', () => {
  assert.deepEqual([null, 0.49, 0.5, 0.749, 0.75, 1].map(policy), [
    'SOLVE',
    'SOLVE',
    'AUGMENT',
    'AUGMENT',
    'REUSE',
    'REUSE',
  ]);
  const evidence = [
    {
      name: 'payments',
      account: 'alder',
      sql: 'SELECT',
      rows: [{ response_code: 'sca_callback_timeout_30s' }],
    },
  ];
  assert.ok(corroborated('callback_timeout', evidence));
  assert.ok(corroborated('sca_callback_timeout_30s', evidence));
  assert.ok(corroborated('429', [{ rows: [{ response_code: 429 }] }]));
  assert.ok(!corroborated('42', [{ rows: [{ response_code: 429 }] }]));
  assert.ok(!corroborated('signature mismatch', evidence));
  assert.ok(!corroborated('', evidence));
});
