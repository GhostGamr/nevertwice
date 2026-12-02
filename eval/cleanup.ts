import { createInterface } from 'node:readline/promises';
import { z } from 'zod';
import { db, startDb, stopDb } from '../server/db';
import { required, Fault, safeError } from '../server/config';
import { Meko } from '../server/meko';
async function cleanup() {
  const run = z.uuid().parse(process.argv[2]),
    agent = z.enum(['nt-eval-payments', 'nt-eval-platform']).parse(process.argv[3]);
  const pack = required('MEKO_EVAL_DATAPACK_ID');
  if (pack === required('MEKO_DATAPACK_ID') || !process.stdin.isTTY)
    throw new Fault(
      400,
      'Interactive confirmation and an isolated evaluation datapack are required',
    );
  const m = new Meko(pack);
  try {
    await startDb();
    const rows = (
      await db().query(
        "SELECT t.id,t.data FROM tickets t JOIN eval_runs r ON t.eval_run=r.id WHERE r.id=$1 AND r.datapack=$2 AND t.agent=$3 AND t.data ? 'memoryId' AND NOT(t.data ? 'evalMemoryRemoved') ORDER BY t.id",
        [run, pack, agent],
      )
    ).rows;
    console.log(
      JSON.stringify(
        rows.map((r) => ({ agent, memoryId: r.data.memoryId, text: r.data.memoryText })),
        null,
        2,
      ),
    );
    if (!rows.length) return;
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      if (
        (await rl.question('Type DELETE ' + agent + ' to delete exactly these memories: ')) !==
        'DELETE ' + agent
      )
        return;
    } finally {
      rl.close();
    }
    for (const r of rows) {
      await m.call('memory_delete_by_id', agent, r.data.conversation, {
        memory_id: r.data.memoryId,
      });
      await db().query('UPDATE tickets SET data=data||$2::jsonb WHERE id=$1', [
        r.id,
        { evalMemoryRemoved: true },
      ]);
    }
  } finally {
    await m.close();
    await stopDb();
  }
}
cleanup().catch((e) => {
  console.error(safeError(e));
  process.exitCode = 1;
});
