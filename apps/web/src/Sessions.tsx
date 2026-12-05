import { confirmAction } from "./confirm";
import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { Assignment } from "./practicals/types";
type Session = {
  id: string;
  state: string;
  revision: number;
  startsAt: string;
  endsAt: string;
  assignment: { version: { title: string } };
  attendance: { status: string }[];
};
type Roster = {
  id: string;
  account: { name: string };
  attendance: {
    status: string;
    source: string;
    history: { id: string; status: string; reason: string }[];
  }[];
};
const next: Record<string, string[]> = {
  SCHEDULED: ["READY"],
  READY: ["LIVE"],
  LIVE: ["PAUSED", "COMPLETED"],
  PAUSED: ["LIVE", "COMPLETED"],
  COMPLETED: [],
};
export function Sessions({
  base,
  tenant,
  faculty,
}: {
  base: string;
  tenant: string;
  faculty: boolean;
}) {
  const cache = useQueryClient(),
    [selected, pick] = useState("");
  const key = [base, "sessions"];
  const rows = useQuery({
    queryKey: key,
    queryFn: () => api<Session[]>(base + "/sessions"),
    refetchInterval: 15000,
  });
  const assignments = useQuery({
    queryKey: [base, "practicals"],
    queryFn: () => api<Assignment[]>(base + "/practicals"),
    enabled: faculty,
  });
  const notices = useQuery({
    queryKey: [...key, "notices"],
    queryFn: () =>
      api<{ id: string; message: string }[]>(base + "/session-notices"),
    refetchInterval: 15000,
  });
  const session = rows.data?.find((s) => s.id === selected);
  const roster = useQuery({
    queryKey: [...key, selected, "roster"],
    queryFn: () => api<Roster[]>(base + "/sessions/" + selected + "/roster"),
    enabled: !!selected && faculty,
    refetchInterval: 15000,
  });
  useEffect(() => {
    const socket = io({
      path: "/api/live",
      auth: { institutionId: tenant },
      transports: ["websocket"],
    });
    const refresh = () => {
      void cache.invalidateQueries({ queryKey: [base, "sessions"] });
    };
    socket.on("sessions.changed", refresh);
    socket.on("connect", refresh);
    return () => {
      socket.disconnect();
    };
  }, [base, cache, tenant]);
  const change = useMutation({
    mutationFn: (op: { path: string; body?: unknown }) =>
      api(base + "/sessions" + op.path, "POST", op.body),
    onSuccess: () => cache.invalidateQueries({ queryKey: key }),
  });
  return (
    <section id="sessions">
      <h2>Lab sessions</h2>
      {faculty && (
        <details>
          <summary>Schedule a session</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              change.mutate({
                path: "",
                body: {
                  assignmentId: data.get("assignment"),
                  startsAt: new Date(String(data.get("start"))).toISOString(),
                  endsAt: new Date(String(data.get("end"))).toISOString(),
                },
              });
            }}
          >
            <label>
              Published assignment
              <select required name="assignment" defaultValue="">
                <option value="">Select assignment</option>
                {assignments.data?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.version.title} · revision {a.version.revision}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Starts
              <input type="datetime-local" name="start" required />
            </label>
            <label>
              Ends
              <input type="datetime-local" name="end" required />
            </label>
            <button disabled={change.isPending}>Schedule</button>
          </form>
        </details>
      )}
      {rows.isPending ? (
        <p>Loading sessions…</p>
      ) : rows.isError ? (
        <p role="alert">
          {rows.error.message}{" "}
          <button onClick={() => rows.refetch()}>Retry</button>
        </p>
      ) : rows.data.length ? (
        <label>
          Scheduled session
          <select value={selected} onChange={(e) => pick(e.target.value)}>
            <option value="">Select session</option>
            {rows.data.map((s) => (
              <option key={s.id} value={s.id}>
                {s.assignment.version.title} ·{" "}
                {new Date(s.startsAt).toLocaleString()}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p>No sessions scheduled.</p>
      )}
      {session && (
        <>
          <h3>{session.assignment.version.title}</h3>
          <p>
            Session status: {session.state} · Ends{" "}
            {new Date(session.endsAt).toLocaleString()}
          </p>
          {faculty ? (
            next[session.state].map((state) => (
              <button
                key={state}
                disabled={change.isPending}
                onClick={async () => {
                  if (
                    state !== "COMPLETED" ||
                    (await confirmAction("Complete this session?"))
                  )
                    change.mutate({
                      path: "/" + selected + "/state",
                      body: { state, revision: session.revision },
                    });
                }}
              >
                Set {state.toLowerCase()}
              </button>
            ))
          ) : (
            <>
              <p>
                My attendance: {session.attendance[0]?.status ?? "Unmarked"}
              </p>
              {session.state === "LIVE" && (
                <button
                  disabled={change.isPending || !!session.attendance.length}
                  onClick={() =>
                    change.mutate({ path: "/" + selected + "/join" })
                  }
                >
                  Join session
                </button>
              )}
            </>
          )}
          {faculty && (
            <>
              <h4>Attendance roster</h4>
              {roster.data?.map((m) => (
                <details key={m.id}>
                  <summary>
                    {m.account.name} · {m.attendance[0]?.status ?? "Unmarked"}
                  </summary>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const d = new FormData(e.currentTarget);
                      change.mutate({
                        path: "/" + selected + "/attendance",
                        body: {
                          memberId: m.id,
                          status: d.get("status"),
                          reason: d.get("reason"),
                        },
                      });
                    }}
                  >
                    <label>
                      Attendance status
                      <select name="status">
                        {["PRESENT", "ABSENT", "LATE", "EXCUSED"].map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Reason
                      <input name="reason" required maxLength={400} />
                    </label>
                    <button disabled={change.isPending}>
                      Record attendance
                    </button>
                  </form>
                  {m.attendance[0]?.history.map((h) => (
                    <p key={h.id}>
                      {h.status} · {h.reason}
                    </p>
                  ))}
                </details>
              ))}
            </>
          )}
        </>
      )}
      {(change.error || roster.error || notices.error) && (
        <p role="alert">
          {(change.error ?? roster.error ?? notices.error)?.message}
        </p>
      )}
      {!!notices.data?.length && (
        <details>
          <summary>Session notifications</summary>
          <ul>
            {notices.data.map((n) => (
              <li key={n.id}>{n.message}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
