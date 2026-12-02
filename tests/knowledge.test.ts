import test from 'node:test';
import assert from 'node:assert/strict';
import { runbooks, upload, waitIndexed } from '../server/knowledge';
test('curated corpus omits Klarna; upload sends bytes without credentials and waits for indexing', async () => {
  assert.equal(runbooks().length, 5);
  assert.ok(runbooks().every((b) => !b.text.includes('Klarna')));
  const service = {
    has: async () => true,
    call: async (name: string) =>
      name === 'knowledgebase_document_status'
        ? { state: 'completed' }
        : { url: 'https://storage.example', key: 'key', fields: { policy: 'test' } },
  };
  const key = await upload(service, 'nt-curator', 'c', 'file.md', 'text', async (_url, options) => {
    assert.equal(options?.headers, undefined);
    assert.equal((options?.body as FormData).get('policy'), 'test');
    return new Response();
  });
  await waitIndexed(service, 'nt-curator', 'c', key);
});
