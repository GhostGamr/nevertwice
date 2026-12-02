import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import Ajv from 'ajv';
import { Fault, required } from './config';

export type Obj = Record<string, unknown>;
export const obj = (v: unknown): Obj =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
export function stringField(o: Obj, ...names: string[]) {
  for (const k of names) if (typeof o[k] === 'string' && o[k]) return String(o[k]);
  throw new Fault(502, 'Unexpected Meko response. Missing ' + names.join(' or '));
}
export interface MemoryService {
  call(name: string, agent: string, conv: string, args?: Obj): Promise<Obj>;
  has(name: string): Promise<boolean>;
}
export class MekoError extends Fault {
  constructor(
    readonly code: string,
    status = 502,
  ) {
    super(status, 'Meko returned ' + code);
  }
}
export function payload(raw: unknown): Obj {
  const envelope = obj(raw);
  let result: Obj;
  if (envelope.structuredContent) result = obj(envelope.structuredContent);
  else {
    const blocks = Array.isArray(envelope.content) ? envelope.content : [];
    const block = blocks.find((v) => obj(v).type === 'text');
    try {
      result = obj(JSON.parse(stringField(obj(block), 'text')));
    } catch {
      throw new MekoError(envelope.isError ? 'tool_error' : 'unexpected_payload');
    }
  }
  if (typeof result.result === 'string') {
    try {
      result = obj(JSON.parse(result.result));
    } catch {
      throw new MekoError('unexpected_structured_result');
    }
  }
  if (envelope.isError || result.error || obj(result.detail).code || obj(result.detail).error) {
    const code = obj(result.error).code ?? obj(result.detail).code ?? result.error ?? result.code;
    throw new MekoError(
      typeof code === 'string' && /^[\w-]{1,64}$/.test(code) ? code : 'tool_error',
    );
  }
  return Object.keys(obj(result.data)).length ? obj(result.data) : result;
}
export class Meko implements MemoryService {
  private session?: Promise<{ client: Client; tools: Map<string, Tool> }>;
  constructor(
    readonly pack = process.env.MEKO_DATAPACK_ID,
    readonly meter?: (name: string, agent: string, conv: string) => Promise<void>,
    private readonly transport?: Transport,
  ) {}
  private async connect() {
    required('MEKO_API_KEY');
    if (!this.pack) throw new Fault(503, 'Configure MEKO_DATAPACK_ID');
    const client = new Client({ name: 'nevertwice', version: '0.1.0' });
    try {
      await client.connect(
        this.transport ??
          new StreamableHTTPClientTransport(new URL('https://mcp.mekodata.ai/mcp'), {
            requestInit: {
              headers: {
                Authorization: 'Bearer ' + required('MEKO_API_KEY'),
                'User-Agent': 'NeverTwice/0.1',
              },
            },
          }),
      );
      const tools = new Map<string, Tool>();
      let cursor: string | undefined;
      do {
        const page = await client.listTools({ cursor });
        for (const tool of page.tools) tools.set(tool.name, tool);
        cursor = page.nextCursor;
      } while (cursor);
      return { client, tools };
    } catch {
      await client.close().catch(() => {});
      throw new Fault(503, 'Meko connection or tool discovery failed');
    }
  }
  private get() {
    return (this.session ??= this.connect().catch((e) => {
      this.session = undefined;
      throw e;
    }));
  }
  async has(name: string) {
    return (await this.get()).tools.has(name);
  }
  async inventory() {
    return [...(await this.get()).tools.keys()].sort();
  }
  async close() {
    if (this.session) await (await this.session).client.close();
    this.session = undefined;
  }
  async call(name: string, agent: string, conv: string, args: Obj = {}): Promise<Obj> {
    const { client, tools } = await this.get();
    const tool = tools.get(name);
    if (!tool) {
      const result = await this.restFallback(name, args);
      await this.meter?.(name, agent, conv);
      return { ...result, transport: 'Meko REST fallback' };
    }
    const props = obj(tool.inputSchema.properties);
    if (!('datapack_id' in props)) throw new MekoError('missing_datapack_schema');
    const input = {
      ...args,
      datapack_id: this.pack,
      ...('agent_id' in props ? { agent_id: agent } : {}),
      ...('conversation_id' in props ? { conversation_id: conv } : {}),
    };
    if (!new Ajv({ strict: false }).validate(tool.inputSchema, input))
      throw new MekoError('schema_mismatch_' + name);
    const raw = await client.callTool({ name, arguments: input }).catch(() => {
      throw new MekoError('transport_' + name);
    });
    const result = payload(raw);
    await this.meter?.(name, agent, conv);
    return result;
  }
  private datapackPath() {
    return '/datapacks/' + encodeURIComponent(this.pack ?? required('MEKO_DATAPACK_ID'));
  }
  private restFallback(name: string, args: Obj): Promise<Obj> {
    const pack = this.datapackPath();
    switch (name) {
      case 'artifact_put':
        return this.rest(pack + '/artifacts', {
          filename: args.filename,
          content_type: args.content_type,
          content_base64: args.content_base64,
        });
      case 'memory_promote':
        return this.rest('/promote-memories', {
          datapack_id: this.pack,
          memory_ids: args.memory_ids,
        });
      case 'knowledgebase_upload_document':
        return this.rest(pack + '/knowledge-bases/upload-url', {
          filename: args.filename,
          size: args.size,
          content_hash: args.content_hash,
          content_head_base64: args.content_head_base64,
        });
      case 'knowledgebase_document_status':
        return this.rest(
          pack +
            '/knowledge-bases/document-status?document_key=' +
            encodeURIComponent(stringField(args, 'document_key')),
        );
      default:
        throw new MekoError('unavailable_' + name, 503);
    }
  }
  async describe(fetcher = fetch) {
    return this.rest(this.datapackPath(), undefined, fetcher);
  }
  private async rest(path: string, body?: Obj, fetcher = fetch): Promise<Obj> {
    const res = await fetcher('https://api.mekodata.ai/api/v1' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + required('MEKO_API_KEY'),
        'User-Agent': 'NeverTwice/0.1',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
    if (!res.ok) throw new MekoError('REST_' + res.status, res.status);
    const data = obj(await res.json());
    if (data.error) throw new MekoError('rest_error');
    return obj(data.data);
  }
}
export const memoryID = (r: Obj) =>
  stringField(Array.isArray(r.results) ? obj(r.results[0]) : r, 'id', 'memory_id');
export type Hit = {
  id: string;
  source: string;
  text: string;
  agent: string | null;
  score: number | null;
  rawSimilarity: number | null;
};
export function parseSearch(raw: Obj) {
  const buckets = obj(raw.results ?? raw);
  const hits: Hit[] = [];
  const status: Record<string, string> = {};
  for (const source of ['memory', 'knowledge_base', 'conversation']) {
    const bucket = buckets[source];
    const items = Array.isArray(bucket) ? bucket : (obj(bucket).hits ?? obj(bucket).results);
    const sourceReport = obj(raw.source_status)[source];
    const declared =
      typeof sourceReport === 'string'
        ? sourceReport
        : (obj(sourceReport).status ?? obj(bucket).status);
    status[source] =
      typeof declared === 'string' ? declared : Array.isArray(items) ? 'searched' : 'unavailable';
    if (!Array.isArray(items)) continue;
    for (const row of items.map(obj)) {
      const content = row.memory ?? row.chunk_text ?? row.content ?? row.text ?? row.data;
      if (typeof content !== 'string') continue;
      const score =
        row.score ??
        row.rerank_score ??
        row.raw_similarity_score ??
        (typeof row.distance === 'number' ? 1 - row.distance : null);
      hits.push({
        source,
        text: content,
        id: String(row.id ?? row.message_id ?? row.document_id ?? ''),
        agent: typeof row.agent_id === 'string' ? row.agent_id : null,
        score:
          typeof score === 'number' && Number.isFinite(score)
            ? Math.max(0, Math.min(1, score))
            : null,
        rawSimilarity:
          typeof row.raw_similarity_score === 'number' ? row.raw_similarity_score : null,
      });
    }
  }
  if (!Object.keys(buckets).some((k) => k in status))
    throw new MekoError('unrecognized_search_results');
  return { hits, status, quality: raw.match_quality ?? null };
}
