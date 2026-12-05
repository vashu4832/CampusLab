import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
type Criterion = {
  name: string;
  instructions: string;
  maximum: number;
  weight: number;
};
type Rubric = {
  id: string;
  name: string;
  revision: number;
  published: boolean;
  criteria: Criterion[];
};
type Grade = {
  id: string;
  revision: number;
  state: string;
  points: string;
  maximum: number;
  scores: number[];
  rubric: Rubric;
  feedback: string;
  privateNotes?: string;
  createdAt: string;
  evaluator: { account: { name: string } };
};
const blank = (): Criterion => ({
  name: "",
  instructions: "",
  maximum: 10,
  weight: 100,
});
export function RubricEditor({
  base,
  subject,
}: {
  base: string;
  subject: string;
}) {
  const path = base + "/subjects/" + subject + "/rubrics",
    cache = useQueryClient();
  const list = useQuery({
    queryKey: [path],
    queryFn: () => api<Rubric[]>(path),
  });
  const [selected, select] = useState<Rubric | null>(null),
    [name, title] = useState(""),
    [items, set] = useState([blank()]);
  function load(r: Rubric | null) {
    select(r);
    title(r?.name ?? "");
    set(r?.criteria ?? [blank()]);
  }
  const change = useMutation({
    mutationFn: async (publish: boolean) => {
      if (items.reduce((n, c) => n + c.weight, 0) !== 100)
        throw Error("Criterion weights must total 100%.");
      if (selected)
        await api(base + "/rubrics/" + selected.id, "PATCH", {
          revision: selected.revision,
          name,
          criteria: items,
          publish,
        });
      else await api(path, "POST", { name, criteria: items });
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: [path] });
      load(null);
    },
  });
  return (
    <details>
      <summary>Evaluation rubrics</summary>
      <label>
        Rubric
        <select
          aria-label="Rubric"
          value={selected?.id ?? ""}
          onChange={(e) =>
            load(list.data?.find((r) => r.id === e.target.value) ?? null)
          }
        >
          <option value="">New rubric</option>
          {list.data?.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} · {r.published ? "Published" : "Draft"}
            </option>
          ))}
        </select>
      </label>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          change.mutate(
            (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
              "publish",
          );
        }}
      >
        <fieldset disabled={selected?.published || change.isPending}>
          <label>
            Rubric name
            <input
              required
              value={name}
              onChange={(e) => title(e.target.value)}
            />
          </label>
          {items.map((c, i) => (
            <fieldset key={i}>
              <legend>Criterion {i + 1}</legend>
              {(["name", "instructions", "maximum", "weight"] as const).map(
                (k) => (
                  <label key={k}>
                    {
                      {
                        name: "Criterion name",
                        instructions: "Marking instructions",
                        maximum: "Maximum marks",
                        weight: "Weight (%)",
                      }[k]
                    }
                    <input
                      value={c[k]}
                      required={k !== "instructions"}
                      type={typeof c[k] === "number" ? "number" : "text"}
                      min={1}
                      onChange={(e) =>
                        set(
                          items.map((v, j) =>
                            j === i
                              ? {
                                  ...v,
                                  [k]:
                                    typeof c[k] === "number"
                                      ? Number(e.target.value)
                                      : e.target.value,
                                }
                              : v,
                          ),
                        )
                      }
                    />
                  </label>
                ),
              )}
              {items.length > 1 && (
                <button
                  type="button"
                  onClick={() => set(items.filter((_, j) => j !== i))}
                >
                  Remove criterion
                </button>
              )}
            </fieldset>
          ))}
          <button type="button" onClick={() => set([...items, blank()])}>
            Add criterion
          </button>
          <button>Save draft rubric</button>
          {selected && <button value="publish">Publish rubric</button>}
        </fieldset>
      </form>
      {(change.error || list.error) && (
        <p role="alert">{(change.error ?? list.error)?.message}</p>
      )}
    </details>
  );
}
export function Grades({
  path,
  faculty,
  rubricPath,
}: {
  path: string;
  faculty: boolean;
  rubricPath: string;
}) {
  const [open, show] = useState(false),
    [choice, choose] = useState(""),
    cache = useQueryClient();
  const history = useQuery({
    queryKey: [path],
    queryFn: () => api<Grade[]>(path),
    enabled: open,
  });
  const rubrics = useQuery({
    queryKey: [rubricPath],
    queryFn: () => api<Rubric[]>(rubricPath),
    enabled: open && faculty,
  });
  const last = history.data?.[0],
    options = rubrics.data?.filter((r) => r.published) ?? [],
    rubric =
      options.find((r) => r.id === (choice || last?.rubric.id)) ?? options[0];
  const save = useMutation({
    mutationFn: (data: unknown) => api(path, "POST", data),
    onSuccess: () => cache.invalidateQueries({ queryKey: [path] }),
  });
  return (
    <details onToggle={(e) => show(e.currentTarget.open)}>
      <summary>Marks and feedback</summary>
      {open && (
        <>
          {history.data?.length === 0 && (
            <p>
              {faculty
                ? "Awaiting review."
                : "Your published feedback will appear here."}
            </p>
          )}
          {faculty && rubric && (
            <form
              key={rubric.id + "-" + last?.revision}
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                save.mutate({
                  revision: last?.revision ?? 0,
                  rubricId: rubric.id,
                  state: (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                    "value",
                  ),
                  scores: rubric.criteria.map((_, i) =>
                    Number(data.get("score" + i)),
                  ),
                  feedback: data.get("feedback"),
                  privateNotes: data.get("notes"),
                });
              }}
            >
              <label>
                Published rubric
                <select
                  value={rubric.id}
                  onChange={(e) => choose(e.target.value)}
                >
                  {options.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              {rubric.criteria.map((c, i) => (
                <label key={c.name}>
                  {c.name} / {c.maximum} ({c.weight}%){" "}
                  <small>{c.instructions}</small>
                  <input
                    required
                    type="number"
                    min={0}
                    max={c.maximum}
                    step=".01"
                    name={"score" + i}
                    defaultValue={
                      last?.rubric.id === rubric.id ? last.scores[i] : undefined
                    }
                  />
                </label>
              ))}
              <label>
                Feedback to student
                <textarea name="feedback" defaultValue={last?.feedback} />
              </label>
              <label>
                Private evaluator notes
                <textarea name="notes" defaultValue={last?.privateNotes} />
              </label>
              <fieldset disabled={save.isPending}>
                <button value="DRAFT">Save evaluation draft</button>
                {last?.state === "FINAL" ? (
                  <button value="PUBLISHED">Publish marks</button>
                ) : (
                  <>
                    <button value="FINAL">Finalize marks</button>
                    <button value="RESUBMISSION_REQUESTED">
                      Request resubmission
                    </button>
                  </>
                )}
              </fieldset>
            </form>
          )}
          {history.data?.map((g) => (
            <section key={g.id}>
              <strong>
                {g.points} / {g.maximum} · {g.state}
              </strong>
              <p>
                {g.evaluator.account.name} ·{" "}
                {new Date(g.createdAt).toLocaleString()}
              </p>
              {g.rubric.criteria.map((c, i) => (
                <p key={c.name}>
                  {c.name}: {g.scores[i]} / {c.maximum}
                </p>
              ))}
              <p>{g.feedback}</p>
              {faculty && g.privateNotes && (
                <p>Private notes: {g.privateNotes}</p>
              )}
            </section>
          ))}
          {(save.error || history.error || rubrics.error) && (
            <p role="alert">
              {(save.error ?? history.error ?? rubrics.error)?.message}
            </p>
          )}
        </>
      )}
    </details>
  );
}
