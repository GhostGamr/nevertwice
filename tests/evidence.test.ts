import test from 'node:test';
import assert from 'node:assert/strict';
import { sqlRead } from '../server/evidence';
test('SQL guard accepts only predefined reads and rejects raw SQL and multiple statements', async () => {
  for (const value of [
    'DELETE FROM tickets',
    'configuration; SELECT 1',
    'toString',
    'SELECT pg_sleep(5)',
  ])
    await assert.rejects(sqlRead(value, 'alder'), /Unknown read-only/);
});
