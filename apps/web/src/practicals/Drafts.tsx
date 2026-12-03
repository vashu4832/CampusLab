import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type Unit } from "../api";
import type { Draft, Mode } from "./types";
export function Drafts({ base, subjects }: { base: string; subjects: Unit[] }) {
  const q = useQuery({
    queryKey: [base, "drafts"],
    queryFn: () => api<Draft[]>(base + "/drafts"),
  });
  const [key, select] = useState("");
  const current = q.data?.find((d) => d.id === key);
  if (q.isError)
    return (
      <p role="alert">
        {q.error.message} <button onClick={() => q.refetch()}>Retry</button>
      </p>
    );
  if (!subjects.length)
    return <p>A teaching assignment is required to create a practical.</p>;
  return (
    <details>
      <summary>Manage practical drafts</summary>
      <label>
        Draft
        <select value={key} onChange={(e) => select(e.target.value)}>
          <option value="">New practical</option>
          {q.data?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title} · revision {d.revision}
            </option>
          ))}
        </select>
      </label>
      <Editor
        key={key + "-" + current?.revision}
        base={base}
        subjects={subjects}
        current={current}
        select={select}
      />
    </details>
  );
}
function Editor({
  base,
  subjects,
  current,
  select,
}: {
  base: string;
  subjects: Unit[];
  current?: Draft;
  select: (s: string) => void;
}) {
  const cache = useQueryClient();
  const [mode, setMode] = useState<Mode>(current?.mode ?? "FILE_UPLOAD");
  const cfg = current?.policy.configuration;
  const change = useMutation({
    mutationFn: (v: { path: string; method: string; data: unknown }) =>
      api<{ id: string }>(base + v.path, v.method, v.data),
    onSuccess: async (result) => {
      await cache.invalidateQueries({ queryKey: [base] });
      if (!current) select(result.id);
    },
  });
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const files = {
            formats: f.getAll("format"),
            maxBytes: Number(f.get("mb")) * 1048576,
            maxFiles: Number(f.get("count")),
            maxTotalBytes: Number(f.get("total")) * 1048576,
          };
          const configuration = {
            mode,
            ...(mode !== "FILE_UPLOAD" ? { runtime: f.get("runtime") } : {}),
            ...(mode !== "BROWSER_WORKSPACE" ? { files } : {}),
          };
          change.mutate({
            path: current ? "/drafts/" + current.id : "/drafts",
            method: current ? "PATCH" : "POST",
            data: {
              subjectId: f.get("subject"),
              revision: current?.revision,
              title: f.get("title"),
              instructions: f.get("instructions"),
              maxAttempts: Number(f.get("attempts")),
              configuration,
            },
          });
        }}
      >
        <label>
          Subject
          <select
            name="subject"
            disabled={!!current}
            defaultValue={current?.subjectId}
          >
            {subjects.map((s) => (
              <option value={s.id} key={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Practical title
          <input
            name="title"
            required
            maxLength={180}
            defaultValue={current?.title}
          />
        </label>
        <label>
          Instructions
          <textarea
            name="instructions"
            required
            rows={5}
            defaultValue={current?.instructions}
          />
        </label>
        <label>
          Execution mode
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as Mode)}
          >
            {["FILE_UPLOAD", "BROWSER_WORKSPACE", "HYBRID"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {mode !== "FILE_UPLOAD" && (
          <label>
            Workspace runtime
            <select name="runtime" defaultValue={cfg?.runtime ?? "PYTHON"}>
              {["C", "CPP", "JAVA", "PYTHON", "SQL", "PHP", "WEB"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        )}
        {mode !== "BROWSER_WORKSPACE" && (
          <fieldset>
            <legend>Upload requirements</legend>
            {["pdf", "png", "jpg", "txt"].map((x) => (
              <label key={x}>
                <input
                  type="checkbox"
                  name="format"
                  value={x}
                  defaultChecked={(cfg?.files?.formats ?? ["pdf"]).includes(x)}
                />
                {x.toUpperCase()}
              </label>
            ))}
            <label>
              Maximum files
              <input
                type="number"
                name="count"
                required
                min={1}
                max={8}
                defaultValue={cfg?.files?.maxFiles ?? 3}
              />
            </label>
            <label>
              MiB per file
              <input
                type="number"
                name="mb"
                required
                min={1}
                max={16}
                defaultValue={(cfg?.files?.maxBytes ?? 4194304) / 1048576}
              />
            </label>
            <label>
              Total MiB
              <input
                type="number"
                required
                name="total"
                min={1}
                max={64}
                defaultValue={(cfg?.files?.maxTotalBytes ?? 8388608) / 1048576}
              />
            </label>
          </fieldset>
        )}
        <label>
          Submission attempts
          <input
            type="number"
            name="attempts"
            min={1}
            max={10}
            required
            defaultValue={current?.policy.maxAttempts ?? 1}
          />
        </label>
        <button disabled={change.isPending}>Save draft</button>
      </form>
      {current && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const dueAt = new Date(
              String(new FormData(e.currentTarget).get("due")),
            ).toISOString();
            change.mutate({
              path: "/drafts/" + current.id + "/publish",
              method: "POST",
              data: { revision: current.revision, dueAt },
            });
          }}
        >
          <label>
            Submission deadline
            <input type="datetime-local" name="due" required />
          </label>
          <button disabled={change.isPending}>
            Publish and assign revision {current.revision}
          </button>
        </form>
      )}
      <p role="status">
        {change.isError
          ? change.error.message
          : change.isSuccess
            ? "Saved."
            : ""}
      </p>
    </>
  );
}
