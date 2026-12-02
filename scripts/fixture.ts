// Record wire shapes only. Unknown keys, literal strings and identity values are discarded.
const allowed = new Set([
  'results',
  'data',
  'id',
  'memory_id',
  'memory',
  'text',
  'score',
  'raw_similarity_score',
  'results',
  'conversation',
  'knowledge_base',
  'hits',
  'content',
  'chunk_text',
  'agent_id',
  'match_quality',
  'source_status',
  'status',
  'count',
  'deleted_count',
  'message',
  'error',
  'detail',
  'code',
]);
export function safeShape(value: unknown): unknown {
  if (value === null) return null;
  if (Array.isArray(value)) return value.length ? [safeShape(value[0])] : [];
  if (typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => allowed.has(k))
        .map(([k, v]) => [k, safeShape(v)]),
    );
  return typeof value;
}
