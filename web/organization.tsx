import { useEffect, useState } from 'react';
import { CalendarClock, Tag } from 'lucide-react';
import { api, type Case } from './api';

export function localDateTime(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export function readOrganization(form: FormData) {
  const labels = String(form.get('labels') ?? '')
    .split(',')
    .map((label) => label.trim())
    .filter(Boolean);
  const value = String(form.get('deadline') ?? '');
  return { labels, deadline: value ? new Date(value).toISOString() : null };
}
export function OrganizationFields({
  labels = [],
  deadline = null,
}: {
  labels?: readonly string[];
  deadline?: string | null;
}) {
  return (
    <>
      <label>
        Labels <span className="meta">Separate labels with commas</span>
        <input
          name="labels"
          defaultValue={labels.join(', ')}
          placeholder="e.g. checkout, urgent"
          maxLength={329}
        />
      </label>
      <label>
        Deadline{' '}
        <input type="datetime-local" name="deadline" defaultValue={localDateTime(deadline)} />
      </label>
    </>
  );
}
export function Deadline({ deadline, status }: { deadline: string | null; status: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  if (!deadline) return null;
  const due = new Date(deadline);
  const minutes = Math.ceil((due.getTime() - now) / 60000);
  const done = status === 'resolved';
  const overdue = due.getTime() < now;
  const urgency = done ? 'done' : overdue ? 'overdue' : minutes <= 1440 ? 'soon' : 'upcoming';
  const duration = (amount: number) =>
    amount < 60
      ? `${amount}m`
      : amount < 1440
        ? `${Math.ceil(amount / 60)}h`
        : `${Math.ceil(amount / 1440)}d`;
  const text = done
    ? 'Deadline'
    : overdue
      ? `Overdue by ${duration(Math.max(1, Math.ceil((now - due.getTime()) / 60000)))}`
      : minutes === 0
        ? 'Due now'
        : `Due in ${duration(minutes)}`;
  return (
    <span className={'deadline ' + urgency} title={due.toLocaleString()}>
      <CalendarClock size={13} />
      {text} · {due.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
    </span>
  );
}
export function OrganizationEditor({ ticket, refresh }: { ticket: Case; refresh: () => void }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="organization">
      <div className="sectiontitle">
        <h3>Labels and deadline</h3>
        <button
          className="quiet"
          onClick={() => {
            setError('');
            setEditing(!editing);
          }}
        >
          {editing ? 'Cancel' : 'Edit'}
        </button>
      </div>
      {editing ? (
        <form
          key={ticket.id}
          onSubmit={async (event) => {
            event.preventDefault();
            setSaving(true);
            setError('');
            try {
              await api(
                '/tickets/' + ticket.id + '/organization',
                readOrganization(new FormData(event.currentTarget)),
              );
              setEditing(false);
              refresh();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not save changes');
            } finally {
              setSaving(false);
            }
          }}
        >
          <OrganizationFields labels={ticket.labels} deadline={ticket.deadline} />
          {error && <p role="alert">{error}</p>}
          <button disabled={saving}>Save changes</button>
        </form>
      ) : (
        <>
          <div className="tags">
            {ticket.labels.length ? (
              ticket.labels.map((label) => (
                <span className="label-chip" key={label}>
                  <Tag size={12} />
                  {label}
                </span>
              ))
            ) : (
              <span className="meta">No labels</span>
            )}
          </div>
          {ticket.deadline ? (
            <Deadline deadline={ticket.deadline} status={ticket.status} />
          ) : (
            <p className="meta">No deadline</p>
          )}
        </>
      )}
    </div>
  );
}
