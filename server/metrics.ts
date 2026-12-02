import { db } from './db';
import { freeLimits, rate, summarize, type Result } from '../eval/metrics';
export async function metrics() {
  const tickets = (
    await db().query(`SELECT status,agent,policy,review,shared,
    extract(epoch FROM finished_at-(SELECT min(at) FROM decision_traces d WHERE d.ticket_id=t.id AND d.stage='triage')) AS seconds,
    data->'used' AS used FROM tickets t WHERE eval_run IS NULL`)
  ).rows;
  const resolved = tickets.filter((t) => t.status === 'resolved');
  const measured = resolved.filter((t) => t.seconds != null);
  const reused = resolved.filter((t) => t.policy === 'REUSE').length;
  const counts = (
    await db().query(
      'SELECT agent,kind,operation,count(*)::int AS calls,sum(total_tokens)::int AS tokens FROM usage_ledger GROUP BY agent,kind,operation ORDER BY agent,kind,operation',
    )
  ).rows;
  const localUsage = Object.entries(freeLimits).map(([name, limit]) => ({
    name,
    limit,
    count: counts
      .filter(
        (c) =>
          c.kind === 'meko' &&
          c.operation === (name === 'searchable_turns' ? 'conversation_add_message' : name),
      )
      .reduce((n, r) => n + r.calls, 0),
  }));
  const agents = [...new Set(resolved.map((t) => String(t.agent)))].map((agent) => ({
    agent,
    resolved: resolved.filter((t) => t.agent === agent).length,
    shared: resolved.filter((t) => t.agent === agent && t.shared).length,
  }));
  const run = (
    await db().query(
      "SELECT id,model,completed_at FROM eval_runs WHERE status='complete' ORDER BY completed_at DESC LIMIT 1",
    )
  ).rows[0];
  let evaluation = null;
  if (run) {
    const results = (
      await db().query('SELECT result FROM eval_results WHERE run_id=$1', [run.id])
    ).rows.map((r) => r.result as Result);
    const arms = (['A', 'B', 'C'] as const).map((arm) => ({
      arm,
      ...summarize(results.filter((r) => r.arm === arm)),
    }));
    if (arms.every((a) => a.cases === 28)) {
      const [a, , c] = arms;
      evaluation = {
        run,
        arms,
        savings: {
          tokens: a.tokens === null || c.tokens === null ? null : a.tokens - c.tokens,
          llm: a.llm - c.llm,
          sql: a.sql - c.sql,
        },
        falseReuse: c.falseReuse,
      };
    }
  }
  return {
    resolved: resolved.length,
    repeat: resolved.filter(
      (t) =>
        Array.isArray(t.used) &&
        t.used.some((h: { text?: string }) => /Ticket [0-9a-f-]{36}/i.test(h.text ?? '')),
    ).length,
    reuse: rate(reused, resolved.length),
    seconds: rate(
      measured.reduce((n, t) => n + Number(t.seconds), 0),
      measured.length,
    ),
    verified: resolved.filter((t) => ['approved', 'corrected'].includes(t.review)).length,
    closed: (await db().query("SELECT count(*)::int AS n FROM knowledge_gaps WHERE state='closed'"))
      .rows[0].n,
    agents,
    localUsage,
    evaluation,
  };
}
