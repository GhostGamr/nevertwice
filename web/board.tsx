import { useLayoutEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDot,
  CircleX,
  Columns3,
  ChevronUp,
  ChevronDown,
  Ellipsis,
  List,
  Plus,
  SquareCheck,
} from 'lucide-react';
import { Deadline } from './organization';
import { pointerMotion } from './motion';
import type { Case, Scenario } from './api';

export const lanes = [
  { id: 'queued', title: 'Queued', icon: Circle },
  { id: 'processing', title: 'In progress', icon: CircleDot },
  { id: 'attention', title: 'Needs attention', icon: CircleAlert },
  { id: 'resolved', title: 'Resolved', icon: CircleCheck },
] as const;
export type LaneId = (typeof lanes)[number]['id'];
export type ViewMode = 'kanban' | 'list';

export function laneFor(status: string): LaneId {
  if (status === 'in_progress') return 'processing';
  if (status === 'queued' || status === 'processing' || status === 'resolved') return status;
  return 'attention';
}

export function ViewSwitch({
  view,
  change,
}: {
  view: ViewMode;
  change: (value: ViewMode) => void;
}) {
  return (
    <div className="layout-switch" role="group" aria-label="Ticket layout">
      {(
        [
          { value: 'kanban', label: 'Board', icon: Columns3 },
          { value: 'list', label: 'List', icon: List },
        ] as const
      ).map(({ value, label, icon: Icon }) => (
        <button key={value} aria-pressed={view === value} onClick={() => change(value)}>
          <Icon size={14} /> {label}
        </button>
      ))}
    </div>
  );
}

type BoardProps = {
  tickets: Case[];
  catalog: Scenario[];
  view: ViewMode;
  lane: LaneId | null;
  selected: string | null;
  onOpen: (id: string) => void;
  onMove: (ticket: Case, lane: LaneId) => Promise<void>;
  onCreate: () => void;
  filtered: boolean;
  onReset: () => void;
};

