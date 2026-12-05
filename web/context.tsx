import { ArrowRight, BookOpen, Database, Layers, Share2 } from 'lucide-react';
import type { Case, ContextUse, Detail } from './api';

function originFor(hit: ContextUse, tickets: Case[]) {
  return tickets.find(
    (ticket) => ticket.id === hit.origin || (hit.id && ticket.memory_id === hit.id),
  );
}
function memoryState(ticket: Case) {
  if (ticket.review === 'rejected') return 'Excluded after review';
  if (ticket.shared) return 'Shared with team';
  return ticket.review === 'pending' ? 'Private · awaiting review' : 'Private · verified';
}
const sourceLabel = (source: string) =>
  ({
    memory: 'Agent memory',
    knowledge_base: 'Knowledge base',
    conversation: 'Conversation',
  })[source] ?? source;

type LibraryProps = { tickets: Case[]; open: (id: string) => void };
export function ContextLibrary({ tickets, open }: LibraryProps) {
  const memories = tickets.filter((ticket) => ticket.has_memory);
  const uses = tickets.filter((consumer) =>
    consumer.used_context?.some((hit) => {
      const origin = originFor(hit, tickets);
      return origin && origin.id !== consumer.id;
    }),
  );
  return (
    <div className="context-library">
      <p className="context-intro">
        A specialist saves an evidence-backed fix in Meko. Human review makes it eligible to share.
        Later tickets show which earlier fixes a specialist actually used.
      </p>
      <h2>
        <Database size={17} /> Resolution memories
      </h2>
      {memories.length ? (
        memories.map((ticket) => (
          <button className="context-row" key={ticket.id} onClick={() => open(ticket.id)}>
            <span>
              <strong>{ticket.title}</strong>
              <small>
                {ticket.agent} · NT-{ticket.id.slice(0, 8)}
              </small>
            </span>
            <span className="badge">{memoryState(ticket)}</span>
            <ArrowRight size={15} />
          </button>
        ))
      ) : (
        <p>No specialist has saved a resolution yet. Run a ticket from the inbox to start.</p>
      )}
      <h2>
        <Share2 size={17} /> Used on another ticket
      </h2>
      {uses.length ? (
        uses.map((consumer) => (
          <div key={consumer.id} className="handoff">
            {consumer.used_context?.map((hit, i) => {
              const origin = originFor(hit, tickets);
              if (!origin || origin.id === consumer.id) return null;
              return (
                <div key={i}>
                  <button className="link" onClick={() => open(origin.id)}>
                    {origin.title}
                  </button>
                  <span className="meta">
                    {' '}
                    {origin.agent} → {consumer.agent ?? 'Specialist'} ·{' '}
                    {hit.sharedAtSearch ? 'Shared knowledge base' : sourceLabel(hit.source)}
                  </span>
                </div>
              );
            })}
            <button className="context-row" onClick={() => open(consumer.id)}>
              <strong>{consumer.title}</strong>
              <span className="badge">{consumer.policy}</span>
              <ArrowRight size={15} />
            </button>
          </div>
        ))
      ) : (
        <p>
          No later ticket has cited a resolution from this desk yet. After sharing a memory, submit
          a related ticket and check what its specialist used.
        </p>
      )}
    </div>
  );
}

