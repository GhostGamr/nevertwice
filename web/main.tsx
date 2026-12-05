import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowRight,
  BookOpen,
  ListFilter,
  Building2,
  ChartColumn,
  ChevronRight,
  Columns3,
  Database,
  FlaskConical,
  Layers,
  Moon,
  PanelLeft,
  Plus,
  Search,
  ShieldCheck,
  SquareCheck,
  Sun,
  X,
} from 'lucide-react';
import { OrganizationEditor, OrganizationFields, readOrganization } from './organization';
import { ContextLibrary, ContextSummary, TicketContext } from './context';
import { TicketBoard, ViewSwitch, laneFor, lanes, type LaneId, type ViewMode } from './board';
import { api, type Case, type Detail, type Gap, type Scenario } from './api';
import { pointerMotion, useDismissPanel } from './motion';
import './style.css';
const pages = [
  { name: 'Support inbox', icon: Layers },
  { name: 'Meko context', icon: Database },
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
  const dismiss = useDismissPanel(ref, close);
  React.useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    dialog.toggleAttribute('data-animate-entry', pointerMotion());
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="sectiontitle">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={dismiss}>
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
  tickets,
  initialTab,
  openContext,
  review,
  followUp,
  merchantName,
  close,
  refresh,
}: {
  id: string;
  tickets: Case[];
  initialTab: 'Details' | 'Meko context';
  openContext: (id: string) => void;
  review: () => void;
  followUp: (ticket: Case) => void;
  merchantName?: string;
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
  const [tab, setTab] = useState<'Details' | 'Meko context' | 'History'>(initialTab);
  const panel = React.useRef<HTMLDialogElement>(null);
  const dismiss = useDismissPanel(panel, close);
  React.useLayoutEffect(() => {
    const dialog = panel.current!;
    const trigger = document.activeElement;
    const small = window.matchMedia('(max-width: 980px)');
    dialog.toggleAttribute('data-animate-entry', pointerMotion());
    const present = () => {
      dialog.close();
      if (small.matches) dialog.showModal();
      else dialog.show();
    };
    present();
    small.addEventListener('change', present);
    return () => {
      small.removeEventListener('change', present);
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      className="inspector"
      aria-label="Ticket details"
      ref={panel}
      onCancel={close}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !panel.current?.matches(':modal')) close();
      }}
    >
      <div className="inspector-bar">
        <div className="switcher" role="group" aria-label="Ticket information">
          {(['Details', 'Meko context', 'History'] as const).map((label) => (
            <button key={label} aria-pressed={tab === label} onClick={() => setTab(label)}>
              {label}
            </button>
          ))}
        </div>
        <button className="icon" onClick={dismiss} aria-label="Close ticket details">
          <X size={16} />
        </button>
      </div>
      <div className="inspector-scroll">
        {err && <p role="alert">{err}</p>}
        {!item ? (
          <p>Loading ticket…</p>
        ) : (
          <>
            <div className="ticket-key">
              <SquareCheck size={14} /> NT-{id.slice(0, 8)}
            </div>
            <h2 className="issue-title">{item.title}</h2>
            {tab === 'Details' ? (
              <>
                <dl className="properties">
                  <dt>Status</dt>
                  <dd>
                    <Badge s={item.status} />
                  </dd>
                  <dt>Merchant</dt>
                  <dd>{merchantName ?? item.customer_id}</dd>
                  <dt>Specialist</dt>
                  <dd>{item.agent ?? 'Awaiting triage'}</dd>
                  {item.policy && (
                    <>
                      <dt>Policy</dt>
                      <dd>{pretty(item.policy)}</dd>
                    </>
                  )}
                </dl>
                <button className="context-summary" onClick={() => setTab('Meko context')}>
                  <Database size={15} />
                  <strong>Meko context</strong>
                  <span>
                    {item.shared
                      ? 'Shared with team'
                      : item.review === 'rejected'
                        ? 'Excluded'
                        : item.data.memoryId
                          ? 'Private memory saved'
                          : 'View search and usage'}
                  </span>
                  <ArrowRight size={14} />
                </button>
                <OrganizationEditor
                  ticket={item}
                  refresh={() => {
                    void api<Detail>('/tickets/' + id)
                      .then((detail) => {
                        set(normalizeDetail(detail));
                        refresh();
                      })
                      .catch((e) => error(message(e)));
                  }}
                />
                <h3>Description</h3>
                <p>{item.description}</p>
                {item.data.error &&
                ['blocked', 'failed', 'needs_reconciliation'].includes(item.status) ? (
                  <p role="alert">{String(item.data.error)}</p>
                ) : null}
                {item.can_process && (
                  <button
                    onClick={() =>
                      api('/tickets/' + id + '/process', {}).catch((e) => error(message(e)))
                    }
                  >
                    {item.status === 'escalated'
                      ? 'Ask the model to try again'
                      : ['queued', 'in_progress'].includes(item.status)
                        ? 'Run specialist'
                        : 'Retry processing'}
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
                            <strong>
                              {entry.visibility === 'customer' ? 'Customer reply' : 'Internal note'}
                            </strong>
                            <span className="meta">
                              {new Date(entry.created_at).toLocaleString()}
                            </span>
                          </div>
                          <p>{entry.body}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  <label>
                    Add
                    <select
                      value={visibility}
                      onChange={(e) => setVisibility(e.target.value as 'internal' | 'customer')}
                    >
                      <option value="internal">Internal note</option>
                      <option value="customer">Customer reply</option>
                    </select>
                  </label>
                  <label>
                    Message
                    <textarea
                      value={comment}
                      maxLength={4000}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Write a note or customer response…"
                    />
                  </label>
                  <div className="tags">
                    <button
                      type="button"
                      className="quiet"
                      disabled={savingComment || !comment.trim()}
                      onClick={() => void postComment(visibility)}
                    >
                      {visibility === 'internal' ? 'Add internal note' : 'Send reply'}
                    </button>
                    {item.status === 'escalated' && (
                      <button
                        type="button"
                        disabled={savingComment || !comment.trim()}
                        onClick={() => void postComment('customer', true)}
                      >
                        Send reply &amp; resolve ticket
                      </button>
                    )}
                  </div>
                </article>
              </>
            ) : tab === 'Meko context' ? (
              <TicketContext
                ticket={item}
                tickets={tickets}
                open={openContext}
                review={review}
                followUp={() => followUp(item)}
              />
            ) : (
              <>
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
          </>
        )}
      </div>
    </dialog>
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
  const [initialTab, setInitialTab] = useState<'Details' | 'Meko context'>('Details');
  const [related, setRelated] = useState<Case | null>(null);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [id, setId] = useState<string | null>(null),
    [compose, composeTicket] = useState(false),
    [library, showLibrary] = useState(false);
  const [simulation, setSimulation] = useState<Scenario | null>(null);
  const open = (next: string | null) => {
    setInitialTab('Details');
    setId(next);
  };
  const openContext = (next: string) => {
    setInitialTab('Meko context');
    setId(next);
  };
  const latestRequest = React.useRef(0);
  const refresh = async () => {
    const sequence = ++latestRequest.current;
    const [i, s, g, h] = await Promise.all([
      api<Case[]>('/tickets'),
      api<Scenario[]>('/scenarios'),
      api<Gap[]>('/gaps'),
      api<{ database: string; missing: string[] }>('/health'),
    ]);
    if (sequence !== latestRequest.current) return;
    setItems(i);
    setCatalog(s);
    setGaps(g);
    setHealth(h);
  };
  const moveOnBoard = async (ticket: Case, lane: LaneId) => {
    const status = {
      queued: 'queued',
      processing: 'in_progress',
      attention: 'escalated',
      resolved: 'resolved',
    }[lane];
    try {
      await api('/tickets/' + ticket.id + '/status', { expected: ticket.status, status });
    } catch (error) {
      await refresh().catch(() => {});
      throw error;
    }
    await refresh();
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
  const submit = async (
    title: string,
    description: string,
    customer: string,
    organization: ReturnType<typeof readOrganization>,
  ) => {
    const created = await api<{ id: string }>('/tickets', {
      title,
      description,
      customer,
      ...organization,
    });
    composeTicket(false);
    showLibrary(false);
    setSimulation(null);
    navigate('Support inbox');
    reset();
    open(created.id);
  };
  const [view, setView] = useState<ViewMode>(() =>
    localStorage.getItem('nt-board-view') === 'list' ? 'list' : 'kanban',
  );
  const [lane, setLane] = useState<LaneId | null>(null);
  const [merchant, setMerchant] = useState<string | null>(null);
  const [label, setLabel] = useState<string | null>(null);
  const searchBox = React.useRef<HTMLInputElement>(null);
  const inbox = page === 'Support inbox';
  const navigate = (next: Page) => {
    setReviewId(null);
    setPage(next);
    setNav(false);
    open(null);
    error('');
  };
  const reset = () => {
    search('');
    setLane(null);
    setMerchant(null);
    setLabel(null);
  };
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        event.preventDefault();
        setPage('Support inbox');
        setNav(false);
        requestAnimationFrame(() => searchBox.current?.focus());
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  useEffect(() => {
    document.title = page + ' · NeverTwice';
  }, [page]);
  const needle = filter.trim().toLowerCase();
  const shown = items.filter((ticket) => {
    const merchantName = catalog.find((entry) => entry.id === ticket.customer_id)?.merchant;
    return (
      (!lane || lane === laneFor(ticket.status)) &&
      (!merchant || merchant === ticket.customer_id) &&
      (!label || ticket.labels.includes(label)) &&
      [
        ticket.title,
        ticket.customer_id,
        merchantName,
        ticket.status,
        pretty(ticket.status),
        ticket.agent,
        ...ticket.labels,
        'NT-' + ticket.id,
      ].some((field) => field?.toLowerCase().includes(needle))
    );
  });
  const navContents = (
    <>
      <div className="workspace-id">
        <span className="project-icon">
          <Building2 size={21} />
        </span>
        <div>
          <strong>Acme Pay</strong>
          <small>Support workspace</small>
        </div>
      </div>
      <div className="sidebar-scroll">
        <div className="sidebar-label">Workspace</div>
        <nav aria-label="Pages">
          {pages.map((entry) => (
            <button
              key={entry.name}
              aria-current={entry.name === page ? 'page' : undefined}
              onClick={() => {
                navigate(entry.name);
                if (entry.name === 'Support inbox') reset();
              }}
            >
              <entry.icon size={17} />
              {entry.name}
            </button>
          ))}
        </nav>
        <div className="sidebar-label">Labels</div>
        <div className="queue-links">
          {[...new Set(items.flatMap((ticket) => ticket.labels))]
            .sort((a, b) => a.localeCompare(b))
            .map((entry) => (
              <button
                key={entry}
                aria-pressed={inbox && label === entry}
                onClick={() => {
                  navigate('Support inbox');
                  setLabel(label === entry ? null : entry);
                  setLane(null);
                  setMerchant(null);
                  search('');
                }}
              >
                <span className="label-dot" aria-hidden="true" />
                {entry}
                <span>{items.filter((ticket) => ticket.labels.includes(entry)).length}</span>
              </button>
            ))}
          {!items.some((ticket) => ticket.labels.length) && (
            <p className="sidebar-empty">Add labels to tickets to filter them here.</p>
          )}
        </div>
      </div>
      <div className="asidefoot">
        <Database size={15} />
        <span>{health?.database ?? (err ? 'Database unavailable' : 'Connecting…')}</span>
      </div>
    </>
  );
  return (
    <ActionError.Provider value={err}>
      <div className={'shell' + (id ? ' inspecting' : '')}>
        <header className="global-bar">
          <button className="icon mobile" aria-label="Open navigation" onClick={() => setNav(true)}>
            <PanelLeft size={18} />
          </button>
          <div className="brand">
            <span className="brandicon">
              <Columns3 size={18} />
            </span>
            <span>NeverTwice</span>
          </div>
          <label className="search">
            <Search size={16} />
            <input
              ref={searchBox}
              aria-label="Search tickets"
              placeholder="Search tickets"
              value={filter}
              onChange={(event) => {
                setPage('Support inbox');
                open(null);
                search(event.target.value);
              }}
            />
            <kbd>{navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'}</kbd>
          </label>
          <button
            className="primary-create"
            onClick={() => {
              setRelated(null);
              composeTicket(true);
            }}
            disabled={!catalog.length}
          >
            <Plus size={16} />
            New ticket
          </button>
          <button
            className="icon theme"
            aria-label="Toggle theme"
            title="Toggle theme"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </header>
        <aside className="sidebar" aria-label="Workspace navigation">
          {navContents}
        </aside>
        {nav && (
          <Dialog title="Navigation" close={() => setNav(false)}>
            <div className="mobile-nav">{navContents}</div>
          </Dialog>
        )}
        <main className="workspace-frame">
          <div className="project-bar">
            <Building2 size={14} />
            <span>Acme Pay</span>
            <ChevronRight size={13} />
            <span>Support workspace</span>
          </div>
          <div className="view-bar">
            <div className="view-title">
              <h1>{page}</h1>
            </div>
            {inbox && (
              <button
                className="quiet"
                onClick={() => showLibrary(true)}
                disabled={!catalog.length}
              >
                <FlaskConical size={15} />
                Simulate ticket
              </button>
            )}
          </div>
          {inbox && (
            <>
              <ViewSwitch
                view={view}
                change={(value) => {
                  setView(value);
                  localStorage.setItem('nt-board-view', value);
                }}
              />
              <div className="board-toolbar">
                <ListFilter size={16} aria-hidden="true" />
                <select
                  aria-label="Filter by merchant"
                  value={merchant ?? ''}
                  onChange={(event) => setMerchant(event.target.value || null)}
                >
                  <option value="">All merchants</option>
                  {catalog.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.merchant}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by status"
                  value={lane ?? ''}
                  onChange={(event) =>
                    setLane(event.target.value ? (event.target.value as LaneId) : null)
                  }
                >
                  <option value="">All statuses</option>
                  {lanes.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.title}
                    </option>
                  ))}
                </select>
                {(lane || merchant || label || filter) && (
                  <button className="link" onClick={reset}>
                    Clear filters
                  </button>
                )}
                {label && (
                  <button className="filter-label" onClick={() => setLabel(null)}>
                    Label: {label} <X size={13} />
                  </button>
                )}
                {health && (
                  <span className="result-count" role="status">
                    {shown.length} {shown.length === 1 ? 'ticket' : 'tickets'}
                  </span>
                )}
              </div>
            </>
          )}
          <div className={'page-body' + (inbox ? ' board-body' : '')}>
            {err && (
              <div className="alert" role="alert">
                {err}{' '}
                <button className="quiet" onClick={() => run(async () => {})}>
                  Refresh
                </button>
              </div>
            )}
            {health?.missing.length ? (
              <details className="config">
                <summary>External services need configuration</summary>
                <p>
                  Set {health.missing.join(', ')} in the backend environment and restart the API.
                </p>
              </details>
            ) : null}
            {loading ? (
              <p role="status">Loading workspace…</p>
            ) : (
              <>
                {inbox && health && (
                  <>
                    <ContextSummary tickets={items} show={() => navigate('Meko context')} />
                    <TicketBoard
                      tickets={shown}
                      catalog={catalog}
                      view={view}
                      lane={lane}
                      selected={id}
                      onOpen={open}
                      onMove={moveOnBoard}
                      onCreate={() => {
                        setRelated(null);
                        composeTicket(true);
                      }}
                      filtered={Boolean(lane || merchant || label || needle)}
                      onReset={reset}
                    />
                  </>
                )}
                {page === 'Meko context' && <ContextLibrary tickets={items} open={openContext} />}
                {page === 'Human review' && (
                  <>
                    {reviewId && (
                      <button className="quiet" onClick={() => setReviewId(null)}>
                        Show all reviews
                      </button>
                    )}
                    <HumanReview
                      items={reviewId ? items.filter((t) => t.id === reviewId) : items}
                      busy={busy}
                      run={run}
                      open={open}
                    />
                  </>
                )}
                {page === 'Knowledge gaps' && <Gaps gaps={gaps} busy={busy} run={run} />}
                {page === 'Proof dashboard' && (
                  <React.Suspense fallback={<p>Loading measurements…</p>}>
                    <Proof />
                  </React.Suspense>
                )}
              </>
            )}
          </div>
        </main>
        {compose && (
          <Dialog
            title={related ? 'Create a related ticket' : 'New support ticket'}
            close={() => composeTicket(false)}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void run(() =>
                  submit(
                    String(f.get('title')),
                    String(f.get('description')),
                    String(f.get('customer')),
                    readOrganization(f),
                  ),
                );
              }}
            >
              <label>
                Merchant
                <select
                  name="customer"
                  defaultValue={related?.customer_id ?? merchant ?? undefined}
                >
                  {catalog.map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.merchant} · {s.region}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Subject
                <input required maxLength={160} name="title" defaultValue={related?.title} />
              </label>
              <label>
                Ticket description
                <textarea
                  required
                  maxLength={4000}
                  name="description"
                  defaultValue={related?.description}
                />
              </label>
              <OrganizationFields labels={related?.labels ?? []} />
              <button disabled={busy}>Submit ticket</button>
            </form>
          </Dialog>
        )}
        {library && (
          <Dialog
            title={simulation ? 'Simulate ticket' : 'Simulation library'}
            close={() => {
              showLibrary(false);
              setSimulation(null);
            }}
          >
            {simulation ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void run(() =>
                    submit(
                      simulation.title,
                      simulation.description,
                      simulation.id,
                      readOrganization(f),
                    ),
                  );
                }}
              >
                <button type="button" className="link" onClick={() => setSimulation(null)}>
                  ← All scenarios
                </button>
                <h3>{simulation.title}</h3>
                <p>
                  {simulation.merchant} · {simulation.region}
                </p>
                <p>{simulation.description}</p>
                <OrganizationFields
                  labels={simulation.labels}
                  deadline={new Date(Date.now() + simulation.deadlineHours * 3600000).toISOString()}
                />
                <button disabled={busy}>Submit simulation</button>
              </form>
            ) : (
              catalog.map((s) => (
                <button
                  className="ticketrow"
                  disabled={busy}
                  key={s.id}
                  onClick={() => setSimulation(s)}
                >
                  <span>
                    <small>
                      {s.merchant} · {s.region}
                    </small>
                    <strong>{s.title}</strong>
                    <small>
                      {s.labels.join(' · ')} · Due in {s.deadlineHours}h
                    </small>
                  </span>
                  <ArrowRight size={16} />
                </button>
              ))
            )}
          </Dialog>
        )}
        {id && (
          <TicketDetails
            key={id + initialTab}
            id={id}
            initialTab={initialTab}
            tickets={items}
            followUp={(ticket) => {
              open(null);
              setRelated(ticket);
              composeTicket(true);
            }}
            openContext={openContext}
            review={() => {
              navigate('Human review');
              setReviewId(id);
            }}
            merchantName={
              catalog.find(
                (entry) => entry.id === items.find((ticket) => ticket.id === id)?.customer_id,
              )?.merchant
            }
            close={() => open(null)}
            refresh={() => void reload()}
          />
        )}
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
