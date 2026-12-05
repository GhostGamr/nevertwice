import { randomUUID } from 'node:crypto';
import { db, locked, tx } from './db';
import { Fault } from './config';
import type { Obj } from './meko';
import type { Observation } from './llm';
export type Ticket = {
  id: string;
  title: string;
  description: string;
  customer_id: string;
  agent: string | null;
  status: string;
  policy: string | null;
  review: string;
  shared: boolean;
  eval_run: string | null;
  data: Obj;
  labels: string[];
  deadline: string | null;
};
export async function ticket(id: string): Promise<Ticket> {
  const row = (await db().query('SELECT * FROM tickets WHERE id=$1', [id])).rows[0];
  if (!row) throw new Fault(404, 'Ticket not found');
  return row;
}
export async function createTicket(
  title: string,
  description: string,
  customer: string,
  run: string | null = null,
  metadata: { labels: string[]; deadline: string | null } = { labels: [], deadline: null },
) {
  const id = randomUUID();
  await tx(async (c) => {
    await c.query(
      'INSERT INTO tickets(id,title,description,customer_id,eval_run,labels,deadline) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [id, title, description, customer, run, metadata.labels, metadata.deadline],
    );
    await c.query(
      "INSERT INTO decision_traces(ticket_id,stage,agent,detail) VALUES($1,'queued','desk','{}')",
      [id],
    );
  });
  return id;
}
export async function event(
  id: string,
  stage: string,
  agent: string,
  detail: Obj = {},
  patch: Obj = {},
  status?: string,
) {
  await tx(async (c) => {
    await c.query('INSERT INTO decision_traces(ticket_id,stage,agent,detail) VALUES($1,$2,$3,$4)', [
      id,
      stage,
      agent,
      detail,
    ]);
    await c.query(
      `UPDATE tickets SET data=data||$2::jsonb,status=coalesce($3,status),agent=coalesce($4,agent),policy=coalesce($5,policy),
      finished_at=CASE WHEN $3 IN ('resolved','escalated') THEN now() ELSE finished_at END WHERE id=$1`,
      [id, patch, status ?? null, patch.assigned ?? null, patch.policy ?? null],
    );
  });
}
export async function usage(
  id: string | null,
  agent: string,
  kind: string,
  operation: string,
  u?: Observation,
) {
  await db().query(
    'INSERT INTO usage_ledger(ticket_id,agent,kind,operation,model,input_tokens,output_tokens,total_tokens) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
    [id, agent, kind, operation, u?.model, u?.input, u?.output, u?.total],
  );
}
export const traces = async (id: string, after = 0) =>
  (
    await db().query('SELECT * FROM decision_traces WHERE ticket_id=$1 AND id>$2 ORDER BY id', [
      id,
      after,
    ])
  ).rows;

export async function addTicketComment(
  id: string,
  visibility: 'internal' | 'customer',
  body: string,
  resolve = false,
) {
  return tx(async (c) => {
    const current = (
      await c.query('SELECT status,eval_run FROM tickets WHERE id=$1 FOR UPDATE', [id])
    ).rows[0];
    if (!current) throw new Fault(404, 'Ticket not found');
    if (current.eval_run)
      throw new Fault(409, 'Evaluation tickets cannot be changed by an operator');
    if (resolve && (visibility !== 'customer' || current.status !== 'escalated')) {
      throw new Fault(409, 'Send a customer reply to resolve an escalated ticket');
    }
    const commentId = randomUUID();
    await c.query(
      'INSERT INTO ticket_comments(id,ticket_id,author,visibility,body) VALUES($1,$2,$3,$4,$5)',
      [commentId, id, 'human', visibility, body],
    );
    const stage = resolve
      ? 'human_resolved'
      : visibility === 'customer'
        ? 'customer_reply'
        : 'human_note';
    await c.query('INSERT INTO decision_traces(ticket_id,stage,agent,detail) VALUES($1,$2,$3,$4)', [
      id,
      stage,
      'human',
      { commentId, visibility, body },
    ]);
    await c.query(
      "UPDATE tickets SET status=CASE WHEN $2 THEN 'resolved' ELSE status END, data=CASE WHEN $2 THEN data||jsonb_build_object('humanResolution',true) ELSE data END, finished_at=CASE WHEN $2 THEN now() ELSE finished_at END WHERE id=$1",
      [id, resolve],
    );
    return { id: commentId, stage };
  });
}

// Use the same per-ticket lock as diagnosis and promotion so a board move cannot
// interleave with a remote write. The row lock also serializes customer replies.
export async function moveTicket(
  id: string,
  expected: string,
  target: 'queued' | 'in_progress' | 'escalated' | 'resolved',
) {
  return locked(id, () =>
    tx(async (c) => {
      const current = (
        await c.query('SELECT status,eval_run FROM tickets WHERE id=$1 FOR UPDATE', [id])
      ).rows[0];
      if (!current) throw new Fault(404, 'Ticket not found');
      if (current.eval_run) throw new Fault(409, 'Evaluation tickets cannot be moved');
      if (current.status !== expected)
        throw new Fault(409, 'This ticket changed. Check its current column and try again.');
      if (current.status === 'needs_reconciliation' || current.status === 'processing')
        throw new Fault(
          409,
          'Finish the active run or reconcile its Meko writes before moving this ticket.',
        );
      if (current.status !== target) {
        await c.query(
          `UPDATE tickets SET status=$2, finished_at=CASE WHEN $2 IN ('resolved','escalated') THEN now() ELSE NULL END,
         data=(data - 'humanResolution') || CASE WHEN $2='resolved' THEN '{"humanResolution":true}'::jsonb ELSE '{}'::jsonb END WHERE id=$1`,
          [id, target],
        );
        await c.query(
          "INSERT INTO decision_traces(ticket_id,stage,agent,detail) VALUES($1,'board_move','human',$2)",
          [id, { from: current.status, to: target }],
        );
      }
      return { id, status: target };
    }),
  );
}

export async function updateTicketOrganization(
  id: string,
  metadata: { labels: string[]; deadline: string | null },
) {
  return tx(async (client) => {
    const result = await client.query(
      'UPDATE tickets SET labels=$2, deadline=$3 WHERE id=$1 AND eval_run IS NULL RETURNING id',
      [id, metadata.labels, metadata.deadline],
    );
    if (!result.rowCount) throw new Fault(404, 'Ticket not found');
    await client.query(
      "INSERT INTO decision_traces(ticket_id,stage,agent,detail) VALUES($1,'organization_updated','human',$2)",
      [id, metadata],
    );
  });
}
