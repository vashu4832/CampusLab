import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, type Unit } from "./api";
type Overview = {
  activity: {
    expected: number;
    completed: number;
    engaged: number;
    testPass: number | null;
  };
  attendanceTrend: { week: string; percentage: number; records: number }[];
  workload: { name: string; reviews: number }[];
  totals: Record<string, number | null>;
  deadlines: { id: string; title: string; subject: string; dueAt: string }[];
  upcoming: {
    id: string;
    assignmentId: string;
    title: string;
    state: string;
    startsAt: string;
  }[];
  feedback: {
    assignmentId: string;
    attemptId: string;
    title: string;
    feedback: string;
    points: number;
    maximum: number;
    state: string;
  }[];
  trend: { week: string; submissions: number }[];
  performance: {
    subject: string;
    cohort: string;
    submissions: number;
    percentage: number | null;
  }[];
  people: { roleName: string; _count: number }[];
  structure: { kind: string; _count: number }[];
};
type Notice = {
  id: string;
  message: string;
  assignmentId?: string;
  attemptId?: string;
  readAt?: string;
  deliverAt: string;
};
const practical = (id: string, attempt?: string) =>
  "?practical=" +
  encodeURIComponent(id) +
  (attempt ? "&attempt=" + encodeURIComponent(attempt) : "") +
  "#practicals";
