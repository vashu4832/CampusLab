import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type Unit } from "../api";
type Row = {
  id: string;
  assignmentId: string;
  submittedAt: string;
  student: string;
  subject: string;
  title: string;
  state: string;
};
export function ReviewQueue({
  base,
  subjects,
  onSelect,
}: {
  base: string;
  subjects: Unit[];
  onSelect: (assignment: string, attempt: string) => void;
}) {
  const [filters, set] = useState({
      student: "",
      subject: "",
      batch: "",
      state: "",
      order: "newest",
    }),
    [page, turn] = useState(1);
  const batches=useQuery({queryKey:[base,"teaching-batches"],queryFn:()=>api<{id:string;name:string}[]>(base+"/teaching-batches")});
  const params = new URLSearchParams(
    Object.entries(filters).filter(([, v]) => v),
  );
  params.set("page", String(page));
  const query = useQuery({
    queryKey: [base, "reviews", params.toString()],
    queryFn: () => api<Row[]>(base + "/review-queue?" + params),
  });
  const update = (key: string, value: string) => {
    set({ ...filters, [key]: value });
    turn(1);
  };
  return (
    <section>
      <h2>Evaluation queue</h2>
      <div className="filters">
        <label>
          Student name
          <input
            value={filters.student}
            onChange={(e) => update("student", e.target.value)}
          />
        </label>
        <label>
          Filter subject
          <select
            value={filters.subject}
            onChange={(e) => update("subject", e.target.value)}
          >
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Filter batch
          <select
            value={filters.batch}
            onChange={(e) => update("batch", e.target.value)}
          >
            <option value="">All batches</option>
            {batches.data?.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label>
          Evaluation status
          <select
            value={filters.state}
            onChange={(e) => update("state", e.target.value)}
          >
            <option value="">All statuses</option>
            {[
              "PENDING",
              "DRAFT",
              "FINAL",
              "PUBLISHED",
              "RESUBMISSION_REQUESTED",
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Sort submissions
          <select
            value={filters.order}
            onChange={(e) => update("order", e.target.value)}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>
      </div>
      {query.error && <p role="alert">{query.error.message}</p>}
      {query.isPending ? (
        <p>Loading submissions…</p>
      ) : query.data?.length === 0 ? (
        <p>No submissions match these filters.</p>
      ) : (
        query.data?.slice(0, 20).map((r) => (
          <article key={r.id}>
            <strong>{r.student}</strong> · {r.title} · {r.subject} · {r.state}{" "}
            <button onClick={() => onSelect(r.assignmentId, r.id)}>
              Review receipt
            </button>
          </article>
        ))
      )}
      <nav>
        <button disabled={page === 1} onClick={() => turn(page - 1)}>
          Previous
        </button>
        <span>Page {page}</span>
        <button
          disabled={(query.data?.length ?? 0) <= 20}
          onClick={() => turn(page + 1)}
        >
          Next
        </button>
      </nav>
    </section>
  );
}
