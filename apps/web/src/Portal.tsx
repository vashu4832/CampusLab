import { Dashboard } from "./Dashboard";
import { Sessions } from "./Sessions";
import { Practicals } from "./practicals/Practicals";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { api, ApiError, type Profile, type Unit } from "./api";
import { Management } from "./Management";
function SignIn({ done }: { done: () => void }) {
  const { register, handleSubmit } = useForm<{
    email: string;
    password: string;
  }>();
  const mutation = useMutation({
    mutationFn: async (data: { email: string; password: string }) => {
      if (!z.email().safeParse(data.email).success)
        throw Error("Enter a valid email address");
      await api("/auth/login", "POST", data);
    },
    onSuccess: done,
  });
  return (
    <section className="sign-in">
      <span className="brand">CampusLab</span>
      <h1>Sign in to CampusLab</h1>
      <form onSubmit={handleSubmit((v) => mutation.mutate(v))}>
        <label>
          Institutional email
          <input
            autoComplete="username"
            type="email"
            required
            {...register("email")}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            {...register("password")}
          />
        </label>
        <button disabled={mutation.isPending}>Sign in</button>
        {mutation.error && <p role="alert">{mutation.error.message}</p>}
      </form>
    </section>
  );
}
export function Portal() {
  const cache = useQueryClient(),
    [selected, select] = useState("");
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<Profile>("/me"),
    retry: false,
  });
  useEffect(() => {
    const reset = () => {
      cache.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
      cache.setQueryData(["me"], null);
    };
    window.addEventListener("session-ended", reset);
    return () => window.removeEventListener("session-ended", reset);
  }, [cache]);
  const logout = useMutation({
    mutationFn: () => api("/auth/logout", "POST"),
    onSuccess: () => {
      cache.clear();
      select("");
      cache.setQueryData(["me"], null);
    },
  });
  if (me.isPending) return <p>Loading account…</p>;
  if (me.isError && !(me.error instanceof ApiError && me.error.status === 401))
    return (
      <p role="alert">
        Account unavailable. <button onClick={() => me.refetch()}>Retry</button>
      </p>
    );
  if (!me.data)
    return (
      <SignIn
        done={() => {
          cache.invalidateQueries({ queryKey: ["me"] });
        }}
      />
    );
  const m =
    me.data.memberships.find((m) => m.institution.id === selected) ??
    me.data.memberships[0];
  return (
    <>
      <header>
        <strong>CampusLab</strong>
        <span>{me.data.name}</span>
        <button onClick={() => logout.mutate()} disabled={logout.isPending}>
          Sign out
        </button>
      </header>
      {logout.error && <p role="alert">{logout.error.message}</p>}
      {m ? (
        <>
          <label>
            Institution
            <select
              value={m.institution.id}
              onChange={(e) => select(e.target.value)}
            >
              {me.data.memberships.map((item) => (
                <option key={item.institution.id} value={item.institution.id}>
                  {item.institution.name}
                </option>
              ))}
            </select>
          </label>
          <Workspace
            key={m.institution.id}
            tenant={m.institution.id}
            faculty={m.role.permissions.some(
              (p) => p.permission === "practical.manage",
            )}
            admin={m.role.permissions.some(
              (p) => p.permission === "academic.manage",
            )}
          />
        </>
      ) : (
        <p>Your account has no active institution memberships.</p>
      )}
    </>
  );
}
function Workspace({
  tenant,
  admin,
  faculty,
}: {
  tenant: string;
  admin: boolean;
  faculty: boolean;
}) {
  const base = "/institutions/" + tenant;
  const units = useQuery({
    queryKey: [base, "units"],
    queryFn: () => api<Unit[]>(base + "/units"),
  });
  if (units.isPending) return <p>Loading academic records…</p>;
  if (units.isError)
    return (
      <p role="alert">
        {units.error.message}{" "}
        <button onClick={() => units.refetch()}>Retry</button>
      </p>
    );
  return (
    <>
      <div className="shell">
        <aside>
          <nav aria-label="Workspace navigation">
            <a href="#overview">Overview</a>
            <a href="#academics">{admin ? "Administration" : "Subjects"}</a>
            {!admin && (
              <>
                <a href="#sessions">Lab sessions</a>
                <a href="#practicals">Practicals</a>
              </>
            )}
          </nav>
        </aside>
        <div className="content">
          <Dashboard
            base={base}
            admin={admin}
            faculty={faculty}
            units={units.data}
          />
          <h2 id="academics">
            {admin ? "Academic administration" : "My subjects"}
          </h2>
          {admin ? (
            <Management base={base} units={units.data} />
          ) : (
            <>
              <UnitList units={units.data} />
              <Sessions base={base} tenant={tenant} faculty={faculty} />
              <Practicals base={base} subjects={units.data} faculty={faculty} />
            </>
          )}
        </div>
      </div>
    </>
  );
}
export function UnitList({ units }: { units: Unit[] }) {
  return units.length ? (
    <ul>
      {units.map((u) => (
        <li key={u.id}>
          <strong>{u.code}</strong> · {u.name}
        </li>
      ))}
    </ul>
  ) : (
    <p>No subjects assigned yet.</p>
  );
}
