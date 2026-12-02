import test from 'node:test';
import assert from 'node:assert/strict';
import { Meko, payload, parseSearch, memoryID } from '../server/meko';
test('MCP text, structured and nested data envelopes, errors and absent IDs', () => {
  assert.equal(
    memoryID(payload({ content: [{ type: 'text', text: '{"data":{"results":[{"id":"m"}]}}' }] })),
    'm',
  );
  assert.deepEqual(payload({ structuredContent: { n: 1 } }), { n: 1 });
  assert.throws(() => payload({ isError: true, content: [] }));
  assert.throws(() => memoryID({ results: [] }));
});
test('context buckets keep missing sources and original attribution', () => {
  const search = parseSearch({
    results: {
      memory: [{ id: 'm', memory: 'fix', score: 0.86, agent_id: 'nt-payments' }],
      conversation: { hits: [] },
      knowledge_base: null,
    },
  });
  assert.equal(search.hits[0].agent, 'nt-payments');
  assert.equal(search.status.knowledge_base, 'unavailable');
  assert.throws(() => parseSearch({ unknown: [] }));
});
test('REST client scopes request, extracts data and refuses HTTP failure', async () => {
  const prior = process.env.MEKO_API_KEY;
  process.env.MEKO_API_KEY = 'unit-test-only';
  try {
    const m = new Meko('pack');
    const data = await m.describe(async (url, opts) => {
      assert.match(String(url), /datapacks\/pack$/);
      assert.ok(opts?.headers);
      return Response.json({ data: { grant: 'owner' } });
    });
    assert.equal(data.grant, 'owner');
    await assert.rejects(
      m.describe(async () => new Response(null, { status: 403 })),
      /REST_403/,
    );
  } finally {
    if (prior) process.env.MEKO_API_KEY = prior;
    else delete process.env.MEKO_API_KEY;
  }
});
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { z } from 'zod';
test('SDK handshake, tool discovery, scoped calls and cloud JSON-string wrapper', async () => {
  const env = process.env.MEKO_API_KEY;
  process.env.MEKO_API_KEY = 'unit-test-only';
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = new McpServer({ name: 'test-only', version: '1' });
  const schema = {
    query: z.string(),
    datapack_id: z.string(),
    conversation_id: z.string(),
    agent_id: z.string(),
  };
  server.registerTool('context_search', { inputSchema: schema }, async (args) => ({
    content: [{ type: 'text', text: JSON.stringify(args) }],
    structuredContent: { result: JSON.stringify(args) },
  }));
  await server.connect(serverTransport);
  const originalFetch = globalThis.fetch;
  const m = new Meko('specified-pack', undefined, clientTransport);
  try {
    assert.deepEqual(await m.inventory(), ['context_search']);
    assert.deepEqual(await m.call('context_search', 'nt-platform', 'conv', { query: 'ticket' }), {
      query: 'ticket',
      datapack_id: 'specified-pack',
      conversation_id: 'conv',
      agent_id: 'nt-platform',
    });
    await assert.rejects(m.call('context_search', 'a', 'b', {}), /schema_mismatch/);
    await assert.rejects(m.call('memory_add', 'a', 'b'), /unavailable/);
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), 'https://api.mekodata.ai/api/v1/promote-memories');
      assert.deepEqual(JSON.parse(String(init?.body)), {
        datapack_id: 'specified-pack',
        memory_ids: ['reviewed-id'],
      });
      return Response.json({ data: { inserted_ids: ['reviewed-id'] } });
    };
    assert.equal(
      (await m.call('memory_promote', 'nt-payments', 'conv', { memory_ids: ['reviewed-id'] }))
        .transport,
      'Meko REST fallback',
    );
  } finally {
    globalThis.fetch = originalFetch;
    await m.close();
    await server.close();
    if (env) process.env.MEKO_API_KEY = env;
    else delete process.env.MEKO_API_KEY;
  }
});
