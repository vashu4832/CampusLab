import { useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { api } from "../api";
type Case = { name: string; input: string; expected: string; marks: number };
type Run = {
  id: string;
  state: string;
  error?: string;
  results?: {
    name: string;
    passed: boolean;
    awarded: number;
    maximum: number;
    elapsedMs: number;
    peakBytes: number | null;
    output: string;
    error: string;
  }[];
};
const empty = (): Case => ({ name: "", input: "", expected: "", marks: 1 });
export function Checks({
  path,
  attempt,
  faculty,
}: {
  path: string;
  attempt: string;
  faculty: boolean;
}) {
  const [open, show] = useState(false),
    [cases, setCases] = useState([empty()]),
    cache = useQueryClient(),
    url = path + "/attempts/" + attempt + "/runs";
  const plans = useQuery({
    queryKey: [path, "test-plans"],
    queryFn: () => api<{ id: string; cases: Case[] }[]>(path + "/test-plans"),
    enabled: open && faculty,
  });
  const runs = useQuery({
    queryKey: [url],
    queryFn: () => api<Run[]>(url),
    enabled: open,
    refetchInterval: (q) =>
      q.state.data?.some((r) => r.state === "RUNNING" || r.state === "QUEUED")
        ? 2000
        : false,
  });
  const change = useMutation({
    mutationFn: async (action: string) => {
      if (action === "plan") await api(path + "/test-plans", "POST", { cases });
      else await api(url, "POST", { planId: plans.data?.[0]?.id });
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: [path, "test-plans"] });
      await cache.invalidateQueries({ queryKey: [url] });
    },
  });
  return (
    <details onToggle={(e) => show(e.currentTarget.open)}>
      <summary>Automated checks</summary>
      {open && (
        <>
          {faculty && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  change.mutate("plan");
                }}
              >
                {cases.map((item, i) => (
                  <fieldset key={i}>
                    <legend>Test case {i + 1}</legend>
                    {(["name", "input", "expected", "marks"] as const).map(
                      (k) => (
                        <label key={k}>
                          {
                            {
                              name: "Case name",
                              input: "Standard input",
                              expected: "Expected output",
                              marks: "Marks for passing",
                            }[k]
                          }
                          <textarea
                            required={k === "name" || k === "marks"}
                            value={item[k]}
                            onChange={(e) =>
                              setCases(
                                cases.map((c, j) =>
                                  j === i
                                    ? {
                                        ...c,
                                        [k]:
                                          k === "marks"
                                            ? Number(e.target.value)
                                            : e.target.value,
                                      }
                                    : c,
                                ),
                              )
                            }
                          />
                        </label>
                      ),
                    )}
                  </fieldset>
                ))}
                <button
                  type="button"
                  disabled={cases.length >= 8}
                  onClick={() => setCases([...cases, empty()])}
                >
                  Add test case
                </button>
                <button disabled={change.isPending}>Save new test plan</button>
              </form>
              {plans.data?.[0] && (
                <button
                  disabled={change.isPending}
                  onClick={() => change.mutate("run")}
                >
                  Run latest plan ({plans.data[0].cases.length} cases)
                </button>
              )}
            </>
          )}
          {runs.data?.map((r) => (
            <section key={r.id}>
              <strong>{r.state}</strong>
              {r.error && <p>{r.error}</p>}
              {r.results?.map((v, i) => (
                <details key={i}>
                  <summary>
                    {v.name} · {v.passed ? "Passed" : "Failed"} · {v.awarded}/
                    {v.maximum}
                  </summary>
                  <p>
                    {v.elapsedMs} ms ·{" "}
                    {v.peakBytes === null
                      ? "Memory unavailable"
                      : Math.round(v.peakBytes / 1048576) + " MiB peak"}
                  </p>
                  <pre>{v.output}</pre>
                  <pre>{v.error}</pre>
                </details>
              ))}
            </section>
          ))}
          {(change.error || runs.error || plans.error) && (
            <p role="alert">
              {(change.error ?? runs.error ?? plans.error)?.message}
            </p>
          )}
        </>
      )}
    </details>
  );
}
