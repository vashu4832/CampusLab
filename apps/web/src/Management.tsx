import { confirmAction } from "./confirm";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Unit, type Member } from "./api";
const parentKinds: Record<string, string[]> = {
  DEPARTMENT: [],
  PROGRAM: ["DEPARTMENT"],
  YEAR: ["PROGRAM"],
  SEMESTER: ["YEAR"],
  COURSE: ["SEMESTER"],
  SECTION: ["COURSE"],
  BATCH: ["SECTION"],
  SUBJECT: ["SECTION", "BATCH"],
};
const roles = ["ADMIN", "FACULTY", "STUDENT"];
type Assignment = { memberId: string; subjectId: string };
type Audit = { id: string; action: string; createdAt: string };
export function Management({ base, units }: { base: string; units: Unit[] }) {
  const [tab, setTab] = useState("Structure"),
    [kind, setKind] = useState("DEPARTMENT"),
    cache = useQueryClient();
  const members = useQuery({
    queryKey: [base, "members"],
    queryFn: () => api<Member[]>(base + "/members"),
  });
  const grants = useQuery({
    queryKey: [base, "assignments"],
    queryFn: () => api<Assignment[]>(base + "/assignments"),
  });
  const audit = useQuery({
    queryKey: [base, "audit"],
    queryFn: () => api<Audit[]>(base + "/audit"),
    enabled: tab === "Audit",
  });
  const save = useMutation({
    mutationFn: (s: { path: string; method: string; data?: unknown }) =>
      api(base + s.path, s.method, s.data),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: [base] }),
        cache.invalidateQueries({ queryKey: ["me"] }),
      ]);
    },
  });
  function submit(
    e: FormEvent<HTMLFormElement>,
    path: string,
    method = "POST",
    extra: Record<string, unknown> = {},
  ) {
    e.preventDefault();
    const form = e.currentTarget;
    const data: Record<string, unknown> = Object.fromEntries(
      new FormData(form),
    );
    if (!data.password) delete data.password;
    save.mutate(
      { path, method, data: { ...data, ...extra } },
      { onSuccess: () => form.reset() },
    );
  }
  const selectRole = (current = "STUDENT") => (
    <select aria-label="Role" name="roleName" defaultValue={current}>
      {roles.map((r) => (
        <option key={r}>{r}</option>
      ))}
    </select>
  );
  const path = (u: Unit): string => {
    const p = units.find((n) => n.id === u.parentId);
    return p ? path(p) + " / " + u.code : u.code;
  };
  return (
    <>
      <nav>
        {["Structure", "People", "Assignments", "Audit"].map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            onClick={() => {
              setTab(t);
              save.reset();
            }}
          >
            {t}
          </button>
        ))}
      </nav>
      <p role="status">
        {save.isPending
          ? "Saving…"
          : save.isError
            ? save.error.message
            : save.isSuccess
              ? "Saved."
              : ""}
      </p>
      {tab === "Structure" && (
        <>
          <details>
            <summary>Institution settings</summary>
            <form onSubmit={(e) => submit(e, "/settings", "PATCH")}>
              <label>
                Institution name
                <input name="name" required />
              </label>
              <button>Save name</button>
            </form>
          </details>
          <h2>Academic structure</h2>
          <form
            onSubmit={(e) =>
              submit(e, "/units", "POST", {
                kind,
                parentId: new FormData(e.currentTarget).get("parentId") || null,
              })
            }
          >
            <label>
              Type
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                {Object.keys(parentKinds).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            {kind !== "DEPARTMENT" && (
              <label>
                Parent
                <select key={kind} name="parentId" required defaultValue="">
                  <option value="">Select parent</option>
                  {units
                    .filter((u) => parentKinds[kind].includes(u.kind))
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {path(u)}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label>
              Code
              <input name="code" required maxLength={32} />
            </label>
            <label>
              Name
              <input name="name" required maxLength={120} />
            </label>
            <button disabled={save.isPending}>Add academic unit</button>
          </form>
          {units.map((u) => (
            <details key={u.id}>
              <summary>
                {path(u)} · {u.name}
              </summary>
              <form onSubmit={(e) => submit(e, "/units/" + u.id, "PATCH")}>
                <label>
                  Code
                  <input name="code" defaultValue={u.code} required />
                </label>
                <label>
                  Name
                  <input name="name" defaultValue={u.name} required />
                </label>
                <button>Update unit</button>
              </form>
            </details>
          ))}
        </>
      )}
      {tab === "People" && (
        <>
          <h2>Institution members</h2>
          <details>
            <summary>Import roster CSV</summary>
            <form onSubmit={(e) => submit(e, "/members/import")}>
              <label>
                Roster CSV
                <textarea
                  name="csv"
                  rows={6}
                  required
                  placeholder="name,email,role,password"
                />
              </label>
              <small>
                Use FACULTY or STUDENT. Up to 25 rows per import. New accounts
                require an initial password.
              </small>
              <button disabled={save.isPending}>Import roster</button>
            </form>
          </details>
          <form onSubmit={(e) => submit(e, "/members")}>
            <label>
              Full name
              <input name="name" required />
            </label>
            <label>
              Email
              <input name="email" type="email" required />
            </label>
            <label>
              Initial password for a new account
              <input
                type="password"
                name="password"
                autoComplete="new-password"
                minLength={12}
              />
            </label>
            <label>
              Role
              <select name="role" defaultValue="STUDENT">
                {roles.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <button disabled={save.isPending}>Add member</button>
          </form>
          {members.data?.map((m) => (
            <details key={m.id}>
              <summary>
                {m.account.name} · {m.roleName} ·{" "}
                {m.active ? "Active" : "Inactive"}
              </summary>
              <p>{m.account.email}</p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const d = new FormData(e.currentTarget);
                  if (
                    await confirmAction(
                      "Apply this membership change? Changing role or deactivating removes subject assignments.",
                    )
                  )
                    save.mutate({
                      path: "/members/" + m.id,
                      method: "PATCH",
                      data: {
                        roleName: d.get("roleName"),
                        active: d.has("active"),
                      },
                    });
                }}
              >
                {selectRole(m.roleName)}
                <label>
                  <input
                    type="checkbox"
                    name="active"
                    defaultChecked={m.active}
                  />{" "}
                  Active membership
                </label>
                <button>Update member</button>
              </form>
            </details>
          ))}
        </>
      )}
      {tab === "Assignments" && (
        <>
          <h2>Teaching assignments and enrollments</h2>
          <form onSubmit={(e) => submit(e, "/assignments")}>
            <label>
              Member
              <select name="memberId" required defaultValue="">
                <option value="">Select member</option>
                {members.data
                  ?.filter((m) => m.active && m.roleName !== "ADMIN")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.account.name} · {m.roleName}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Subject
              <select name="subjectId" required defaultValue="">
                <option value="">Select subject</option>
                {units
                  .filter((u) => u.kind === "SUBJECT")
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {path(u)}
                    </option>
                  ))}
              </select>
            </label>
            <button disabled={save.isPending}>Assign subject</button>
          </form>
          {grants.data?.map((a) => (
            <p key={a.memberId + a.subjectId}>
              {members.data?.find((m) => m.id === a.memberId)?.account.name} ·{" "}
              {units.find((u) => u.id === a.subjectId)?.name}{" "}
              <button
                onClick={async () => {
                  if (await confirmAction("Remove this subject assignment?"))
                    save.mutate({
                      path: "/assignments/" + a.memberId + "/" + a.subjectId,
                      method: "DELETE",
                    });
                }}
              >
                Remove
              </button>
            </p>
          ))}
        </>
      )}
      {tab === "Audit" && (
        <>
          <h2>Recent changes</h2>
          {audit.isPending ? (
            <p>Loading…</p>
          ) : (
            audit.data?.map((a) => (
              <p key={a.id}>
                {new Date(a.createdAt).toLocaleString()} · {a.action}
              </p>
            ))
          )}
        </>
      )}
      {(members.error || grants.error || audit.error) && (
        <p role="alert">
          Could not load records.{" "}
          <button onClick={() => cache.invalidateQueries({ queryKey: [base] })}>
            Retry
          </button>
        </p>
      )}
    </>
  );
}