export function TicketBoard({
  tickets,
  catalog,
  view,
  lane,
  selected,
  onOpen,
  onMove,
  onCreate,
  filtered,
  onReset,
}: BoardProps) {
  type LaneOrder = Partial<Record<LaneId, string[]>>;
  const [order, setOrder] = useState<LaneOrder>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('nt-ticket-order') ?? '{}');
      return Object.fromEntries(
        lanes.flatMap(({ id }) =>
          Array.isArray(saved?.[id])
            ? [[id, saved[id].filter((key: unknown) => typeof key === 'string')]]
            : [],
        ),
      );
    } catch {
      return {};
    }
  });
  const [dragged, setDragged] = useState<{ id: string; lane: LaneId } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [hoverLane, setHoverLane] = useState<LaneId | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [moveError, setMoveError] = useState('');
  const finishDrag = () => {
    setDropTarget(null);
    setHoverLane(null);
    setDragged(null);
  };
  async function transfer(ticket: Case, destination: LaneId) {
    if (moving) return;
    setMoveError('');
    setMoving(ticket.id);
    try {
      await onMove(ticket, destination);
      announce(
        ticket.title + ' moved to ' + lanes.find((entry) => entry.id === destination)?.title,
      );
    } catch (e) {
      setMoveError(e instanceof Error ? e.message : 'Could not move the ticket. Try again.');
    } finally {
      setMoving(null);
    }
  }
  const [announcement, announce] = useState('');
  const boardRef = useRef<HTMLDivElement>(null);
  const previousTops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    if (previousTops.current.size && pointerMotion()) {
      boardRef.current?.querySelectorAll<HTMLElement>('[data-ticket-id]').forEach((card) => {
        const top = previousTops.current.get(card.dataset.ticketId!);
        if (top === undefined) return;
        const offset = top - card.getBoundingClientRect().top;
        if (Math.abs(offset) > 1)
          card.animate([{ transform: 'translateY(' + offset + 'px)' }, { transform: 'none' }], {
            duration: 185,
            easing: 'cubic-bezier(.23,1,.32,1)',
          });
      });
    }
    previousTops.current.clear();
  }, [order]);
  function move(group: Case[], laneId: LaneId, source: string, target: string) {
    const ids = group.map((ticket) => ticket.id);
    const from = ids.indexOf(source);
    const to = ids.indexOf(target);
    if (from < 0 || to < 0 || from === to) return;
    if (pointerMotion()) {
      boardRef.current?.querySelectorAll<HTMLElement>('[data-ticket-id]').forEach((card) => {
        previousTops.current.set(card.dataset.ticketId!, card.getBoundingClientRect().top);
        card.getAnimations().forEach((animation) => animation.cancel());
      });
    }
    ids.splice(from, 1);
    ids.splice(to, 0, source);
    const next = { ...order, [laneId]: ids };
    setOrder(next);
    localStorage.setItem('nt-ticket-order', JSON.stringify(next));
    announce('Ticket moved to position ' + (to + 1) + ' of ' + ids.length);
  }
  const visibleLanes = lanes.filter((entry) => !lane || entry.id === lane);
  return (
    <>
      <span className="sr-only" role="status">
        {announcement}
      </span>
      {moveError && (
        <div className="alert" role="alert">
          {moveError}{' '}
          <button className="quiet" onClick={() => setMoveError('')}>
            Dismiss
          </button>
        </div>
      )}
      {filtered && tickets.length === 0 && (
        <div className="no-matches" role="status">
          No matching tickets{' '}
          <button className="quiet" onClick={onReset}>
            Clear filters
          </button>
        </div>
      )}
      <div
        ref={boardRef}
        className={'ticket-board ' + view}
        aria-label={view === 'kanban' ? 'Ticket board' : 'Ticket list'}
      >
        {visibleLanes.map(({ id, title, icon: Icon }) => {
          const positions = new Map(order[id]?.map((key, index) => [key, index]));
          const group = tickets
            .filter((ticket) => laneFor(ticket.status) === id)
            .sort((a, b) => (positions.get(a.id) ?? -1) - (positions.get(b.id) ?? -1));
          const reorderable = view === 'kanban' && !filtered && group.length > 1;
          return (
            <section
              className={'lane ' + id}
              key={id}
              aria-label={title}
              data-receiving={hoverLane === id || undefined}
              onDragOver={(event) => {
                if (!dragged || dragged.lane === id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setHoverLane(id);
                setDropTarget(null);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                  setHoverLane(null);
              }}
              onDrop={(event) => {
                if (!dragged || dragged.lane === id) return;
                event.preventDefault();
                const ticket = tickets.find((t) => t.id === dragged.id);
                finishDrag();
                if (ticket) void transfer(ticket, id);
              }}
            >
              <div className="lane-head">
                <Icon size={15} className={'lane-icon ' + id} />
                <h2>{title}</h2>
                <span className="count">{group.length}</span>
              </div>
              <div className="cards">
                {group.map((ticket, index) => {
                  const merchant = catalog.find((entry) => entry.id === ticket.customer_id);
                  const canMove =
                    !['processing', 'needs_reconciliation'].includes(ticket.status) && !moving;
                  const specialist = ticket.agent?.replace(/^nt-/, '').replaceAll('_', ' ');
                  return (
                    <div className="card-wrap" data-ticket-id={ticket.id} key={ticket.id}>
                      <button
                        className={'ticket-card' + (selected === ticket.id ? ' selected' : '')}
                        aria-current={selected === ticket.id || undefined}
                        onClick={() => onOpen(ticket.id)}
                        draggable={canMove && view === 'kanban'}
                        aria-busy={moving === ticket.id}
                        data-drop-target={dropTarget === ticket.id || undefined}
                        aria-description={
                          canMove
                            ? 'Drag between columns or use Ticket actions to change status.'
                            : undefined
                        }
                        onKeyDown={(event) => {
                          if (
                            !reorderable ||
                            !event.altKey ||
                            !['ArrowUp', 'ArrowDown'].includes(event.key)
                          )
                            return;
                          event.preventDefault();
                          const neighbor = group[index + (event.key === 'ArrowUp' ? -1 : 1)];
                          if (neighbor) move(group, id, ticket.id, neighbor.id);
                        }}
                        onDragStart={(event) => {
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', ticket.id);
                          setDragged({ id: ticket.id, lane: id });
                        }}
                        onDragOver={(event) => {
                          if (dragged?.lane !== id || dragged.id === ticket.id) return;
                          event.preventDefault();
                          setDropTarget(ticket.id);
                        }}
                        onDrop={(event) => {
                          if (dragged?.lane !== id) return;
                          if (reorderable) {
                            event.preventDefault();
                            move(group, id, dragged.id, ticket.id);
                          }
                          setDropTarget(null);
                          setDragged(null);
                        }}
                        onDragEnd={finishDrag}
                      >
                        <strong>{ticket.title}</strong>
                        <span className="ticket-chips">
                          <span className="merchant-chip">
                            <Building2 size={12} />
                            {merchant?.merchant ?? ticket.customer_id}
                          </span>
                          {ticket.labels.map((label) => (
                            <span className="label-chip" key={label}>
                              {label}
                            </span>
                          ))}
                          {id === 'attention' && (
                            <span className="exception">
                              <CircleX size={12} />
                              {ticket.status.replaceAll('_', ' ')}
                            </span>
                          )}
                          {ticket.has_memory && !ticket.shared && ticket.review !== 'rejected' && (
                            <span>Private memory</span>
                          )}
                          {ticket.status === 'in_progress' && <span>Operator working</span>}
                          {ticket.shared && (
                            <span>
                              <Check size={12} />
                              Shared
                            </span>
                          )}
                        </span>
                        {ticket.deadline && (
                          <Deadline deadline={ticket.deadline} status={ticket.status} />
                        )}
                        <span className="card-footer">
                          <span className="ticket-key">
                            <SquareCheck size={14} /> NT-{ticket.id.slice(0, 8)}
                          </span>
                          {specialist && (
                            <span className="owner" title={ticket.agent ?? undefined}>
                              <span className="owner-mark" aria-hidden="true">
                                {specialist.slice(0, 1)}
                              </span>
                              {specialist}
                            </span>
                          )}
                        </span>
                      </button>
                      {(canMove || reorderable) && (
                        <details
                          className="rank-tools"
                          onBlur={(event) => {
                            if (!event.currentTarget.contains(event.relatedTarget))
                              event.currentTarget.open = false;
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Escape') {
                              event.currentTarget.open = false;
                              event.currentTarget.querySelector('summary')?.focus();
                            }
                          }}
                        >
                          <summary
                            aria-label={'Ticket actions for ' + ticket.title}
                            title="Ticket actions"
                          >
                            <Ellipsis size={16} />
                          </summary>
                          <div>
                            {canMove &&
                              lanes
                                .filter((entry) => entry.id !== id)
                                .map((entry) => (
                                  <button
                                    key={entry.id}
                                    className="quiet"
                                    onClick={(event) => {
                                      event.currentTarget.closest('details')!.open = false;
                                      void transfer(ticket, entry.id);
                                    }}
                                  >
                                    <entry.icon size={14} />
                                    Move to {entry.title}
                                  </button>
                                ))}
                            {reorderable && (
                              <>
                                <button
                                  className="quiet"
                                  disabled={index === 0}
                                  onClick={(event) => {
                                    const menu = event.currentTarget.closest('details')!;
                                    menu.open = false;
                                    menu.querySelector('summary')?.focus();
                                    move(group, id, ticket.id, group[index - 1].id);
                                  }}
                                >
                                  <ChevronUp size={14} />
                                  Move up
                                </button>
                                <button
                                  className="quiet"
                                  disabled={index === group.length - 1}
                                  onClick={(event) => {
                                    const menu = event.currentTarget.closest('details')!;
                                    menu.open = false;
                                    menu.querySelector('summary')?.focus();
                                    move(group, id, ticket.id, group[index + 1].id);
                                  }}
                                >
                                  <ChevronDown size={14} />
                                  Move down
                                </button>
                              </>
                            )}
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })}
                {id === 'queued' ? (
                  <button className="lane-create" onClick={onCreate}>
                    <Plus size={14} /> New ticket
                  </button>
                ) : (
                  group.length === 0 && (
                    <p className="lane-empty">
                      {
                        {
                          processing: 'No tickets being processed',
                          attention: 'No tickets need attention',
                          resolved: 'Resolved tickets appear here',
                        }[id]
                      }
                    </p>
                  )
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
