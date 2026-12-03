import { Workspaces } from "./Workspaces";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type Unit } from "../api";
import { Drafts } from "./Drafts";
import type { Assignment, Artifact, Receipt } from "./types";
export function Practicals({
  base,
  faculty,
  subjects,
}: {
  base: string;
  faculty: boolean;
  subjects: Unit[];
}) {
  const list = useQuery({
    queryKey: [base, "practicals"],
    queryFn: () => api<Assignment[]>(base + "/practicals"),
  });
  const [selected, set] = useState("");
  const a = list.data?.find((a) => a.id === selected);
  return (
    <section>
      <h2>Practicals</h2>
      {faculty && <Drafts base={base} subjects={subjects} />}
      {list.isError ? (
        <p role="alert">
          {list.error.message}{" "}
          <button onClick={() => list.refetch()}>Retry</button>
        </p>
      ) : list.isPending ? (
        <p>Loading practicals…</p>
      ) : list.data.length ? (
        <label>
          Assigned practical
          <select value={selected} onChange={(e) => set(e.target.value)}>
            <option value="">Select practical</option>
            {list.data.map((a) => (
              <option key={a.id} value={a.id}>
                {a.version.title} · revision {a.version.revision}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p>No published practicals in your subjects.</p>
      )}
      {a && (
        <Work
          key={a.id}
          assignment={a}
          path={base + "/practicals/" + a.id}
          faculty={faculty}
        />
      )}
    </section>
  );
}
function Work({
  assignment: a,
  path,
  faculty,
}: {
  assignment: Assignment;
  path: string;
  faculty: boolean;
}) {
  const cache = useQueryClient(),
    [busy, status] = useState(""),
    [request, setRequest] = useState(() => crypto.randomUUID());
  const cfg = a.version.policy.configuration,
    accepts = cfg.mode !== "BROWSER_WORKSPACE";
  const uploads = useQuery({
    queryKey: [path, "uploads"],
    queryFn: () => api<Artifact[]>(path + "/uploads"),
    enabled: !faculty && accepts,
    refetchInterval: (q) =>
      q.state.data?.some((f) => f.state === "SCANNING") ? 2500 : false,
  });
  const attempts = useQuery({
    queryKey: [path, "attempts"],
    queryFn: () => api<Receipt[]>(path + "/attempts"),
  });
  const action = useMutation({
    mutationFn: (perform: () => Promise<void>) => perform(),
    onSettled: async () => {
      status("");
      await cache.invalidateQueries({ queryKey: [path] });
    },
  });
  const clean = uploads.data?.filter((f) => f.state === "CLEAN") ?? [];
  async function upload(file: File) {
    const mime =
      file.type ||
      {
        txt: "text/plain",
        pdf: "application/pdf",
        jpg: "image/jpeg",
        png: "image/png",
      }[file.name.split(".").pop()?.toLowerCase() ?? ""];
    const intent = await api<{
      id: string;
      postURL: string;
      formData: Record<string, string>;
    }>(path + "/uploads", "POST", {
      filename: file.name,
      bytes: file.size,
      mime,
    });
    const form = new FormData();
    Object.entries(intent.formData).forEach(([k, v]) => form.append(k, v));
    form.append("file", file);
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", intent.postURL);
      xhr.upload.onprogress = (e) =>
        status(
          e.lengthComputable
            ? "Uploading " + Math.round((e.loaded / e.total) * 100) + "%"
            : "Uploading…",
        );
      xhr.onerror = () => reject(Error("Storage upload failed"));
      xhr.onload = () =>
        xhr.status >= 200 && xhr.status < 300
          ? resolve()
          : reject(Error("Storage rejected upload"));
      xhr.send(form);
    });
    await api(path + "/uploads/" + intent.id + "/finalize", "POST");
  }
  return (
    <article>
      <h3>{a.version.title}</h3>
      <p style={{ whiteSpace: "pre-wrap" }}>{a.version.instructions}</p>
      <p>
        Due {new Date(a.dueAt).toLocaleString()} ·{" "}
        {a.version.policy.maxAttempts} attempt(s)
      </p>
      {cfg.runtime && (
        <Workspaces
          base={path.split("/practicals/")[0]}
          assignmentId={a.id}
          faculty={faculty}
          artifactIds={clean.map((f) => f.id)}
          hybrid={cfg.mode === "HYBRID"}
        />
      )}
      {cfg.files && (
        <p>
          {cfg.files.formats.join(", ").toUpperCase()} · up to{" "}
          {cfg.files.maxFiles} files, {cfg.files.maxBytes / 1048576} MiB each,{" "}
          {cfg.files.maxTotalBytes / 1048576} MiB total.
        </p>
      )}
      {!faculty && accepts && (
        <>
          <label>
            Upload evidence
            <input
              type="file"
              accept={cfg.files?.formats.map((x) => "." + x).join(",")}
              disabled={action.isPending}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) action.mutate(() => upload(file));
              }}
            />
          </label>
          {uploads.data?.map((f) => (
            <p key={f.id}>
              {f.filename} · {f.state} {f.detail}
              {f.state === "PENDING_UPLOAD" && (
                <button
                  disabled={action.isPending}
                  onClick={() =>
                    action.mutate(async () => {
                      await api(
                        path + "/uploads/" + f.id + "/finalize",
                        "POST",
                      );
                    })
                  }
                >
                  Check upload
                </button>
              )}
              <button
                disabled={action.isPending}
                onClick={() =>
                  action.mutate(async () => {
                    await api(path + "/uploads/" + f.id, "DELETE");
                  })
                }
              >
                Remove
              </button>
            </p>
          ))}
          {cfg.mode === "FILE_UPLOAD" && (
            <button
              disabled={
                action.isPending ||
                !clean.length ||
                clean.length !== uploads.data?.length
              }
              onClick={() => {
                if (
                  window.confirm("Submit these files as a permanent attempt?")
                )
                  action.mutate(async () => {
                    await api(path + "/attempts", "POST", {
                      requestId: request,
                      artifactIds: clean.map((f) => f.id),
                    });
                    setRequest(crypto.randomUUID());
                  });
              }}
            >
              Submit clean files
            </button>
          )}
        </>
      )}
      <p role="status">
        {busy ||
          action.error?.message ||
          uploads.error?.message ||
          attempts.error?.message}
      </p>
      <h3>{faculty ? "Submission review" : "Submission history"}</h3>
      {attempts.data?.length === 0 && <p>No submissions yet.</p>}
      {attempts.data?.map((t) => (
        <details key={t.id}>
          <summary>
            {faculty ? t.member.account.name + " · " : ""}Attempt {t.number} ·{" "}
            {new Date(t.submittedAt).toLocaleString()}
          </summary>
          <p>Receipt {t.id}</p>
          {t.workspaceSnapshot && (
            <button
              onClick={() =>
                action.mutate(async () => {
                  const d = await api<{ url: string }>(
                    path + "/attempts/" + t.id + "/workspace",
                    "POST",
                  );
                  window.location.assign(d.url);
                })
              }
            >
              Download workspace ({t.workspaceSnapshot.fileCount} files)
            </button>
          )}
          {t.files.map(({ artifact: f }) => (
            <button
              key={f.id}
              onClick={() =>
                action.mutate(async () => {
                  const d = await api<{ url: string }>(
                    path + "/evidence/" + f.id + "/download",
                    "POST",
                  );
                  window.location.assign(d.url);
                })
              }
            >
              Download {f.filename}
            </button>
          ))}
        </details>
      ))}
    </article>
  );
}
