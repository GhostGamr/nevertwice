import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db, locked } from './db';
import { Fault, hash, safeError } from './config';
import {
  Meko,
  parseSearch,
  memoryID,
  stringField,
  obj,
  type MemoryService,
  type Hit,
  type Obj,
} from './meko';
import { gemini, type Reasoner, type Observer } from './llm';
import { sqlRead, type ReadName } from './evidence';
import { ticket, event, traces, usage } from './store';
export const policy = (score: number | null) =>
  score !== null && score >= 0.75 ? 'REUSE' : score !== null && score >= 0.5 ? 'AUGMENT' : 'SOLVE';
export const routeSchema = z.object({
  agent: z.enum(['payments', 'platform']),
  category: z.string(),
  read: z.enum(['payments', 'deliveries', 'incidents', 'configuration']),
  runbookQuery: z.string(),
});
export const resolutionSchema = z.object({
  resolved: z.boolean(),
  cause: z.string(),
  fix: z.string(),
  evidenceQuote: z.string(),
  rationale: z.string(),
  usedIds: z.array(z.string()),
});
export const applicabilitySchema = z.object({
  applies: z.boolean(),
  evidenceQuote: z.string(),
  reason: z.string(),
});
type Evidence = Awaited<ReturnType<typeof sqlRead>>[];
export function corroborated(quote: string, evidence: { rows: Record<string, unknown>[] }[]) {
  const claimed = quote.trim().toLowerCase();
  return (
    claimed.length >= 2 &&
    evidence.some((e) =>
      e.rows.some((r) =>
        Object.values(r).some(
          (v) => {
            if (typeof v === 'number' || typeof v === 'boolean') return String(v) === claimed;
            return typeof v === 'string' && v.toLowerCase().includes(claimed);
          },
        ),
      ),
    )
  );
}
export const resolutionPrompt =
  'Solve the issue yourself whenever current SQL evidence supports a clear, safe customer-facing answer. A support issue can be resolved by explaining a confirmed normal process, expected settlement date, or safe next step even when no backend change is needed. Put the actual customer response and any proposed remediation in fix. Set resolved=true when the evidence explains the symptom and this response addresses it. Escalate only when evidence is missing, conflicting, does not explain the symptom, or a decision or risky action needs human authorization. evidenceQuote MUST be exactly one distinctive scalar value copied from current SQL evidence (for example, a response code or version); do not combine field names and multiple values. Identify only retrieved item IDs actually used. Never claim to have performed a fix, sent a payment, issued a refund, or changed configuration.';
export const routePrompt =
  'Classify this Acme Pay issue. Assign payments for checkout, charges, refunds or payment failures; platform for webhooks, API, tiers or infrastructure. Choose the most informative named SQL read and a concise runbook query.';
export async function rankHits(hits: Hit[], run: string | null) {
  // A local review may invalidate a previously indexed copy. Local rows only label remote hits.
  const reviews = (
    await db().query(
      `SELECT id::text,review,shared,agent,data->>'memoryId' AS mid,data->>'memoryText' AS body
    FROM tickets WHERE data ? 'memoryId' AND eval_run IS NOT DISTINCT FROM $1::uuid`,
      [run],
    )
  ).rows;
  return hits
    .map((h) => {
      const origin = h.text.match(/(?:^|\n)Ticket ([a-f0-9-]{36})(?:\n|$)/i)?.[1];
      const row = reviews.find((r) => r.mid === h.id || r.id === origin);
      const stale =
        row &&
        (row.review === 'rejected' || (row.review === 'corrected' && !h.text.includes(row.body)));
      return {
        ...h,
        agent: h.agent ?? row?.agent ?? null,
        originTicketId: row?.id ?? null,
        sharedAtSearch: !!row?.shared && h.source === 'knowledge_base',
        verified: !!row && ['approved', 'corrected'].includes(row.review) && !stale,
        excluded: !!stale,
      };
    })
    .sort(
      (a, b) =>
        Number(a.excluded) - Number(b.excluded) ||
        band(b.score) - band(a.score) ||
        Number(b.verified) - Number(a.verified) ||
        (b.score ?? 0) - (a.score ?? 0),
    );
}
const band = (s: number | null) => (s !== null && s >= 0.75 ? 2 : s !== null && s >= 0.5 ? 1 : 0);
export const scopedMeko = (id: string | null, pack?: string) =>
  new Meko(pack, async (name, agent) => usage(id, agent, 'meko', name));
