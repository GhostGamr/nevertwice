import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity,
  ArrowRight,
  BookOpen,
  ChartColumn,
  CheckCheck,
  ChevronRight,
  Inbox,
  Layers,
  Menu,
  Moon,
  Plus,
  Radio,
  Search,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { api, type Case, type Detail, type Gap, type Scenario } from './api';
import './style.css';
const pages = [
  { name: 'Support inbox', icon: Inbox },
  { name: 'Human review', icon: ShieldCheck },
  { name: 'Knowledge gaps', icon: BookOpen },
  { name: 'Proof dashboard', icon: ChartColumn },
] as const;
type Page = (typeof pages)[number]['name'];
const pretty = (s: string) => s.replaceAll('_', ' ');
const message = (e: unknown) => (e instanceof Error ? e.message : 'Request failed');
function Json({ value }: { value: unknown }) {
  return <pre>{typeof value === 'string' ? value : JSON.stringify(value, null, 2)}</pre>;
}
function Badge({ s }: { s: string }) {
  return <span className={'badge ' + s}>{pretty(s)}</span>;
}
function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <Layers size={25} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
const ActionError = React.createContext('');
function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const error = React.useContext(ActionError);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="sectiontitle">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      {children}
    </dialog>
  );
}
function Resolution({ answer }: { answer: Record<string, unknown> }) {
  return (
    <article>
      <h3>{answer.resolved ? 'Proposed resolution' : 'Escalation'}</h3>
      <dl className="facts">
        {Object.entries({
          Cause: answer.cause,
          Fix: answer.fix,
          Evidence: answer.evidenceQuote,
          Decision: answer.rationale,
        }).map(([k, v]) => (
          <React.Fragment key={k}>
            <dt>{k}</dt>
            <dd>{String(v ?? '—')}</dd>
          </React.Fragment>
        ))}
      </dl>
    </article>
  );
}
function TraceDetail({ stage, detail }: { stage: string; detail: Record<string, unknown> }) {
  if (stage === 'sql_read' && Array.isArray(detail.rows)) {
    const rows = detail.rows as Record<string, unknown>[],
      columns = Object.keys(rows[0] ?? {});
    return (
      <>
        <p>
          {String(detail.name)} · {rows.length} rows
        </p>
        <pre>{String(detail.sql)}</pre>
        {rows.length > 0 && (
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th key={c}>{pretty(c)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    {columns.map((c) => (
                      <td key={c}>{String(row[c] ?? '—')}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  }
  if ((stage === 'search' || stage === 'get_runbook') && Array.isArray(detail.items)) {
    return (
      <>
        <p>{String(detail.query)}</p>
        {detail.sources && typeof detail.sources === 'object' ? (
          <div className="tags">
            {Object.entries(detail.sources).map(([key, v]) => (
              <span className="badge" key={key}>
                {pretty(key)} · {String(v)}
              </span>
            ))}
          </div>
        ) : null}
        {(detail.items as Record<string, unknown>[]).map((hit, i) => (
          <details key={i}>
            <summary>
              {pretty(String(hit.source))} ·{' '}
              {hit.score == null ? 'Unscored' : Number(hit.score).toFixed(2)} ·{' '}
              {String(hit.agent ?? 'Unattributed')}
              {hit.verified ? ' · Human verified' : ''}
              {hit.excluded ? ' · Excluded' : ''}
            </summary>
            <Json value={hit.text} />
          </details>
        ))}
        {detail.items.length === 0 && <p>No matching items returned.</p>}
      </>
    );
  }
  return <Json value={detail} />;
}
function TicketDetails({
  id,
  close,
  refresh,
}: {
  id: string;
  close: () => void;
  refresh: () => void;
}) {
  const normalizeDetail = (detail: Detail): Detail => ({
    ...detail,
    data: detail.data && typeof detail.data === 'object' ? detail.data : {},
    events: Array.isArray(detail.events) ? detail.events : [],
    usage: Array.isArray(detail.usage) ? detail.usage : [],
    comments: Array.isArray(detail.comments) ? detail.comments : [],
  });
  const [item, set] = useState<Detail>(),
    [err, error] = useState(''),
    [live, connection] = useState('Connecting'),
    [comment, setComment] = useState(''),
    [visibility, setVisibility] = useState<'internal' | 'customer'>('internal'),
    [savingComment, setSavingComment] = useState(false);
  const postComment = async (as: 'internal' | 'customer', resolve = false) => {
    if (!comment.trim()) return;
    setSavingComment(true);
    error('');
    try {
      await api('/tickets/' + id + '/comments', {
        visibility: as,
        body: comment.trim(),
        resolve,
      });
      setComment('');
      set(normalizeDetail(await api<Detail>('/tickets/' + id)));
      refresh();
    } catch (e) {
      error(message(e));
    } finally {
      setSavingComment(false);
    }
  };
  useEffect(() => {
    let alive = true,
      sequence = 0;
    const load = async () => {
      const order = ++sequence;
      try {
        const d = normalizeDetail(await api<Detail>('/tickets/' + id));
        if (alive && order === sequence) {
          set(d);
          error('');
        }
      } catch (e) {
        if (alive) error(message(e));
      }
    };
    void load();
    const feed = new EventSource('/api/tickets/' + id + '/events');
    feed.onopen = () => connection('Live');
    feed.onerror = () => connection('Reconnecting');
    feed.onmessage = () => {
      void load();
      refresh();
    };
    return () => {
      alive = false;
      feed.close();
    };
  }, [id]);
  return (
    <Dialog title="Ticket details" close={close}>
      {err && <p role="alert">{err}</p>}
      {!item ? (
        <p>Loading ticket…</p>
      ) : (
        <>
          <div className="meta">
            {item.customer_id} / {id.slice(0, 8)}
          </div>
          <h2>{item.title}</h2>
          <p>{item.description}</p>
          <div className="tags">
            <Badge s={item.status} />
            {item.agent}
            <b>{item.policy}</b>
          </div>
          {item.data.error &&
          ['blocked', 'failed', 'needs_reconciliation'].includes(item.status) ? (
            <p role="alert">{String(item.data.error)}</p>
          ) : null}
          {['blocked', 'failed', 'escalated'].includes(item.status) && (
            <button
              onClick={() => api('/tickets/' + id + '/process', {}).catch((e) => error(message(e)))}
            >
              {item.status === 'escalated' ? 'Ask the model to try again' : 'Retry processing'}
            </button>
          )}
          {item.data.answer && typeof item.data.answer === 'object' ? (
            <Resolution answer={item.data.answer as Record<string, unknown>} />
          ) : null}
          <article className="conversation">
            <div className="sectiontitle">
              <h3>Conversation and notes</h3>
              <span className="meta">{item.comments.length} entries</span>
            </div>
            {item.comments.length === 0 ? (
              <p>No replies or notes yet.</p>
            ) : (
              <div className="commentlist">
                {item.comments.map((entry) => (
                  <div className={'comment ' + entry.visibility} key={entry.id}>
                    <div className="sectiontitle">
                      <strong>{entry.visibility === 'customer' ? 'Customer reply' : 'Internal note'}</strong>
                      <span className="meta">{new Date(entry.created_at).toLocaleString()}</span>
                    </div>
                    <p>{entry.body}</p>
                  </div>
                ))}
              </div>
            )}
            <label>
              Add
              <select value={visibility} onChange={(e) => setVisibility(e.target.value as 'internal' | 'customer')}>
                <option value="internal">Internal note</option>
                <option value="customer">Customer reply</option>
              </select>
            </label>
            <label>
              Message
              <textarea value={comment} maxLength={4000} onChange={(e) => setComment(e.target.value)} placeholder="Write a note or customer response…" />
            </label>
            <div className="tags">
              <button type="button" className="quiet" disabled={savingComment || !comment.trim()} onClick={() => void postComment(visibility)}>
                {visibility === 'internal' ? 'Add internal note' : 'Send reply'}
              </button>
              {item.status === 'escalated' && (
                <button type="button" disabled={savingComment || !comment.trim()} onClick={() => void postComment('customer', true)}>
                  Send reply &amp; resolve ticket
                </button>
              )}
            </div>
          </article>
          <div className="sectiontitle">
            <h3>Decision trace</h3>
            <span className="meta">{live}</span>
          </div>
          <div className="timeline">
            {item.events.map((e) => (
              <details key={e.id}>
                <summary>
                  <strong>{pretty(e.stage)}</strong>
                  <span>
                    {e.agent} · {new Date(e.at).toLocaleTimeString()}
                  </span>
                </summary>
                <TraceDetail stage={e.stage} detail={e.detail} />
              </details>
            ))}
          </div>
          {typeof item.data.memoryText === 'string' && (
            <details>
              <summary>Stored memory contents</summary>
              <Json value={item.data.memoryText} />
            </details>
          )}
          <details>
            <summary>Token usage and tool calls ({item.usage.length})</summary>
            <Json value={item.usage} />
          </details>
        </>
      )}
    </Dialog>
  );
}
function HumanReview({
  items,
  run,
  busy,
  open,
}: {
  items: Case[];
  run: (fn: () => Promise<void>) => void;
  busy: boolean;
  open: (id: string) => void;
}) {
  const [edit, setEdit] = useState<{ id: string; action: 'correct' | 'reject' } | null>(null),
    [preview, setPreview] = useState<{
      ticket: string;
      text: string;
      notice: string;
      digest: string;
    } | null>(null);
  const resolved = items.filter((t) => t.status === 'resolved' && t.has_memory);
  const escalated = items.filter((t) => t.status === 'escalated');
  return (
    <>
      {escalated.length > 0 && (
        <div className="reviewgroup">
          <div className="sectiontitle">
            <h2>Needs attention</h2>
            <span className="badge">{escalated.length}</span>
          </div>
          {escalated.map((t) => (
            <article key={t.id}>
              <div className="sectiontitle">
                <button className="link" onClick={() => open(t.id)}>
                  {t.title}
                </button>
                <Badge s="escalated" />
              </div>
              <p>
                {t.customer_id} · {t.agent ?? 'Unassigned'}
              </p>
              <p>{t.description}</p>
              <button className="quiet" onClick={() => open(t.id)}>
                Reply, comment, or resolve
              </button>
            </article>
          ))}
        </div>
      )}
      {resolved.length === 0 && escalated.length === 0 ? (
        <Empty title="Nothing needs review">
          Resolved learnings and escalated tickets will appear here.
        </Empty>
      ) : resolved.length > 0 ? (
        <div className="reviewgroup">
          <div className="sectiontitle">
            <h2>Resolved learnings</h2>
            <span className="badge">{resolved.length}</span>
          </div>
          {resolved.map((t) => (
            <article key={t.id}>
              <div className="sectiontitle">
                <button className="link" onClick={() => open(t.id)}>
                  {t.title}
                </button>
                <Badge s={t.shared ? 'shared' : t.review} />
              </div>
              <p>{t.agent}</p>
              <div className="tags">
                {t.review === 'pending' ? (
                  <>
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await api('/tickets/' + t.id + '/review', { action: 'approve' });
                        })
                      }
                    >
                      Approve
                    </button>
                    {(['correct', 'reject'] as const).map((action) => (
                      <button
                        className="quiet"
                        key={action}
                        onClick={() => setEdit({ id: t.id, action })}
                      >
                        {pretty(action)}
                      </button>
                    ))}
                  </>
                ) : (
                  !t.shared &&
                  t.review !== 'rejected' && (
                    <button
                      onClick={() =>
                        run(async () =>
                          setPreview({
                            ...(await api<{ text: string; notice: string; digest: string }>(
                              '/tickets/' + t.id + '/promotion',
                            )),
                            ticket: t.id,
                          }),
                        )
                      }
                    >
                      Preview promotion
                    </button>
                  )
                )}
              </div>
            </article>
          ))}
        </div>
      ) : null}
      {edit && (
        <Dialog
          title={edit.action === 'correct' ? 'Correct resolution' : 'Reject resolution'}
          close={() => setEdit(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fields = Object.fromEntries(new FormData(e.currentTarget));
              run(async () => {
                await api('/tickets/' + edit.id + '/review', { action: edit.action, ...fields });
                setEdit(null);
              });
            }}
          >
            {edit.action === 'correct' && (
              <>
                <label>
                  Correct cause
                  <input name="cause" required />
                </label>
                <label>
                  Correct resolution
                  <textarea name="fix" required />
                </label>
              </>
            )}
            <label>
              What did the agent get wrong?
              <textarea name="reason" required />
            </label>
            <button disabled={busy}>Save review</button>
          </form>
        </Dialog>
      )}
      {preview && (
        <Dialog title="Share reviewed memory" close={() => setPreview(null)}>
          <p>{preview.notice}</p>
          <Json value={preview.text} />
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api('/tickets/' + preview.ticket + '/promotion', {
                  confirmed: true,
                  digest: preview.digest,
                });
                setPreview(null);
              })
            }
          >
            Confirm one-way promotion
          </button>
        </Dialog>
      )}
    </>
  );
}
function Gaps({
  gaps,
  run,
  busy,
}: {
  gaps: Gap[];
  run: (fn: () => Promise<void>) => void;
  busy: boolean;
}) {
  const [report, setReport] = useState<unknown>(),
    [index, setIndex] = useState<{ id: string; result: unknown } | null>(null);
  return (
    <>
      <button
        className="quiet"
        disabled={busy}
        onClick={() => run(async () => setReport(await api('/learning/inspect', {})))}
      >
        Inspect Meko self-learning
      </button>
      {report ? <Json value={report} /> : null}
      {gaps.length === 0 ? (
        <Empty title="No recorded knowledge gaps">
          Weak knowledge-base searches appear after a ticket runs.
        </Empty>
      ) : (
        gaps.map((g) => (
          <article key={g.id}>
            <div className="sectiontitle">
              <h3>{g.title}</h3>
              <Badge s={g.state} />
            </div>
            <p>
              {g.source} · Before {g.before_score ?? '—'} · After {g.after_score ?? '—'}
            </p>
            <p>{g.query}</p>
            {g.draft && (
              <details open={g.state === 'draft'}>
                <summary>Runbook preview</summary>
                <Json value={g.draft} />
              </details>
            )}
            {g.state === 'open' && (
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api('/gaps/' + g.id + '/draft', {});
                  })
                }
              >
                Draft runbook
              </button>
            )}
            {g.state === 'draft' && (
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api('/gaps/' + g.id + '/approve', { confirmed: true, digest: g.digest });
                    for (let attempt = 0; attempt < 12; attempt++) {
                      const result = await api<Record<string, unknown>>(
                        '/gaps/' + g.id + '/verify',
                        {},
                      );
                      setIndex({ id: g.id, result });
                      if (result.state !== 'indexing' && result.state !== 'awaiting_upload') break;
                      if (attempt < 11) await new Promise((resolve) => setTimeout(resolve, 2500));
                    }
                  })
                }
              >
                Approve and ingest this draft
              </button>
            )}
            {['indexing', 'indexed', 'no_improvement'].includes(g.state) && (
              <button
                disabled={busy}
                onClick={() =>
                  run(async () =>
                    setIndex({ id: g.id, result: await api('/gaps/' + g.id + '/verify', {}) }),
                  )
                }
              >
                Check indexing and verify retrieval
              </button>
            )}
            {index?.id === g.id ? (
              <Json value={index.result} />
            ) : g.report ? (
              <Json value={g.report} />
            ) : null}
          </article>
        ))
      )}
    </>
  );
}
const Proof = React.lazy(() => import('./proof').then((m) => ({ default: m.Proof })));
function App() {
  const [page, setPage] = useState<Page>('Support inbox'),
    [theme, setTheme] = useState(() => localStorage.getItem('nt-theme') || 'light'),
    [nav, setNav] = useState(false);
  const [items, setItems] = useState<Case[]>([]),
    [catalog, setCatalog] = useState<Scenario[]>([]),
    [gaps, setGaps] = useState<Gap[]>([]),
    [health, setHealth] = useState<{ database: string; missing: string[] }>(),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [err, error] = useState(''),
    [filter, search] = useState('');
  const [id, open] = useState<string | null>(null),
    [compose, composeTicket] = useState(false),
    [library, showLibrary] = useState(false);
  const refresh = async () => {
    const [i, s, g, h] = await Promise.all([
      api<Case[]>('/tickets'),
      api<Scenario[]>('/scenarios'),
      api<Gap[]>('/gaps'),
      api<{ database: string; missing: string[] }>('/health'),
    ]);
    setItems(i);
    setCatalog(s);
    setGaps(g);
    setHealth(h);
  };
  const reload = () => refresh().catch((e) => error(message(e)));
  useEffect(() => {
    void reload().finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!items.some((t) => ['queued', 'processing'].includes(t.status))) return;
    const timer = setInterval(() => void reload(), 2500);
    return () => clearInterval(timer);
  }, [items]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('nt-theme', theme);
  }, [theme]);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    error('');
    try {
      await fn();
      await refresh();
    } catch (e) {
      error(message(e));
    } finally {
      setBusy(false);
    }
  };
  const submit = async (title: string, description: string, customer: string) => {
    const created = await api<{ id: string }>('/tickets', { title, description, customer });
    composeTicket(false);
    showLibrary(false);
    open(created.id);
  };
  const shown = items.filter((t) =>
    (t.title + ' ' + t.customer_id + ' ' + t.status).toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <ActionError.Provider value={err}>
      <div className="shell">
        <aside className={nav ? 'visible' : ''}>
          <div className="brand">
            <span className="brandicon">
              <Layers />
            </span>
            NeverTwice
          </div>
          <div className="workspace">
            <span className="avatar">A</span>
            <div>
              <strong>Acme Pay</strong>
              <small>Support workspace</small>
            </div>
          </div>
          <nav>
            {pages.map((p) => (
              <button
                key={p.name}
                className={p.name === page ? 'active' : ''}
                onClick={() => {
                  setPage(p.name);
                  setNav(false);
                  error('');
                }}
              >
                <p.icon size={18} />
                {p.name}
              </button>
            ))}
          </nav>
          <div className="asidefoot">
            <Activity size={15} />
            {health?.database || 'Connecting to database'}
          </div>
        </aside>
        <main>
          <header>
            <button
              className="icon mobile"
              aria-label="Toggle navigation"
              onClick={() => setNav(!nav)}
            >
              <Menu />
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <b>{page}</b>
            <button
              className="icon theme"
              aria-label="Toggle theme"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </header>
          <section>
            <div className="sectiontitle pagehead">
              <div>
                <div className="eyebrow">
                  <Radio size={13} /> ACME PAY OPERATIONS
                </div>
                <h1>{page}</h1>
              </div>
              {page === 'Support inbox' && (
                <button onClick={() => composeTicket(true)}>
                  <Plus size={16} />
                  New ticket
                </button>
              )}
            </div>
            {err && (
              <div className="alert" role="alert">
                {err}
                <button className="quiet" onClick={() => run(async () => {})}>
                  Refresh
                </button>
              </div>
            )}
            {loading ? (
              <p>Loading workspace…</p>
            ) : (
              <>
                {health?.missing.length ? (
                  <details className="config">
                    <summary>External services need configuration</summary>
                    <p>
                      Set {health.missing.join(', ')} in the backend environment and restart the
                      API.
                    </p>
                  </details>
                ) : null}
                {page === 'Support inbox' && (
                  <>
                    <div className="stats">
                      {[
                        [Inbox, 'Total tickets', items.length],
                        [
                          Activity,
                          'Processing',
                          items.filter((t) => t.status === 'processing').length,
                        ],
                        [
                          CheckCheck,
                          'Resolved',
                          items.filter((t) => t.status === 'resolved').length,
                        ],
                      ].map(([Icon, label, count]) => {
                        const I = Icon as typeof Inbox;
                        return (
                          <div className="stat" key={String(label)}>
                            <I size={18} />
                            <span>{String(label)}</span>
                            <strong>{String(count)}</strong>
                          </div>
                        );
                      })}
                    </div>
                    <div className="panel">
                      <div className="sectiontitle">
                        <h2>Ticket queue</h2>
                        <button className="quiet" onClick={() => showLibrary(true)}>
                          Simulate ticket <ArrowRight size={15} />
                        </button>
                      </div>
                      <label className="search">
                        <Search size={16} />
                        <input
                          placeholder="Search tickets, merchants or status"
                          aria-label="Search tickets"
                          value={filter}
                          onChange={(e) => search(e.target.value)}
                        />
                      </label>
                      {shown.length === 0 ? (
                        <Empty title={filter ? 'No matching tickets' : 'Your inbox is clear'}>
                          {filter
                            ? 'Try a different search.'
                            : 'Submit a customer issue or run a scenario from the simulation library.'}
                        </Empty>
                      ) : (
                        shown.map((t) => (
                          <button className="ticketrow" key={t.id} onClick={() => open(t.id)}>
                            <span>
                              <small>
                                {t.customer_id} · {t.id.slice(0, 8)}
                              </small>
                              <strong>{t.title}</strong>
                              <small>{t.agent ?? 'Awaiting triage'}</small>
                            </span>
                            <Badge s={t.status} />
                            <ChevronRight size={16} />
                          </button>
                        ))
                      )}
                    </div>
                  </>
                )}
                {page === 'Human review' && (
                  <HumanReview items={items} busy={busy} run={run} open={open} />
                )}
                {page === 'Knowledge gaps' && <Gaps gaps={gaps} busy={busy} run={run} />}
                {page === 'Proof dashboard' && (
                  <React.Suspense fallback={<p>Loading measurements…</p>}>
                    <Proof />
                  </React.Suspense>
                )}
              </>
            )}
          </section>
        </main>
        {compose && (
          <Dialog title="New support ticket" close={() => composeTicket(false)}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void run(() =>
                  submit(
                    String(f.get('title')),
                    String(f.get('description')),
                    String(f.get('customer')),
                  ),
                );
              }}
            >
              <label>
                Merchant
                <select name="customer">
                  {catalog.map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.merchant} · {s.region}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Subject
                <input required maxLength={160} name="title" />
              </label>
              <label>
                Ticket description
                <textarea required maxLength={4000} name="description" />
              </label>
              <button disabled={busy}>Submit ticket</button>
            </form>
          </Dialog>
        )}
        {library && (
          <Dialog title="Simulation library" close={() => showLibrary(false)}>
            {catalog.map((s) => (
              <button
                className="ticketrow"
                disabled={busy}
                key={s.id}
                onClick={() => run(() => submit(s.title, s.description, s.id))}
              >
                <span>
                  <small>
                    {s.merchant} · {s.region}
                  </small>
                  <strong>{s.title}</strong>
                </span>
                <ArrowRight size={16} />
              </button>
            ))}
          </Dialog>
        )}
        {id && <TicketDetails id={id} close={() => open(null)} refresh={() => void reload()} />}
        {busy && (
          <div role="status" className="working">
            Working…
          </div>
        )}
      </div>
    </ActionError.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