export function TicketContext({
  ticket,
  tickets,
  open,
  review,
  followUp,
}: LibraryProps & { ticket: Detail; review: () => void; followUp: () => void }) {
  const recorded = tickets.find((row) => row.id === ticket.id);
  const search = ticket.events.filter((event) => event.stage === 'search').at(-1);
  const candidates = Array.isArray(search?.detail.items) ? search.detail.items : [];
  const used = recorded?.used_context ?? [];
  const check = ticket.events.filter((event) => event.stage === 'applicability').at(-1);
  const memory = typeof ticket.data.memoryId === 'string' ? ticket.data.memoryId : null;
  return (
    <div className="ticket-context">
      <h3>
        <BookOpen size={15} /> Context consulted
      </h3>
      <p>
        {search
          ? `Meko returned ${candidates.length} search result${candidates.length === 1 ? '' : 's'} to ${search.agent}.`
          : 'No completed context search recorded.'}
        {ticket.policy && ' Final decision: ' + ticket.policy + '.'}
      </p>
      {candidates.length > 0 && (
        <details>
          <summary>Search results ({candidates.length})</summary>
          {candidates.map((hit, i) => (
            <div className="context-hit" key={i}>
              <strong>{sourceLabel(String(hit.source))}</strong>
              <small>
                {[
                  hit.agent,
                  typeof hit.score === 'number'
                    ? hit.score.toFixed(2) + ' match score'
                    : 'Unscored',
                  hit.excluded ? 'Excluded' : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
              <pre>{String(hit.text ?? '')}</pre>
            </div>
          ))}
        </details>
      )}
      {check && (
        <p>
          <strong>
            {check.detail.accepted ? 'Prior fix matched current evidence' : 'Prior fix ruled out'}
          </strong>
          <br />
          {String(check.detail.reason ?? '')}
          {check.detail.evidenceQuote ? (
            <>
              {' '}
              · <q>{String(check.detail.evidenceQuote)}</q>
            </>
          ) : null}
        </p>
      )}
      {used.length ? (
        <ul>
          {used.map((hit, i) => {
            const origin = originFor(hit, tickets);
            return (
              <li key={i}>
                {hit.sharedAtSearch ? 'Shared knowledge base' : sourceLabel(hit.source)}
                {origin && origin.id !== ticket.id ? (
                  <>
                    {' '}
                    ·{' '}
                    <button className="link" onClick={() => open(origin.id)}>
                      {origin.title}
                    </button>
                  </>
                ) : (
                  <small> · {hit.id || 'Source ID unavailable'}</small>
                )}
                {hit.agent && <small> · {hit.agent}</small>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="meta">No earlier context cited in the recorded diagnosis.</p>
      )}
      <h3>
        <Database size={15} /> Saved for future tickets
      </h3>
      {memory ? (
        <>
          <span className="badge">{memoryState(ticket)}</span>
          <p>{ticket.agent} saved this resolution to Meko.</p>
          <details open>
            <summary>Saved resolution text</summary>
            <pre>{String(ticket.data.memoryText ?? 'No local copy recorded.')}</pre>
          </details>
          <dl className="facts">
            <dt>Memory ID</dt>
            <dd>{memory}</dd>
            {typeof ticket.data.artifact === 'string' && (
              <>
                <dt>Artifact SHA-256</dt>
                <dd>{ticket.data.artifact}</dd>
              </>
            )}
            {typeof ticket.data.conversation === 'string' && (
              <>
                <dt>Conversation</dt>
                <dd>{ticket.data.conversation}</dd>
              </>
            )}
          </dl>
          {!ticket.shared && ticket.review !== 'rejected' && ticket.status === 'resolved' && (
            <button className="quiet" onClick={review}>
              {ticket.review === 'pending' ? 'Review this memory' : 'Review sharing options'}
            </button>
          )}
          {ticket.shared && (
            <button className="quiet" onClick={followUp}>
              Create a related ticket
            </button>
          )}
        </>
      ) : (
        <p>
          {ticket.status === 'needs_reconciliation'
            ? 'The Meko write was interrupted. Check the remote records before retrying.'
            : 'No confirmed Meko memory for this ticket. A specialist saves a fix after checking it against current merchant evidence.'}
        </p>
      )}
      {ticket.usage.some((call) => call.kind === 'meko') && (
        <details className="tool-receipts">
          <summary>Recorded Meko tool calls</summary>
          <ul>
            {ticket.usage
              .filter((call) => call.kind === 'meko')
              .map((call, i) => (
                <li key={i}>
                  <code>{String(call.operation)}</code>
                  <small>{String(call.agent)}</small>
                </li>
              ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function ContextSummary({ tickets, show }: { tickets: Case[]; show: () => void }) {
  const saved = tickets.filter((t) => t.has_memory && t.review !== 'rejected');
  const shared = saved.filter((t) => t.shared).length;
  return (
    <button className="context-summary" onClick={show}>
      <Layers size={16} />
      <strong>Meko context</strong>
      <span>
        {saved.length - shared} private · {shared} shared
      </span>
      <ArrowRight size={14} />
    </button>
  );
}
