import { tx } from './db';
import { Fault } from './config';

// The model can select a named, parameterized read. It never supplies SQL syntax.
export const reads = {
  configuration:
    'SELECT c.region,d.version,d.change_note FROM customers c JOIN deploys d ON d.customer_id=c.id WHERE c.id=$1 ORDER BY d.id LIMIT 20',
  incidents:
    'SELECT observation, observed_at FROM incidents WHERE customer_id=$1 ORDER BY id LIMIT 20',
  payments:
    'SELECT o.id AS order_id,o.amount_cents,o.currency,p.method,p.status,p.response_code,p.idempotency_key,p.created_at FROM orders o JOIN payment_attempts p ON p.order_id=o.id WHERE o.customer_id=$1 ORDER BY p.created_at LIMIT 20',
  deliveries:
    'SELECT response_code, signature_version, receiver_version FROM webhook_deliveries WHERE customer_id=$1 ORDER BY id LIMIT 20',
} as const;
export type ReadName = keyof typeof reads;
export async function sqlRead(name: string, account: string) {
  if (!Object.hasOwn(reads, name)) throw new Fault(400, 'Unknown read-only evidence query');
  const sql = reads[name as ReadName];
  return tx(async (c) => {
    await c.query('SET TRANSACTION READ ONLY');
    await c.query("SET LOCAL statement_timeout='1500ms'");
    return { name, sql, account, rows: (await c.query(sql, [account])).rows };
  });
}
