import express from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { db } from './db';
import { dbMode, Fault, hash, missing, safeError } from './config';
import { addTicketComment, createTicket, event, ticket, traces } from './store';
import { processTicket, scopedMeko } from './workflow';
import { preview, promote, review, reviewInput } from './review';
import { approveGap, draftGap, inspectLearning, verifyGap } from './gaps';
import { metrics } from './metrics';
import { scenarios } from './catalog';
import { Meko } from './meko';
const uuid = z.uuid();
const string = z.string().trim().min(1).max(4000);
const submit = z.object({
  title: string.max(160),
  description: string,
  customer: z.enum(scenarios.map((s) => s.id)),
});
async function scoped<T>(id: string | null, fn: (m: Meko) => Promise<T>) {
  const m = scopedMeko(id);
  try {
    return await fn(m);
  } finally {
    await m.close();
  }
}
export function app() {
  const a = express();
  a.disable('x-powered-by');
  a.use(
    (req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      if (
        req.method === 'POST' &&
        (!req.is('application/json') || req.headers['sec-fetch-site'] === 'cross-site')
      )
        return res.status(403).json({ error: 'A same-origin JSON request is required' });
      next();
    },
    express.json({ limit: '32kb' }),
  );
  a.get('/api/health', async (_req, res) => {
    await db().query('SELECT 1');
    res.json({
      database: dbMode,
      missing: missing([
        'MEKO_API_KEY',
        'MEKO_DATAPACK_ID',
        'GEMINI_API_KEY',
        'GEMINI_SPECIALIST_MODEL',
        'GEMINI_CURATOR_MODEL',
        'GEMINI_EVAL_MODEL',
      ]),
    });
  });
  a.get('/api/scenarios', (_req, res) => res.json(scenarios));
  a.get('/api/tickets', async (_req, res) =>
    res.json(
      (
        await db().query(
          "SELECT id,title,description,customer_id,status,agent,policy,review,shared,(data ? 'memoryId') AS has_memory,(data ? 'humanResolution') AS human_resolution,created_at FROM tickets WHERE eval_run IS NULL ORDER BY created_at DESC",
        )
      ).rows,
    ),
  );
  a.post('/api/tickets', async (req, res) => {
    const b = submit.parse(req.body);
    const id = await createTicket(b.title, b.description, b.customer);
    void processTicket(id).catch(() => {});
    res.status(202).json({ id });
  });
  a.get('/api/tickets/:id', async (req, res) => {
    const id = uuid.parse(req.params.id);
    const t = await ticket(id);
    res.json({
      ...t,
      events: await traces(id),
      comments: (await db().query(
        'SELECT id,author,visibility,body,created_at FROM ticket_comments WHERE ticket_id=$1 ORDER BY created_at,id',
        [id],
      )).rows,
      usage: (
        await db().query(
          'SELECT agent,kind,operation,model,input_tokens,output_tokens,total_tokens FROM usage_ledger WHERE ticket_id=$1 ORDER BY id',
          [id],
        )
      ).rows,
    });
  });
  a.post('/api/tickets/:id/process', async (req, res) => {
    const id = uuid.parse(req.params.id),
      t = await ticket(id);
    const retryableEscalation =
      t.status === 'escalated' &&
      !t.data.learningStarted &&
      !t.data.artifact &&
      !t.data.memoryId &&
      !t.eval_run;
    if (
      (!['queued', 'blocked'].includes(t.status) &&
        !retryableEscalation &&
        !(
          t.status === 'failed' &&
          !t.data.learningStarted &&
          !t.data.artifact &&
          !t.data.memoryId
        )) ||
      t.eval_run
    )
      throw new Fault(409, 'Ticket cannot be restarted');
    if (retryableEscalation) {
      await event(
        id,
        'retry_requested',
        'human',
        { reason: 'Operator requested a fresh diagnosis' },
        { error: null },
        'queued',
      );
    }
    void processTicket(id).catch(() => {});
    res.status(202).json({ id });
  });
  a.get('/api/tickets/:id/events', async (req, res) => {
    const id = uuid.parse(req.params.id);
    await ticket(id);
    let cursor = z.coerce
        .number()
        .int()
        .nonnegative()
        .parse(req.headers['last-event-id'] ?? req.query.after ?? 0),
      busy = false;
    res.set({
      'Content-Type': 'text/event-stream',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    const send = async () => {
      if (busy || res.destroyed) return;
      busy = true;
      try {
        for (const row of await traces(id, cursor)) {
          cursor = Number(row.id);
          res.write('id: ' + cursor + '\ndata: ' + JSON.stringify(row) + '\n\n');
        }
        res.write(': keep-alive\n\n');
      } catch {
        res.end();
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(() => void send(), 1500);
    res.on('close', () => clearInterval(timer));
    await send();
  });
  a.post('/api/tickets/:id/comments', async (req, res) => {
    const id = uuid.parse(req.params.id);
    const input = z.object({
      visibility: z.enum(['internal', 'customer']),
      body: string,
      resolve: z.boolean().default(false),
    }).parse(req.body);
    res.status(201).json(await addTicketComment(id, input.visibility, input.body, input.resolve));
  });
  a.post('/api/tickets/:id/review', async (req, res) => {
    const id = uuid.parse(req.params.id),
      input = reviewInput.parse(req.body);
    await scoped(id, (m) => review(id, input, m));
    res.json({ saved: true });
  });
  a.get('/api/tickets/:id/promotion', async (req, res) => {
    const id = uuid.parse(req.params.id);
    res.json(await scoped(id, (m) => preview(id, m)));
  });
  a.post('/api/tickets/:id/promotion', async (req, res) => {
    const id = uuid.parse(req.params.id),
      b = z.object({ confirmed: z.literal(true), digest: z.string().length(64) }).parse(req.body);
    await scoped(id, (m) => promote(id, b.confirmed, b.digest, m));
    res.json({ shared: true });
  });
  a.get('/api/gaps', async (_req, res) =>
    res.json(
      (
        await db().query(
          'SELECT g.*,t.title FROM knowledge_gaps g JOIN tickets t ON t.id=g.ticket_id ORDER BY t.created_at DESC',
        )
      ).rows.map((g) => ({ ...g, digest: g.draft ? hash(g.draft) : null })),
    ),
  );
  a.post('/api/learning/inspect', async (_req, res) =>
    res.json(await scoped(null, (m) => inspectLearning(m))),
  );
  a.post('/api/gaps/:id/:action', async (req, res) => {
    const id = uuid.parse(req.params.id),
      action = z.enum(['draft', 'approve', 'verify']).parse(req.params.action);
    const row = (await db().query('SELECT ticket_id FROM knowledge_gaps WHERE id=$1', [id]))
      .rows[0];
    if (!row) throw new Fault(404, 'Gap not found');
    const result = await scoped(row.ticket_id, async (m) => {
      if (action === 'draft') return draftGap(id, m);
      if (action === 'approve')
        return approveGap(
          id,
          z.object({ confirmed: z.literal(true), digest: z.string().length(64) }).parse(req.body)
            .digest,
          m,
        );
      return verifyGap(id, m);
    });
    res.json(result ?? { saved: true });
  });
  a.get('/api/metrics', async (_req, res) => res.json(await metrics()));
  a.get('/api/meko', async (_req, res) =>
    res.json(
      await scoped(null, async (m) => {
        const d = await m.describe();
        const tools = await m.inventory();
        return {
          name: d.datapack_name,
          grant: d.grant,
          memories: d.memory_count,
          shared: d.collective_memory_count,
          tools,
          restFallbacks: [
            'artifact_put',
            'memory_promote',
            'knowledgebase_upload_document',
            'knowledgebase_document_status',
          ].filter((tool) => !tools.includes(tool)),
        };
      }),
    ),
  );
  a.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown API route' }));
  a.use(express.static('dist'));
  a.use((e: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const invalid = e instanceof z.ZodError || e instanceof SyntaxError;
    const status = e instanceof Fault ? e.status : invalid ? 400 : 500;
    const requestId = randomUUID();
    console.error(JSON.stringify({ requestId, status, kind: 'api_error' }));
    res
      .status(status)
      .json({ error: invalid ? 'Invalid request fields' : safeError(e), requestId });
  });
  return a;
}
