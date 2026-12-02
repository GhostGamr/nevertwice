import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';
import { db, startDb, seed, stopDb } from '../server/db';
import { processTicket } from '../server/workflow';
import { addTicketComment, createTicket, ticket, traces } from '../server/store';
import { type Obj } from '../server/meko';
import type { Reasoner } from '../server/llm';
import { hash } from '../server/config';
const dir = mkdtempSync(join(tmpdir(), 'nt-test-'));
before(async () => {
  delete process.env.AMP_DATABASE_URL;
  delete process.env.DATABASE_URL;
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.NT_LOCAL_PORT = String((server.address() as net.AddressInfo).port);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  process.env.NT_LOCAL_DIR = dir;
  await startDb();
  await seed();
});
after(async () => {
  await stopDb();
  rmSync(dir, { recursive: true, force: true });
});
const memory = new Map<string, string>();
let recall = false;
const service = {
  has: async () => true,
  call: async (name: string, _agent: string, _conv: string, a: Obj = {}): Promise<Obj> => {
    switch (name) {
      case 'conversation_create':
        return { id: 'test-conversation' };
      case 'context_search':
        return {
          results: {
            memory: recall
              ? [...memory].map(([id, text]) => ({
                  id,
                  memory: text,
                  score: 0.9,
                  agent_id: 'nt-payments',
                }))
              : [],
            knowledge_base: [],
            conversation: { hits: [] },
          },
        };
      case 'knowledgebase_search':
        return { results: [] };
      case 'artifact_put':
        return { content_hash: hash(Buffer.from(String(a.content_base64), 'base64').toString()) };
      case 'memory_add': {
        const id = 'm' + memory.size;
        memory.set(id, String(a.text));
        return { results: [{ id }] };
      }
      case 'memory_get_by_id':
        return { memory: memory.get(String(a.memory_id)) };
      case 'memory_update':
        memory.set(String(a.memory_id), String(a.text));
        return { status: 'updated' };
      case 'memory_promote':
        return { inserted_ids: a.memory_ids };
      case 'memory_delete_by_id':
        memory.delete(String(a.memory_id));
        return { status: 'deleted' };
      default:
        return { status: 'accepted' };
    }
  },
};
const llm: Reasoner = {
  async ask(_role, schema, instruction, _data, observe) {
    await observe({ model: 'unit-test', input: 5, output: 3, total: 8 });
    if (instruction.startsWith('Classify'))
      return schema.parse({
        agent: 'payments',
        category: 'card',
        read: 'payments',
        runbookQuery: '3DS',
      });
    if (instruction.startsWith('Does'))
      return schema.parse({
        applies: true,
        evidenceQuote: 'sca_callback_timeout',
        reason: 'matching callback error',
      });
    return schema.parse({
      resolved: true,
      cause: 'SCA callback timeout',
      fix: 'Extend challenge window',
      evidenceQuote: 'sca_callback_timeout',
      rationale: 'Issuer callback missed deadline',
      usedIds: recall ? ['m0'] : [],
    });
  },
};
let first: string;
test('fresh SQL evidence, search before diagnosis, durable learning and measured usage', async () => {
  first = await createTicket('EU cards failing', 'DE issuer timeouts', 'alder');
  await processTicket(first, { service, llm });
  const t = await ticket(first),
    trace = await traces(first);
  assert.equal(t.status, 'resolved');
  assert.equal(t.policy, 'SOLVE');
  assert.ok(t.data.artifact);
  assert.ok(
    trace.findIndex((r) => r.stage === 'search') < trace.findIndex((r) => r.stage === 'sql_read'),
  );
  assert.match(String(memory.get('m0')), /Region: DE/);
  assert.equal(
    (await db().query('SELECT sum(total_tokens) FROM usage_ledger WHERE ticket_id=$1', [first]))
      .rows[0].sum,
    '16',
  );
});
import { preview, promote, review } from '../server/review';
test('human approval, stale/absent confirmation, exact promotion and cross-agent retrieval', async () => {
  await review(first, { action: 'approve' }, service);
  const p = await preview(first, service);
  assert.match(p.text, /Human verification: approved/);
  await assert.rejects(promote(first, false, p.digest, service));
  await assert.rejects(promote(first, true, 'old', service));
  await promote(first, true, p.digest, service);
  assert.equal((await ticket(first)).shared, true);
  recall = true;
  const repeat = await createTicket(
    'DE authentication issue',
    'Checkout challenge expires',
    'alder',
  );
  await processTicket(repeat, { service, llm });
  const log = await traces(repeat);
  assert.equal((await ticket(repeat)).policy, 'REUSE');
  assert.equal(log.find((r) => r.stage === 'search').agent, 'nt-triage');
  assert.equal(log.find((r) => r.stage === 'search').detail.items[0].agent, 'nt-payments');
  await review(
    repeat,
    {
      action: 'correct',
      cause: 'Revised cause',
      fix: 'Revised fix',
      reason: 'Previous diagnosis incomplete',
    },
    service,
  );
  assert.match((await preview(repeat, service)).text, /Revised fix/);
  const third = await createTicket('Third case', 'Challenge expired', 'alder');
  await processTicket(third, { service, llm });
  const mid = String((await ticket(third)).data.memoryId);
  await review(third, { action: 'reject', reason: 'Insufficient evidence' }, service);
  assert.equal(memory.has(mid), false);
  await assert.rejects(preview(third, service));
});
import { inspectLearning, draftGap, approveGap, verifyGap } from '../server/gaps';
test('fallback shortfall requires draft approval and completed indexing before measured replay', async () => {
  const g = (await db().query('SELECT id FROM knowledge_gaps WHERE ticket_id=$1', [first])).rows[0];
  const m = {
    has: async () => false,
    call: async (name: string) =>
      name === 'knowledgebase_upload_document'
        ? { already_uploaded: true, key: 'document' }
        : name === 'knowledgebase_document_status'
          ? { state: 'completed' }
          : name === 'context_search'
            ? {
                results: {
                  knowledge_base: [{ chunk_text: 'support runbook', rerank_score: 0.88 }],
                },
              }
            : {},
  };
  assert.match((await inspectLearning(m)).source, /fallback/);
  await draftGap(g.id, m, {
    ask: async (_role, schema) => schema.parse({ markdown: 'Approved content' }),
  });
  await assert.rejects(approveGap(g.id, 'stale', m));
  await approveGap(g.id, hash('Approved content'), m);
  const report = await verifyGap(g.id, m);
  assert.equal('after' in report && report.after, 0.88);
  assert.equal(
    (await db().query('SELECT state FROM knowledge_gaps WHERE id=$1', [g.id])).rows[0].state,
    'closed',
  );
});
import { metrics } from '../server/metrics';
test('dashboard aggregates actual workflow rows and leaves unrun evaluation unavailable', async () => {
  const m = await metrics();
  assert.equal(m.resolved, 3);
  assert.equal(m.verified, 2);
  assert.equal(m.closed, 1);
  assert.equal(m.evaluation, null);
  assert.equal(m.agents[0].resolved, 3);
});
test('human operators can add an internal note, reply to a customer, and resolve an escalation', async () => {
  const id = await createTicket('Operator follow-up', 'Needs a human response', 'orbit');
  await db().query("UPDATE tickets SET status='escalated' WHERE id=$1", [id]);
  const note = await addTicketComment(id, 'internal', 'Checked the account evidence.');
  assert.equal(note.stage, 'human_note');
  const reply = await addTicketComment(
    id,
    'customer',
    'The evidence confirms the expected settlement timing.',
    true,
  );
  assert.equal(reply.stage, 'human_resolved');
  const t = await ticket(id);
  assert.equal(t.status, 'resolved');
  assert.equal(t.data.humanResolution, true);
  assert.equal(
    (await db().query('SELECT count(*) FROM ticket_comments WHERE ticket_id=$1', [id])).rows[0]
      .count,
    '2',
  );
});
import { recoverInterrupted } from '../server/workflow';
test('restart makes interrupted diagnosis retryable and holds ambiguous learning for reconciliation', async () => {
  const safe = await createTicket('Interrupted', 'Before learning', 'alder'),
    ambiguous = await createTicket('Interrupted', 'During learning', 'alder');
  await db().query(
    "UPDATE tickets SET status='processing',data=jsonb_build_object('learningStarted',id=$2) WHERE id IN ($1,$2)",
    [safe, ambiguous],
  );
  await recoverInterrupted();
  assert.equal((await ticket(safe)).status, 'blocked');
  assert.equal((await ticket(ambiguous)).status, 'needs_reconciliation');
});
import { app } from '../server/app';
import { api, type Detail } from '../web/api';
test('frontend client submits to Express and replays a blocked ticket over SSE', async () => {
  const server = app().listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const root = 'http://127.0.0.1:' + (server.address() as net.AddressInfo).port;
  const request = globalThis.fetch,
    previous = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  globalThis.fetch = (path, init) => request(new URL(String(path), root), init);
  try {
    const { id } = await api<{ id: string }>('/tickets', {
      title: 'API integration',
      description: 'DE checkout expires',
      customer: 'alder',
    });
    let detail = await api<Detail>('/tickets/' + id);
    for (let i = 0; i < 30 && detail.status !== 'blocked'; i++) {
      await new Promise((r) => setTimeout(r, 50));
      detail = await api<Detail>('/tickets/' + id);
    }
    assert.equal(detail.status, 'blocked');
    const abort = new AbortController();
    try {
      const response = await request(root + '/api/tickets/' + id + '/events', {
        signal: abort.signal,
      });
      assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/);
      const bytes = await response.body!.getReader().read();
      assert.match(new TextDecoder().decode(bytes.value), /"stage":"blocked"/);
    } finally {
      abort.abort();
    }
    await assert.rejects(
      api('/tickets/' + id + '/promotion', { confirmed: false, digest: 'stale' }),
      /Invalid request/,
    );
    await db().query("UPDATE tickets SET status='escalated' WHERE id=$1", [id]);
    await api('/tickets/' + id + '/process', {});
    for (let i = 0; i < 30 && (await ticket(id)).status !== 'blocked'; i++)
      await new Promise((r) => setTimeout(r, 50));
    assert.equal((await ticket(id)).status, 'blocked');
    assert.ok((await traces(id)).some((row) => row.stage === 'retry_requested'));
  } finally {
    globalThis.fetch = request;
    if (previous) process.env.GEMINI_API_KEY = previous;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
