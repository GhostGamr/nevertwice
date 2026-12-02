import { readFileSync, readdirSync } from 'node:fs';
import { Fault, hash, sleep } from './config';
import { type MemoryService, obj, stringField } from './meko';
export function runbooks() {
  return readdirSync('knowledge')
    .filter((x) => x.endsWith('.md'))
    .sort()
    .map((file) => ({ file, text: readFileSync('knowledge/' + file, 'utf8') }));
}
export async function upload(
  m: MemoryService,
  agent: string,
  conv: string,
  file: string,
  text: string,
  fetcher = fetch,
) {
  const bytes = Buffer.from(text);
  const offer = await m.call('knowledgebase_upload_document', agent, conv, {
    filename: file,
    size: bytes.length,
    content_hash: hash(text),
    content_head_base64: bytes.subarray(0, 3072).toString('base64'),
  });
  const key = stringField(offer, 'key');
  if (offer.already_uploaded !== true) {
    const url = new URL(stringField(offer, 'url'));
    if (url.protocol !== 'https:') throw new Fault(502, 'Meko returned an insecure upload URL');
    const form = new FormData();
    for (const [k, v] of Object.entries(obj(offer.fields))) form.append(k, String(v));
    form.append('file', new Blob([text], { type: 'text/markdown' }), file);
    const res = await fetcher(url, {
      method: 'POST',
      body: form,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Fault(502, 'Document storage rejected the upload');
  }
  return key;
}
export async function indexState(m: MemoryService, agent: string, conv: string, key: string) {
  return stringField(
    await m.call('knowledgebase_document_status', agent, conv, { document_key: key }),
    'state',
  );
}
export async function waitIndexed(m: MemoryService, agent: string, conv: string, key: string) {
  for (let n = 0; n < 20; n++) {
    const state = await indexState(m, agent, conv, key);
    if (state === 'completed') return;
    if (!['awaiting_upload', 'indexing'].includes(state))
      throw new Fault(502, 'Document indexing returned ' + state);
    await sleep(3000);
  }
  throw new Fault(503, 'Document is still indexing. Check its status again.');
}
