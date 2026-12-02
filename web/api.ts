export async function api<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch('/api' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error('Support API returned an unreadable response');
  }
  if (!res.ok) throw new Error(data.error || 'Support API request failed');
  return data as T;
}
export type Case = {
  id: string;
  title: string;
  description: string;
  customer_id: string;
  status: string;
  agent: string | null;
  policy: string | null;
  review: string;
  shared: boolean;
  created_at: string;
  has_memory?: boolean;
  human_resolution?: boolean;
};
export type Scenario = {
  id: string;
  title: string;
  description: string;
  merchant: string;
  region: string;
};
export type Detail = Case & {
  events: {
    id: string;
    agent: string;
    stage: string;
    detail: Record<string, unknown>;
    at: string;
  }[];
  data: Record<string, unknown>;
  usage: Record<string, unknown>[];
  comments: {id:string;author:string;visibility:'internal'|'customer';body:string;created_at:string}[];
};
export type Gap = {
  id: string;
  title: string;
  query: string;
  source: string;
  state: string;
  draft: string | null;
  digest: string | null;
  before_score: number | null;
  after_score: number | null;
  report: unknown;
};
