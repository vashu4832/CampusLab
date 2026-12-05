import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
type Entry = { path: string; data: string };
export function SourceReview({ url }: { url: string }) {
  const [open, setOpen] = useState(false),
    [name, select] = useState("");
  const query = useQuery({
    queryKey: [url, "preview"],
    enabled: open,
    queryFn: async () => {
      const grant = await api<{ url: string }>(url, "POST"),
        response = await fetch(grant.url, { credentials: "omit" });
      if (!response.ok) throw Error("Unable to load the submitted project.");
      const archive = await response.json();
      if (
        archive.format !== "campuslab-workspace-v1" ||
        !Array.isArray(archive.files)
      )
        throw Error("Unrecognized project snapshot");
      return archive.files as Entry[];
    },
  });
  const file = query.data?.find((f) => f.path === name) ?? query.data?.[0];
  let preview = "";
  if (open && file) {
    if (file.data.length > 88000)
      preview = "Download the snapshot to review this larger file.";
    else
      try {
        const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
        if (bytes.includes(0)) throw Error();
        preview = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        preview = "Binary file. Download the snapshot to inspect it.";
      }
  }
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Review submitted source</summary>
      {open &&
        (query.error ? (
          <p role="alert">{query.error.message}</p>
        ) : file ? (
          <>
            <label>
              Project file
              <select
                value={file.path}
                onChange={(e) => select(e.target.value)}
              >
                {query.data?.map((f) => (
                  <option key={f.path}>{f.path}</option>
                ))}
              </select>
            </label>
            <pre>{preview}</pre>
          </>
        ) : (
          <p>Loading saved project…</p>
        ))}
    </details>
  );
}
