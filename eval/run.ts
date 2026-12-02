import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { mkdirSync, writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import { z } from 'zod';
import { db, startDb, stopDb } from '../server/db';
import { Fault, required, safeError } from '../server/config';
import { Meko, type Obj } from '../server/meko';
import { runbooks, upload, waitIndexed } from '../server/knowledge';
import { gemini } from '../server/llm';
import { createTicket, ticket, usage } from '../server/store';
import {
  corroborated,
  processTicket,
  resolutionPrompt,
  resolutionSchema,
  routePrompt,
  routeSchema,
} from '../server/workflow';
import { sqlRead, type ReadName } from '../server/evidence';
import { dataset, type Example } from './dataset';
import {
  freeLimits,
  measuredFindings,
  passesRubric,
  projection,
  summarize,
  type Result,
} from './metrics';
async function baseline(arm: 'A' | 'B', item: Example, history: Obj[], id: string) {
  const agent = 'nt-eval-' + arm,
    query = item.subject + '\n' + item.description;
  const observe = (op: string) => (u: Parameters<typeof usage>[4]) =>
    usage(id, agent, 'llm', op, u);
  const route = await gemini.ask(
    'SPECIALIST',
    routeSchema,
    routePrompt,
    { ticket: query },
    observe('triage'),
  );
  const evidence = [];
  const names: ReadName[] = ['configuration', route.read, 'incidents'];
  if (['configuration', 'incidents'].includes(route.read))
    names.push(route.agent === 'payments' ? 'payments' : 'deliveries');
  for (const name of new Set(names)) {
    evidence.push(await sqlRead(name, item.account));
    await usage(id, agent, 'sql', 'sql_read');
  }
  const context = arm === 'B' ? [...runbooks(), ...history] : [];
  const answer = await gemini.ask(
    'SPECIALIST',
    resolutionSchema,
    resolutionPrompt,
    { query, evidence, context },
    observe('resolution'),
  );
  return { ...answer, resolved: answer.resolved && corroborated(answer.evidenceQuote, evidence) };
}
async function run() {
  console.log(
    JSON.stringify(
      { maximumForOneFullRun: projection, freeLifetimeAccountLimits: freeLimits },
      null,
      2,
    ),
  );
  if (process.argv[2] === 'plan' || !process.argv[2]) return;
  if (process.argv[2] !== 'run') throw new Fault(400, 'Use eval plan or eval run');
  const pack = required('MEKO_EVAL_DATAPACK_ID'),
    model = required('GEMINI_SPECIALIST_MODEL');
  required('MEKO_API_KEY');
  required('GEMINI_API_KEY');
  required('GEMINI_EVAL_MODEL');
  if (pack === required('MEKO_DATAPACK_ID'))
    throw new Fault(400, 'Use an isolated existing evaluation datapack');
  if (!process.stdin.isTTY) throw new Fault(400, 'Interactive budget confirmation required');
  const meko = new Meko(pack),
    runId = randomUUID(),
    history: Obj[] = [],
    results: Result[] = [];
  const file = 'eval/results/' + runId;
  let started = false;
  try {
    await startDb();
    const packInfo = await meko.describe();
    for (const key of ['memory_count', 'collective_memory_count', 'knowledge_count'])
      if (Number(packInfo[key]) !== 0 || packInfo[key] == null)
        throw new Fault(409, 'Evaluation requires an empty datapack with verified counts');
    const conversations = await meko.call('conversation_list', 'nt-eval-triage', runId, {
      limit: 1,
    });
    if (!Array.isArray(conversations.conversations) || conversations.conversations.length)
      throw new Fault(409, 'Evaluation requires verified empty conversation history');
    if ((await db().query('SELECT 1 FROM eval_runs WHERE datapack=$1', [pack])).rowCount)
      throw new Fault(409, 'Datapack already used in a recorded run');
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    let confirm: string;
    try {
      confirm = await rl.question(
        'Review remaining lifetime quota in Meko Settings > Usage and your project budget. Type RUN 84 to authorize these maximums and Gemini calls: ',
      );
    } finally {
      rl.close();
    }
    if (confirm.trim() !== 'RUN 84') {
      console.log('Evaluation cancelled');
      return;
    }
    await db().query("INSERT INTO eval_runs(id,model,datapack,status) VALUES($1,$2,$3,'running')", [
      runId,
      model,
      pack,
    ]);
    started = true;
    for (const b of runbooks()) {
      const key = await upload(meko, 'nt-eval-curator', runId, b.file, b.text);
      await waitIndexed(meko, 'nt-eval-curator', runId, key);
    }
    mkdirSync('eval/results', { recursive: true });
    for (const item of dataset)
      for (const arm of ['A', 'B', 'C'] as const) {
        const id = await createTicket(item.subject, item.description, item.account, runId);
        let answer: z.infer<typeof resolutionSchema>,
          reused = false;
        const start = performance.now();
        if (arm === 'C') {
          await processTicket(id, { pack, prefix: 'nt-eval-' });
          const t = await ticket(id);
          answer = resolutionSchema.parse(t.data.answer);
          reused = t.policy === 'REUSE';
        } else {
          answer = await baseline(arm, item, history, id);
          if (arm === 'B' && answer.resolved)
            history.push({ ticket: item.subject, cause: answer.cause, fix: answer.fix });
        }
        const latencyMs = performance.now() - start;
        const ledger = (await db().query('SELECT * FROM usage_ledger WHERE ticket_id=$1', [id]))
          .rows;
        const calls = ledger.filter((r) => r.kind === 'llm');
        const sum = (field: string) =>
          calls.every((r) => r[field] != null)
            ? calls.reduce((s, r) => s + Number(r[field]), 0)
            : null;
        const judge = await gemini.ask(
          'EVAL',
          z.object({ correct: z.boolean(), reason: z.string() }),
          'Grade the proposed resolution against the hidden reference. Require correct cause and safe fix for known issues. Require escalation without an invented diagnosis on novel issues. Ignore style.',
          { ticket: item.subject, reference: item.expected, answer },
          (u) => usage(id, 'nt-eval-judge', 'judge', 'judge', u),
        );
        const rubric = passesRubric(item, answer);
        const r: Result = {
          arm,
          caseId: item.id,
          cluster: item.cluster,
          occurrence: item.occurrence,
          correct: rubric && judge.correct,
          rubric,
          judge: judge.correct,
          judgeReason: judge.reason,
          input: sum('input_tokens'),
          output: sum('output_tokens'),
          total: sum('total_tokens'),
          llm: calls.length,
          sql: ledger.filter((r) => r.kind === 'sql').length,
          latencyMs,
          reused,
          resolved: answer.resolved,
          ticketId: id,
        };
        await db().query('INSERT INTO eval_results VALUES($1,$2,$3,$4)', [runId, arm, item.id, r]);
        results.push(r);
        writeFileSync(file + '.partial', JSON.stringify({ runId, model, results }, null, 2));
      }
    const summary = Object.fromEntries(
      ['A', 'B', 'C'].map((arm) => [arm, summarize(results.filter((r) => r.arm === arm))]),
    );
    writeFileSync(
      file + '.json',
      JSON.stringify(
        { runId, model, judgeModel: required('GEMINI_EVAL_MODEL'), summary, results },
        null,
        2,
      ),
    );
    await db().query("UPDATE eval_runs SET status='complete',completed_at=now() WHERE id=$1", [
      runId,
    ]);
    started = false;
    const path = 'docs/METRICS.md',
      doc = readFileSync(path, 'utf8'),
      findings = measuredFindings(runId, results);
    writeFileSync(
      path,
      doc.replace(/<!-- measured:start -->[\s\S]*?<!-- measured:end -->/, () =>
        ['<!-- measured:start -->', findings, '<!-- measured:end -->'].join('\n'),
      ),
    );
    unlinkSync(file + '.partial');
    console.log('Completed evaluation', file + '.json');
  } catch (e) {
    if (started) await db().query("UPDATE eval_runs SET status='interrupted' WHERE id=$1", [runId]);
    throw e;
  } finally {
    await meko.close();
    await stopDb();
  }
}
run().catch((e) => {
  console.error(safeError(e));
  process.exitCode = 1;
});
