import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db, locked } from './db';
import { Fault, hash } from './config';
import { indexState, upload } from './knowledge';
import { MekoError, obj, parseSearch, type MemoryService, type Obj } from './meko';
import { type Reasoner, gemini } from './llm';
import { ticket, usage, event } from './store';
const agent = 'nt-curator';
export function entriesWith(value: unknown, field: string): Obj[] {
  if (Array.isArray(value)) return value.flatMap((x) => entriesWith(x, field));
  const rec = obj(value);
  return [
    ...(typeof rec[field] === 'string' ? [rec] : []),
    ...Object.values(rec)
      .filter((v) => v && typeof v === 'object')
      .flatMap((v) => entriesWith(v, field)),
  ];
}
export async function inspectLearning(m: MemoryService) {
  const conv = randomUUID(),
    fallback = 'Ticket search trace fallback';
  try {
    for (const name of ['selflearning_status', 'selflearning_shortfalls', 'selflearning_verify'])
      if (!(await m.has(name))) return { source: fallback, reason: name + ' unavailable' };
    const status = await m.call('selflearning_status', agent, conv, {});
    const shortfalls: Obj[] = [];
    for (const todo of entriesWith(status, 'todo_id')) {
      shortfalls.push(
        await m.call('selflearning_shortfalls', agent, conv, { todo_id: todo.todo_id, page: 1 }),
      );
    }
    for (const row of entriesWith(shortfalls, 'log_id')) {
      if (typeof row.query === 'string')
        await db().query(
          "UPDATE knowledge_gaps SET log_id=$1,source='Meko self-learning' WHERE query=$2 AND state='open'",
          [row.log_id, row.query],
        );
    }
    return { source: 'Meko self-learning', status, shortfalls };
  } catch (e) {
    if (
      e instanceof MekoError &&
      ['FORBIDDEN', 'INSUFFICIENT_SCOPE', 'NOT_FOUND'].includes(e.code.toUpperCase())
    )
      return { source: fallback, reason: e.code };
    throw e;
  }
}
async function gap(id: string) {
  const row = (await db().query('SELECT * FROM knowledge_gaps WHERE id=$1', [id])).rows[0];
  if (!row) throw new Fault(404, 'Knowledge gap not found');
  return row;
}
export async function draftGap(id: string, m: MemoryService, llm: Reasoner = gemini) {
  return locked(id, async () => {
    const g = await gap(id);
    if (!['open', 'draft'].includes(g.state)) throw new Fault(409, 'Document already submitted');
    const t = await ticket(g.ticket_id);
    if (t.review === 'rejected' || t.status !== 'resolved')
      throw new Fault(409, 'A supported resolution is required for a draft');
    const draft = await llm.ask(
      'CURATOR',
      z.object({ markdown: z.string() }),
      'Write a concise Markdown support runbook. Include scope, symptoms, version/region, verification steps, remediation and escalation. Ground each factual claim in supplied evidence. Return the document for human approval.',
      { query: g.query, resolution: t.data.answer, evidence: t.data.evidence },
      async (u) => {
        await usage(t.id, agent, 'llm', 'draft', u);
        if (
          u.total !== null &&
          u.input !== null &&
          u.output !== null &&
          (await m.has('track_token_usage'))
        )
          await m.call('track_token_usage', agent, String(t.data.conversation), {
            name: 'curator draft',
            model: u.model,
            input_tokens: u.input,
            output_tokens: u.output,
            total_tokens: u.total,
          });
      },
    );
    if (!draft.markdown.trim()) throw new Fault(502, 'Empty runbook draft');
    await db().query("UPDATE knowledge_gaps SET draft=$2,state='draft' WHERE id=$1", [
      id,
      draft.markdown,
    ]);
    await event(t.id, 'runbook_drafted', agent, { gap: id });
  });
}
export async function approveGap(id: string, digest: string, m: MemoryService) {
  return locked(id, async () => {
    const g = await gap(id);
    if (g.state !== 'draft' || hash(g.draft) !== digest)
      throw new Fault(409, 'Review the current draft before ingestion');
    const t = await ticket(g.ticket_id);
    if (t.review === 'rejected') throw new Fault(409, 'Resolution has been rejected');
    const key = await upload(
      m,
      agent,
      String(t.data.conversation),
      'runbook-' + id + '.md',
      g.draft,
    );
    await db().query("UPDATE knowledge_gaps SET state='indexing',document_key=$2 WHERE id=$1", [
      id,
      key,
    ]);
    await event(t.id, 'ingestion_approved', 'human', { gap: id, digest });
  });
}
export async function verifyGap(id: string, m: MemoryService) {
  return locked(id, async () => {
    const g = await gap(id);
    if (!['indexing', 'indexed', 'no_improvement'].includes(g.state))
      throw new Fault(409, 'No indexed draft available to verify');
    const t = await ticket(g.ticket_id),
      conv = String(t.data.conversation);
    const state = await indexState(m, agent, conv, g.document_key);
    if (state !== 'completed') {
      if (['failed', 'abandoned', 'oversized'].includes(state))
        await db().query("UPDATE knowledge_gaps SET state='draft',report=$2 WHERE id=$1", [
          id,
          { indexing: state },
        ]);
      return { state };
    }
    let native: Obj | null = null;
    if (g.log_id && (await m.has('selflearning_verify')))
      native = await m.call('selflearning_verify', agent, conv, { log_id: g.log_id });
    const search = parseSearch(
      await m.call('context_search', agent, conv, {
        query: g.query,
        force_source: 'knowledge_base',
        limit: 5,
      }),
    );
    if (/unavailable|error|fail/i.test(search.status.knowledge_base))
      throw new Fault(502, 'Knowledge source did not complete');
    const scores = search.hits.map((h) => h.score).filter((v): v is number => v !== null);
    const after = search.hits.length && !scores.length ? null : Math.max(0, ...scores);
    const improved = after !== null && after > g.before_score;
    const report = {
      source: native
        ? 'Meko self-learning and KB replay'
        : 'Ticket search trace fallback · KB replay',
      native,
      before: g.before_score,
      after,
      items: search.hits,
    };
    await db().query('UPDATE knowledge_gaps SET state=$2,after_score=$3,report=$4 WHERE id=$1', [
      id,
      improved ? 'closed' : 'no_improvement',
      after,
      report,
    ]);
    await event(t.id, 'retrieval_verified', agent, { gap: id, ...report });
    return report;
  });
}
