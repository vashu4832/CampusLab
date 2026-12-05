import { confirmAction } from "../confirm";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
type Lab = {
  id: string;
  assignmentId: string;
  state: string;
  startsAt: string;
};
type Workspace = {
  id: string;
  state: string;
  command: string | null;
  runtime: string;
  expiresAt: string;
  error: string | null;
  member: { account: { name: string } };
};
export function Workspaces({
  base,
  assignmentId,
  faculty,
  artifactIds,
  hybrid,
}: {
  base: string;
  assignmentId: string;
  faculty: boolean;
  artifactIds: string[];
  hybrid: boolean;
}) {
  const cache = useQueryClient();
  const [selection, pick] = useState(""),
    [grant, setGrant] = useState<{
      url: string;
      ticket: string;
      key: string;
    } | null>(null);
  const sessions = useQuery({
    queryKey: [base, "sessions"],
    queryFn: () => api<Lab[]>(base + "/sessions"),
    refetchInterval: 15000,
  });
  const labs =
      sessions.data?.filter((s) => s.assignmentId === assignmentId) ?? [],
    session =
      labs.find((s) => s.id === selection) ??
      labs.find((s) => s.state === "LIVE") ??
      labs[0];
  const path = base + "/sessions/" + session?.id + "/workspaces";
  const work = useQuery({
    queryKey: [path],
    queryFn: () => api<Workspace[]>(path),
    enabled: !!session,
    refetchInterval: 3000,
  });
  const rows = work.data ?? [],
    active = rows.find((w) =>
      ["QUEUED", "PROVISIONING", "RUNNING", "SUSPENDED"].includes(w.state),
    );
  const submitted = rows.filter((w) => w.state === "SUBMITTED").length;
  useEffect(() => {
    if (submitted)
      void cache.invalidateQueries({
        queryKey: [base + "/practicals/" + assignmentId],
      });
  }, [base, assignmentId, cache, submitted]);
  const change = useMutation({
    mutationFn: async ({ action, w }: { action: string; w?: Workspace }) => {
      if (action === "request") {
        await api(path, "POST", {});
        return;
      }
      const url = base + "/workspaces/" + w!.id + "/" + action;
      if (action === "launch") {
        const g = await api<{ url: string; ticket: string }>(url, "POST", {});
        setGrant({ ...g, key: w!.id });
        return;
      }
      setGrant(null);
      await api(
        url,
        "POST",
        action === "submit"
          ? { requestId: crypto.randomUUID(), artifactIds }
          : {},
      );
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: [path] }),
  });
  return (
    <section>
      <h3>{faculty ? "Workspace monitor" : "Browser workspace"}</h3>
      {session ? (
        <label>
          Practical session
          <select
            value={session.id}
            onChange={(e) => {
              pick(e.target.value);
              setGrant(null);
            }}
          >
            {labs.map((s) => (
              <option value={s.id} key={s.id}>
                {new Date(s.startsAt).toLocaleString()} · {s.state}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p>No scheduled sessions for this assignment.</p>
      )}
      {!faculty && session?.state === "LIVE" && !active && (
        <button
          disabled={change.isPending || work.isPending}
          onClick={() => change.mutate({ action: "request" })}
        >
          Create workspace
        </button>
      )}
      {rows.map((w) => (
        <article key={w.id}>
          <p>
            {faculty ? w.member.account.name + " · " : ""}
            {w.runtime} · {w.state} {w.command && " · " + w.command}
          </p>
          <p>Expires {new Date(w.expiresAt).toLocaleString()}</p>
          {["RUNNING", "SUSPENDED"].includes(w.state) &&
            Date.parse(w.expiresAt) - Date.now() < 600000 && (
              <p role="status">
                This workspace expires in under ten minutes. Save and submit
                your files before expiry.
              </p>
            )}
          {w.state === "PROVISIONING" && (
            <p role="status">
              Starting the isolated IDE and checking its connection…
            </p>
          )}
          {w.error && <p role="alert">{w.error}</p>}
          {!faculty &&
            !w.command &&
            ["RUNNING", "SUSPENDED"].includes(w.state) && (
              <>
                {w.state === "RUNNING" && session?.state === "LIVE" && (
                  <>
                    {grant?.key === w.id ? (
                      <form
                        action={grant.url}
                        target="_blank"
                        rel="noopener"
                        method="post"
                        onSubmit={() => setTimeout(() => setGrant(null), 100)}
                      >
                        <input
                          type="hidden"
                          name="ticket"
                          value={grant.ticket}
                        />
                        <button>Open Theia IDE</button>
                      </form>
                    ) : (
                      <button
                        onClick={() => change.mutate({ action: "launch", w })}
                      >
                        Get IDE access
                      </button>
                    )}
                    <button
                      disabled={
                        change.isPending || (hybrid && !artifactIds.length)
                      }
                      onClick={async () => {
                        if (
                          await confirmAction(
                            "Submit the saved workspace files and end this workspace?",
                          )
                        )
                          change.mutate({ action: "submit", w });
                      }}
                    >
                      Submit workspace
                    </button>
                  </>
                )}
                <button
                  disabled={change.isPending || session?.state !== "LIVE"}
                  onClick={() =>
                    change.mutate({
                      action: w.state === "RUNNING" ? "suspend" : "resume",
                      w,
                    })
                  }
                >
                  {w.state === "RUNNING" ? "Suspend" : "Resume"}
                </button>
                <button
                  disabled={change.isPending}
                  onClick={async () => {
                    if (
                      await confirmAction(
                        "Terminate this workspace and discard unsubmitted files?",
                      )
                    )
                      change.mutate({ action: "terminate", w });
                  }}
                >
                  Terminate
                </button>
              </>
            )}
        </article>
      ))}
      {(change.error || work.error || sessions.error) && (
        <p role="alert">
          {(change.error ?? work.error ?? sessions.error)?.message}
        </p>
      )}
    </section>
  );
}
