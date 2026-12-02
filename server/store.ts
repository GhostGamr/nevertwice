import { randomUUID } from 'node:crypto';
import { db, tx } from './db';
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
) {
  const id = randomUUID();
  await tx(async (c) => {
    await c.query(
      'INSERT INTO tickets(id,title,description,customer_id,eval_run) VALUES($1,$2,$3,$4,$5)',
      [id, title, description, customer, run],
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
    if (current.eval_run) throw new Fault(409, 'Evaluation tickets cannot be changed by an operator');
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
    await c.query(
      'INSERT INTO decision_traces(ticket_id,stage,agent,detail) VALUES($1,$2,$3,$4)',
      [id, stage, 'human', { commentId, visibility, body }],
    );
    await c.query(
      "UPDATE tickets SET status=CASE WHEN $2 THEN 'resolved' ELSE status END, data=CASE WHEN $2 THEN data||jsonb_build_object('humanResolution',true) ELSE data END, finished_at=CASE WHEN $2 THEN now() ELSE finished_at END WHERE id=$1",
      [id, resolve],
    );
    return { id: commentId, stage };
  });
}
