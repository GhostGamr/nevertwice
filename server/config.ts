import 'dotenv/config';
import { createHash } from 'node:crypto';

export const env = process.env;
export const dbMode = env.AMP_DATABASE_URL ? 'Meko AMP' : 'Local/development Postgres';
export const missing = (keys: string[]) => keys.filter((k) => !env[k]?.trim());
export function required(key: string) {
  if (!env[key]?.trim()) throw new Fault(503, 'Configure ' + key);
  return env[key]!.trim();
}
export class Fault extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export const hash = (text: string) => createHash('sha256').update(text).digest('hex');
export function safeError(error: unknown) {
  if (error instanceof Fault) return error.message;
  // Provider and database exceptions can contain headers, URLs or raw queries.
  return 'Operation failed. Inspect service configuration and the last recorded stage.';
}
export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
