import { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from 'recharts';
import { api } from './api';
import type { metrics } from '../server/metrics';
type Metrics = Awaited<ReturnType<typeof metrics>>;
const pct = (n: number | null) => (n === null ? '—' : (n * 100).toFixed(1) + '%');
const num = (n: number | null | undefined) =>
  n == null ? '—' : n.toLocaleString(undefined, { maximumFractionDigits: 1 });
export function Proof() {
  const [m, set] = useState<Metrics>(),
    [error, fail] = useState(''),
    [connection, describe] = useState<{
      name: string;
      grant: string;
      shared: number;
      tools: string[];
      restFallbacks: string[];
    }>(),
    [busy, working] = useState(false);
  const refresh = () =>
    api<Metrics>('/metrics')
      .then((data) => {
        set(data);
        fail('');
      })
      .catch((e) => fail(e.message));
  useEffect(() => {
    void refresh();
  }, []);
  if (!m)
    return (
      <p role="status">
        {error || 'Loading measurements…'} {error && <button onClick={refresh}>Retry</button>}
      </p>
    );
  const ev = m.evaluation;
  const stats = [
    ['Tickets resolved', num(m.resolved)],
    ['Repeat issues detected', num(m.repeat)],
    ['Resolution reuse', pct(m.reuse)],
    ['Mean resolution time', m.seconds === null ? '—' : num(m.seconds) + ' s'],
    ['Human-verified memories', num(m.verified)],
    ['Knowledge gaps closed', num(m.closed)],
  ];
  return (
    <>
      <div className="stats">
        {stats.map(([name, v]) => (
          <div className="stat" key={name}>
            <span>{name}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <article>
        <h2>Evaluation results</h2>
        {!ev ? (
          <p>
            No completed evaluation. Comparative savings and false-reuse rate require a confirmed
            84-case run.
          </p>
        ) : (
          <>
            <p>
              {ev.run.model} · {new Date(ev.run.completed_at).toLocaleString()}
            </p>
            <div className="stats">
              {[
                ['Tokens saved', ev.savings.tokens],
                ['LLM calls saved', ev.savings.llm],
                ['SQL calls saved', ev.savings.sql],
              ].map(([k, v]) => (
                <div className="stat" key={String(k)}>
                  <span>{k}</span>
                  <strong>{num(v as number | null)}</strong>
                </div>
              ))}
            </div>
            <p>
              False-reuse rate {pct(ev.falseReuse)}. Savings compare stateless and Meko runs on the
              same cases.
            </p>
            <div className="chart">
              <ResponsiveContainer>
                <BarChart data={ev.arms}>
                  <CartesianGrid vertical={false} strokeDasharray="3 5" />
                  <XAxis dataKey="arm" />
                  <YAxis />
                  <Tooltip />
                  <Bar isAnimationActive={false} dataKey="input" stackId="tokens" fill="var(--accent)" name="Input tokens" />
                  <Bar isAnimationActive={false} dataKey="output" stackId="tokens" fill="var(--chart-secondary)" name="Output tokens" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="tablewrap">
              <table>
                <thead>
                  <tr>
                    {[
                      'Arm',
                      'Accuracy',
                      'Reuse',
                      'First tokens',
                      'Repeat tokens',
                      'Mean latency',
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ev.arms.map((a, i) => (
                    <tr key={a.arm}>
                      <td>{['A · Stateless', 'B · Context stuffing', 'C · Meko'][i]}</td>
                      <td>{pct(a.accuracy)}</td>
                      <td>{pct(a.reuse)}</td>
                      <td>{num(a.firstTokens)}</td>
                      <td>{num(a.repeatTokens)}</td>
                      <td>{num(a.latencyMs)} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </article>
      <article>
        <h2>Agent learning activity</h2>
        {m.agents.length ? (
          <div className="chart">
            <ResponsiveContainer>
              <BarChart data={m.agents}>
                <XAxis dataKey="agent" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar isAnimationActive={false} dataKey="resolved" fill="var(--accent)" />
                <Bar isAnimationActive={false} dataKey="shared" fill="var(--chart-secondary)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p>No agent has recorded a resolution yet.</p>
        )}
      </article>
      <article>
        <div className="sectiontitle">
          <h2>Meko usage</h2>
          <button
            className="quiet"
            disabled={busy}
            onClick={async () => {
              working(true);
              try {
                describe(await api('/meko'));
                fail('');
              } catch (e) {
                fail((e as Error).message);
              } finally {
                working(false);
              }
            }}
          >
            Inspect connection
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {connection && (
          <p>
            {connection.name} · {connection.grant} · {connection.tools.length} discovered tools ·{' '}
            {connection.shared} shared memories
            {connection.restFallbacks.length > 0 && (
              <> · Meko REST fallback for {connection.restFallbacks.join(', ')}</>
            )}
          </p>
        )}
        <p>
          Locally observed successful calls across runs. Free allowances apply to the whole account
          for its lifetime. Searchable turns are an upper estimate.
        </p>
        <table>
          <thead>
            <tr>
              <th>Meter</th>
              <th>Observed</th>
              <th>Free allowance</th>
            </tr>
          </thead>
          <tbody>
            {m.localUsage.map((r) => (
              <tr key={r.name}>
                <td>{r.name.replaceAll('_', ' ')}</td>
                <td>{r.count}</td>
                <td>{num(r.limit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </article>
    </>
  );
}