function Inbox({ base, admin }: { base: string; admin: boolean }) {
  const [page, setPage] = useState(1),
    [message, setMessage] = useState(""),
    cache = useQueryClient();
  const path = base + "/notifications",
    query = useQuery({
      queryKey: [path, page],
      queryFn: () =>
        api<{ rows: Notice[]; unread: number }>(path + "?page=" + page),
      refetchInterval: 30000,
    });
  const change = useMutation({
    mutationFn: async (n: Notice | null) => {
      if (n) await api(path + "/" + n.id, "PATCH", { read: !n.readAt });
      else {
        await api(base + "/announcements", "POST", { message });
        setMessage("");
      }
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: [path] }),
  });
  return (
    <details className="inbox">
      <summary>
        Notifications {query.data && <span>{query.data.unread} unread</span>}
      </summary>
      {admin && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            change.mutate(null);
          }}
        >
          <label>
            Institution announcement
            <textarea
              required
              maxLength={1200}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <button disabled={change.isPending}>Publish announcement</button>
        </form>
      )}
      {query.data?.rows.length === 0 && <p>Your inbox is empty.</p>}
      {query.data?.rows.slice(0, 20).map((n) => (
        <article key={n.id}>
          <time>{new Date(n.deliverAt).toLocaleString()}</time>
          <p>
            {n.assignmentId && !admin ? (
              <Link to={practical(n.assignmentId, n.attemptId)}>
                {n.message}
              </Link>
            ) : (
              n.message
            )}
          </p>
          <button onClick={() => change.mutate(n)} disabled={change.isPending}>
            {n.readAt ? "Mark unread" : "Mark read"}
          </button>
        </article>
      ))}
      <nav>
        <button disabled={page === 1} onClick={() => setPage(page - 1)}>
          Previous notices
        </button>
        <button
          disabled={(query.data?.rows.length ?? 0) <= 20}
          onClick={() => setPage(page + 1)}
        >
          Next notices
        </button>
      </nav>
      {(query.error || change.error) && (
        <p role="alert">{(query.error ?? change.error)?.message}</p>
      )}
    </details>
  );
}
export function Dashboard({
  base,
  admin,
  faculty,
  units,
}: {
  base: string;
  admin: boolean;
  faculty: boolean;
  units: Unit[];
}) {
  const [days, setDays] = useState(30),
    [subject, select] = useState(""),
    [batch, setBatch] = useState("");
  const filters = new URLSearchParams({ days: String(days) });
  if (subject) filters.set("subject", subject);
  if (batch) filters.set("batch", batch);
  const query = useQuery({
      queryKey: [base, "overview", filters.toString()],
      queryFn: () => api<Overview>(base + "/overview?" + filters),
      refetchInterval: 30000,
    }),
    d = query.data;
  const labels: Record<string, string> = {
    subjects: "Subjects",
    submissions: "Submitted attempts",
    pending:
      faculty || admin ? "Awaiting evaluation" : "Attempts awaiting feedback",
    attendance: "Attendance (%)",
    performance: "Published average (%)",
    workspaces: "Active workspaces",
  };
  return (
    <section id="overview">
      <div className="section-head">
        <h1>
          {admin
            ? "Institution overview"
            : faculty
              ? "Teaching overview"
              : "My learning"}
        </h1>
        <Inbox base={base} admin={admin} />
      </div>
      <div className="filters">
        <label>
          Activity period
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {[7, 30, 90, 365].map((n) => (
              <option key={n} value={n}>
                Last {n} days
              </option>
            ))}
          </select>
        </label>
        <label>
          Overview subject
          <select value={subject} onChange={(e) => select(e.target.value)}>
            <option value="">All subjects</option>
            {units
              .filter((u) => u.kind === "SUBJECT")
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
          </select>
        </label>
        {admin && (
          <label>
            Batch
            <select value={batch} onChange={(e) => setBatch(e.target.value)}>
              <option value="">All batches</option>
              {units
                .filter((u) => u.kind === "BATCH")
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>
      {query.isPending ? (
        <p role="status">Loading academic activity…</p>
      ) : query.error ? (
        <p role="alert">{query.error.message}</p>
      ) : (
        d && (
          <>
            <dl className="metrics">
              {Object.entries(labels).map(([key, label]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{d.totals[key] ?? "—"}</dd>
                </div>
              ))}
            </dl>
            <div className="overview-grid">
              <article>
                <h2>
                  {faculty || admin ? "Upcoming deadlines" : "Work to submit"}
                </h2>
                {!d.deadlines.length && <p>No upcoming work.</p>}
                {d.deadlines.map((a) => (
                  <p key={a.id}>
                    {admin ? (
                      a.title
                    ) : (
                      <Link to={practical(a.id)}>{a.title}</Link>
                    )}
                    <small>
                      {a.subject} · {new Date(a.dueAt).toLocaleDateString()}
                    </small>
                  </p>
                ))}
              </article>
              <article>
                <h2>Laboratory schedule</h2>
                {!d.upcoming.length && <p>No upcoming sessions.</p>}
                {d.upcoming.map((l) => (
                  <p key={l.id}>
                    {admin ? (
                      l.title
                    ) : (
                      <Link to={practical(l.assignmentId)}>{l.title}</Link>
                    )}
                    <small>
                      {new Date(l.startsAt).toLocaleString()} · {l.state}
                    </small>
                  </p>
                ))}
              </article>
              <article>
                <h2>
                  {faculty || admin
                    ? "Recent evaluations"
                    : "Marks and feedback"}
                </h2>
                {!d.feedback.length && <p>No evaluations in this period.</p>}
                {d.feedback.map((g) => (
                  <p key={g.attemptId}>
                    {admin ? (
                      g.title
                    ) : (
                      <Link to={practical(g.assignmentId, g.attemptId)}>
                        {g.title}
                      </Link>
                    )}{" "}
                    · {g.points}/{g.maximum}
                    <small>{g.feedback}</small>
                  </p>
                ))}
              </article>
              <article>
                <h2>Weekly submissions</h2>
                {!d.trend.length && <p>No submissions in this period.</p>}
                {d.trend.map((w) => (
                  <div className="bar-row" key={w.week}>
                    <time>{w.week}</time>
                    <meter
                      min={0}
                      max={Math.max(...d.trend.map((x) => x.submissions))}
                      value={w.submissions}
                    />
                    <b>{w.submissions}</b>
                  </div>
                ))}
              </article>
            </div>
            <details>
              <summary>Academic performance</summary>
              <p>
                {d.activity.completed} of {d.activity.expected} due learner
                assignments completed · {d.activity.engaged} submitting learners
                · {d.activity.testPass ?? "—"}% automated checks passed
              </p>
              {d.attendanceTrend.map((v) => (
                <p key={v.week}>
                  Week of {v.week}: {v.percentage}% attendance across{" "}
                  {v.records} records
                </p>
              ))}
              {d.workload.map((v) => (
                <p key={v.name}>
                  {v.name} · {v.reviews} evaluated attempts
                </p>
              ))}
              {d.performance.length ? (
                <table>
                  <thead>
                    <tr>
                      <th>Subject</th>
                      <th>Group</th>
                      <th>Attempts</th>
                      <th>Average</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.performance.map((v, i) => (
                      <tr key={i}>
                        <td>{v.subject}</td>
                        <td>{v.cohort}</td>
                        <td>{v.submissions}</td>
                        <td>
                          {v.percentage === null ? "—" : v.percentage + "%"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p>No activity in this period.</p>
              )}
              <p>
                Mean time to published feedback:{" "}
                {d.totals.turnaroundHours ?? "—"} hours.
              </p>
            </details>
            {admin && (
              <article>
                <h2>Institution directory</h2>
                <dl className="metrics">
                  {[
                    ...d.people.map((v) => [v.roleName, v._count]),
                    ...d.structure.map((v) => [v.kind, v._count]),
                  ].map(([k, n]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{n}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            )}
          </>
        )
      )}
    </section>
  );
}