export function canProcessTicket(t: { status: string; data: Obj }) {
  return ['queued', 'in_progress', 'blocked', 'failed', 'escalated'].includes(t.status) &&
    !t.data.learningStarted && !t.data.artifact && !t.data.memoryId;
}
export async function processTicket(
  id: string,
  options: { service?: MemoryService; llm?: Reasoner; pack?: string; prefix?: string } = {},
) {
  return locked(id, async () => {
    const t = await ticket(id);
    if (!canProcessTicket(t))
      throw new Fault(409, 'A specialist cannot restart this ticket in its current state');
    const m = options.service ?? scopedMeko(id, options.pack),
      llm = options.llm ?? gemini;
    const prefix = options.prefix ?? 'nt-',
      triage = prefix + 'triage';
    let agent = triage,
      conv = id,
      remoteWrites = false;
    const call = (name: string, args: Obj = {}, as = agent) => m.call(name, as, conv, args);
    const record = (stage: string, detail: Obj = {}, patch: Obj = {}, status?: string) =>
      event(id, stage, agent, detail, patch, status);
    const observe =
      (operation: string): Observer =>
      async (u) => {
        await usage(id, agent, 'llm', operation, u);
        if (u.input === null || u.output === null || u.total === null) return;
        if (!(await m.has('track_token_usage'))) {
          await record('token_tracking_fallback', { source: 'Postgres usage ledger', operation });
          return;
        }
        await call('track_token_usage', {
          name: operation,
          model: u.model,
          input_tokens: u.input,
          output_tokens: u.output,
          total_tokens: u.total,
        });
      };
    try {
      if (t.status === 'escalated') {
        await record('retry_requested', { reason: 'Operator requested a fresh diagnosis' });
      }
      await record('triage', { title: t.title }, { error: null }, 'processing');
      if (!options.llm && (!process.env.GEMINI_API_KEY || !process.env.GEMINI_SPECIALIST_MODEL))
        throw new Fault(503, 'Configure GEMINI_API_KEY and GEMINI_SPECIALIST_MODEL');
      const created = await call('conversation_create', { session_id: id, title: t.title });
      conv = stringField(created, 'id', 'conversation_id');
      const query = t.title + '\n' + t.description;
      const route = await llm.ask(
        'SPECIALIST',
        routeSchema,
        routePrompt,
        { ticket: query },
        observe('triage'),
      );
      await record('assigned', route, {
        assigned: prefix + route.agent,
        conversation: conv,
        triage,
      });
      const search = parseSearch(await call('context_search', { query, limit: 5 }));
      // Confirm unavailable private-memory and KB buckets with Meko's single-source tools.
      for (const [source, tool] of [
        ['memory', 'memory_search'],
        ['knowledge_base', 'knowledgebase_search'],
      ]) {
        if (!/error|fail|unavailable/i.test(search.status[source]) || !(await m.has(tool)))
          continue;
        const reply = await call(tool, { query, limit: 5 });
        if (!Array.isArray(reply.results))
          throw new Fault(502, 'Unrecognized single-source search response');
        const recovered = parseSearch({ results: { [source]: reply.results } });
        search.hits = search.hits.filter((h) => h.source !== source).concat(recovered.hits);
        search.status[source] = 'searched via ' + tool;
      }
      if (Object.values(search.status).every((v) => /error|fail|unavailable/i.test(v)))
        throw new Fault(503, 'Meko search sources are unavailable');
      const sorted = await rankHits(search.hits, t.eval_run);
      const eligible = sorted.filter(
        (h) => !h.excluded && !/error|fail|unavailable/i.test(search.status[h.source]),
      );
      const top = eligible[0],
        initial = policy(top?.score ?? null);
      await record('search', {
        query,
        quality: search.quality,
        sources: search.status,
        items: sorted,
      });
      agent = prefix + route.agent;
      let mode = initial;
      await record('policy', {
        attempt: initial,
        score: top?.score ?? null,
        priorAgent: top?.agent ?? null,
      });
      const evidence: Evidence = [];
      async function read(name: ReadName) {
        if (evidence.some((r) => r.name === name)) return;
        const result = await sqlRead(name, t.customer_id);
        evidence.push(result);
        await usage(id, agent, 'sql', 'sql_read');
        await record('sql_read', result);
      }
      await read('configuration');
      await read(route.read);
      let reusedAnswer: z.infer<typeof resolutionSchema> | undefined;
      if (mode === 'REUSE' && top) {
        const fetched = parseSearch(await call('context_search', { query, limit: 5 }));
        const recall = (await rankHits(fetched.hits, t.eval_run)).find(
          (h) =>
            !h.excluded &&
            h.id === top.id &&
            h.source === top.source &&
            !/error|fail|unavailable/i.test(fetched.status[h.source]),
        );
        await record('specialist_retrieval', {
          id: top.id,
          found: !!recall,
          priorAgent: recall?.agent ?? null,
          sources: fetched.status,
        });
        const cause = recall?.text.match(/(?:^|\n)Cause: ([\s\S]*?)(?=\n\nFix: )/i)?.[1]?.trim();
        const fix = recall?.text.match(/(?:^|\n)Fix: ([\s\S]*?)(?=\n\nEvidence: )/i)?.[1]?.trim();
        const check = await llm.ask(
          'SPECIALIST',
          applicabilitySchema,
          'Does the specific retrieved fix apply to the current symptom, region, version and SQL evidence? Require a previous solution and quote a distinctive current database value verbatim. Reject conflicting or incomplete matches.',
          { query, prior: top, evidence },
          observe('applicability'),
        );
        const accepted =
          !!cause && !!fix && check.applies && corroborated(check.evidenceQuote, evidence);
        await record('applicability', { ...check, accepted, id: top.id });
        if (accepted)
          reusedAnswer = {
            resolved: true,
            cause: cause!,
            fix: fix!,
            rationale: check.reason,
            evidenceQuote: check.evidenceQuote,
            usedIds: [top.id],
          };
        else mode = 'SOLVE';
      }
      let supporting = mode === 'SOLVE' ? [] : eligible.slice(0, mode === 'REUSE' ? 1 : 4);
      if (mode !== 'REUSE') {
        await read('incidents');
        if (route.read === 'configuration' || route.read === 'incidents')
          await read(route.agent === 'payments' ? 'payments' : 'deliveries');
        const books = await call('knowledgebase_search', { query: route.runbookQuery, limit: 3 });
        const bookRows = books.results ?? books.hits;
        if (!Array.isArray(bookRows))
          throw new Fault(502, 'Unrecognized knowledge-base search response');
        const kb = parseSearch({ results: { knowledge_base: bookRows } }).hits;
        const ranked = await rankHits(kb, t.eval_run);
        supporting = [...supporting, ...ranked.filter((h) => !h.excluded)];
        await record('get_runbook', { query: route.runbookQuery, items: ranked });
      }
      const answer =
        reusedAnswer ??
        (await llm.ask(
          'SPECIALIST',
          resolutionSchema,
          resolutionPrompt,
          { query, mode, evidence, context: supporting },
          observe('resolution'),
        ));
      const used = supporting.filter((h) => h.id && answer.usedIds.includes(h.id));
      if (mode === 'REUSE' && !used.some((h) => h.id === top?.id)) mode = 'SOLVE';
      const resolved = answer.resolved && corroborated(answer.evidenceQuote, evidence);
      await record(
        'diagnosis',
        {
          ...answer,
          resolved,
          used,
          rejected: [...sorted, ...supporting]
            .filter((h) => !used.some((u) => u.source === h.source && u.id === h.id))
            .map((h) => h.id),
        },
        {
          answer: { ...answer, resolved },
          policy: mode,
          evidence,
          used,
          searchQuality: search.quality,
        },
      );
      const kbHits = eligible.filter((h) => h.source === 'knowledge_base');
      const kbScores = kbHits.map((h) => h.score).filter((n): n is number => n !== null);
      if (
        !t.eval_run &&
        (!kbHits.length || kbScores.length > 0) &&
        !/fail|error|unavailable/i.test(search.status.knowledge_base) &&
        Math.max(0, ...kbScores) < 0.75
      ) {
        await db().query(
          'INSERT INTO knowledge_gaps(id,ticket_id,query,before_score,source) VALUES($1,$2,$3,$4,$5) ON CONFLICT(ticket_id) DO NOTHING',
          [randomUUID(), id, query, Math.max(0, ...kbScores), 'Ticket search trace'],
        );
        await record('knowledge_gap', {
          source: 'knowledge_base',
          bestScore: Math.max(0, ...kbScores),
        });
      }
      if (!resolved) {
        await record('escalated', { reason: answer.rationale }, {}, 'escalated');
        return;
      }
      await record('learning', {}, { learningStarted: true });
      remoteWrites = true;
      const config = obj(evidence[0].rows[0]);
      const body = [
        '# ' + t.title,
        'Ticket ' + id,
        'Agent ' + agent,
        'Symptom: ' + query,
        'Cause: ' + answer.cause,
        'Fix: ' + answer.fix,
        'Evidence: ' + answer.evidenceQuote,
        'Version: ' + config.version,
        'Region: ' + config.region,
        'Decision: ' + answer.rationale,
      ].join('\n\n');
      const artifact = await call('artifact_put', {
        filename: id + '.md',
        content_base64: Buffer.from(body).toString('base64'),
        content_type: 'text/markdown',
      });
      const digest = stringField(artifact, 'content_hash');
      if (digest !== hash(body)) throw new Fault(502, 'Artifact hash mismatch');
      const memoryText = body + '\n\nResolution artifact SHA-256: ' + digest;
      await record(
        'artifact',
        { hash: digest, transport: artifact.transport ?? 'Meko MCP' },
        { artifact: digest },
      );
      const mid = memoryID(await call('memory_add', { text: memoryText }));
      await record('memory_added', { id: mid }, { memoryId: mid, memoryText });
      const trace = await traces(id);
      await call(
        'conversation_add_message',
        {
          input: query,
          output: memoryText,
          reasoning: answer.rationale,
          seed: id,
          metadata: JSON.stringify({ policy: mode, trace }),
        },
        triage,
      );
      await record(
        'resolved',
        { policy: mode, previousAgent: used[0]?.agent ?? null },
        {},
        'resolved',
      );
    } catch (e) {
      const status = remoteWrites
        ? 'needs_reconciliation'
        : e instanceof Fault && e.status === 503
          ? 'blocked'
          : 'failed';
      await record(status, { message: safeError(e) }, { error: safeError(e) }, status);
      throw e;
    } finally {
      if (m instanceof Meko && !options.service) await m.close();
    }
  });
}

// A crash releases the session lock. An active worker in another process retains it.
export async function recoverInterrupted() {
  const rows = (
    await db().query("SELECT id FROM tickets WHERE status='processing' AND eval_run IS NULL")
  ).rows;
  for (const row of rows) {
    try {
      await locked(row.id, async () => {
        const t = await ticket(row.id);
        if (t.status !== 'processing') return;
        const status =
          t.data.learningStarted || t.data.artifact || t.data.memoryId
            ? 'needs_reconciliation'
            : 'blocked';
        const reason =
          status === 'blocked'
            ? 'Worker interrupted before durable learning. Retry processing.'
            : 'Worker interrupted during durable learning. Inspect the remote records before retrying.';
        await event(
          t.id,
          status,
          t.agent ?? 'nt-triage',
          { message: reason },
          { error: reason },
          status,
        );
      });
    } catch (e) {
      if (!(e instanceof Fault) || e.status !== 409) throw e;
    }
  }
}
