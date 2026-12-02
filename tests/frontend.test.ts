import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../web/api';
test('frontend API submits JSON and surfaces service failures', async () => {
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async (url, opt) => {
      assert.equal(url, '/api/tickets');
      assert.equal(opt?.method, 'POST');
      assert.equal(opt?.body, '{"title":"help"}');
      return Response.json({ id: 't' });
    };
    assert.deepEqual(await api('/tickets', { title: 'help' }), { id: 't' });
    globalThis.fetch = async () => Response.json({ error: 'Configure Meko' }, { status: 503 });
    await assert.rejects(api('/me'), /Configure Meko/);
  } finally {
    globalThis.fetch = previous;
  }
});
