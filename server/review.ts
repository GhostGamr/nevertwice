import { z } from 'zod';
import { Fault, hash } from './config';
import { locked, tx } from './db';
import { ticket, type Ticket } from './store';
import { obj, stringField, type MemoryService, type Obj } from './meko';
export const reviewInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('approve') }),
  z.object({ action: z.literal('reject'), reason: z.string().trim().min(1).max(4000) }),
  z.object({
    action: z.literal('correct'),
    cause: z.string().trim().min(1).max(4000),
    fix: z.string().trim().min(1).max(4000),
    reason: z.string().trim().min(1).max(4000),
  }),
]);
export const promotionNotice =
  'Promotion is one-way. This exact memory moves out of private memory and becomes visible to everyone with access to the datapack.';
function writable(t: Ticket) {
  if (
    t.eval_run ||
    t.status !== 'resolved' ||
    !t.data.memoryId ||
    t.shared ||
    t.review === 'rejected'
  )
    throw new Fault(409, 'No editable private resolution for this ticket');
}
async function current(m: MemoryService, t: Ticket) {
  return stringField(
    await m.call('memory_get_by_id', t.agent!, String(t.data.conversation), {
      memory_id: t.data.memoryId,
    }),
    'memory',
    'text',
    'data',
  );
}
async function save(t: Ticket, review: string, shared: boolean, patch: Obj, detail: Obj) {
  await tx(async (c) => {
    await c.query('UPDATE tickets SET review=$2,shared=$3,data=data||$4::jsonb WHERE id=$1', [
      t.id,
      review,
      shared,
      patch,
    ]);
    await c.query('INSERT INTO decision_traces(ticket_id,stage,agent,detail) VALUES($1,$2,$3,$4)', [
      t.id,
      shared ? 'promoted' : review,
      'human',
      detail,
    ]);
  });
}
export async function review(id: string, input: z.infer<typeof reviewInput>, m: MemoryService) {
  return locked(id, async () => {
    const t = await ticket(id);
    writable(t);
    if (t.review !== 'pending') throw new Fault(409, 'Already reviewed');
    const agent = t.agent!,
      conv = String(t.data.conversation),
      mid = t.data.memoryId;
    if (input.action === 'reject') {
      const supported = await m.has('memory_delete_by_id');
      if (supported) await m.call('memory_delete_by_id', agent, conv, { memory_id: mid });
      await save(
        t,
        'rejected',
        false,
        {
          reviewReason: input.reason,
          deletion: supported ? 'deleted' : 'local exclusion; remote deletion unavailable',
        },
        { reason: input.reason, deleted: supported },
      );
      return;
    }
    const original = await current(m, t);
    if (original !== t.data.memoryText)
      throw new Fault(409, 'Private memory changed in Meko. Reconcile it before review.');
    const corrected = input.action === 'correct';
    const answer = corrected
      ? { ...obj(t.data.answer), cause: input.cause, fix: input.fix }
      : t.data.answer;
    let text = original + '\n\nHuman verification: approved';
    if (corrected) {
      const evidence = Array.isArray(t.data.evidence) ? obj(t.data.evidence[0]) : {};
      const config = Array.isArray(evidence.rows) ? obj(evidence.rows[0]) : {};
      text = [
        '# ' + t.title,
        'Ticket ' + id,
        'Agent ' + agent,
        'Symptom: ' + t.description,
        'Cause: ' + input.cause,
        'Fix: ' + input.fix,
        'Evidence: ' + JSON.stringify(t.data.evidence),
        'Region: ' + config.region,
        'Version: ' + config.version,
        'Human correction: ' + input.reason,
        'Original AI artifact SHA-256: ' + t.data.artifact,
      ].join('\n\n');
    }
    await m.call('memory_update', agent, conv, { memory_id: mid, text });
    await save(
      t,
      corrected ? 'corrected' : 'approved',
      false,
      { memoryText: text, answer, ...(corrected ? { reviewReason: input.reason } : {}) },
      { memoryId: mid, action: input.action, ...(corrected ? { correction: input } : {}) },
    );
  });
}
export async function preview(id: string, m: MemoryService) {
  const t = await ticket(id);
  writable(t);
  if (!['approved', 'corrected'].includes(t.review))
    throw new Fault(409, 'Verify this resolution before sharing');
  const text = await current(m, t);
  if (text !== t.data.memoryText)
    throw new Fault(409, 'The remote memory differs from the reviewed version');
  return {
    id: t.data.memoryId,
    text,
    digest: hash(id + '\n' + text),
    notice: promotionNotice,
    agent: t.agent,
    conversation: t.data.conversation,
  };
}
export async function promote(id: string, confirmed: boolean, digest: string, m: MemoryService) {
  if (confirmed !== true) throw new Fault(400, 'Explicit confirmation required');
  return locked(id, async () => {
    const p = await preview(id, m);
    if (digest !== p.digest) throw new Fault(409, 'Preview expired. Inspect the current memory.');
    const r = await m.call('memory_promote', p.agent!, String(p.conversation), {
      memory_ids: [p.id],
    });
    if (![r.inserted_ids, r.updated_ids].some((ids) => Array.isArray(ids) && ids.includes(p.id)))
      throw new Fault(409, 'Meko did not confirm promotion of this memory');
    const t = await ticket(id);
    await save(
      t,
      t.review,
      true,
      {},
      { memoryId: p.id, digest, transport: r.transport ?? 'Meko MCP' },
    );
  });
}
