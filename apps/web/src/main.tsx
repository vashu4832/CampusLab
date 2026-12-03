import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Link } from "react-router";
import { Portal } from "./Portal";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import "./style.css";
function ServiceStatus() {
  const query = useQuery({
    queryKey: ["ready"],
    queryFn: async () => {
      const response = await fetch("/api/ready", {
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok || (await response.json()).status !== "ready")
        throw new Error("Unavailable");
      return true;
    },
    retry: false,
    refetchInterval: 30000,
  });
  return (
    <main>
      <header>CampusLab</header>
      <section>
        <h1>Service status</h1>
        <p aria-live="polite">
          {query.isFetching
            ? "Checking platform services…"
            : query.isError
              ? "Platform services are unavailable."
              : "Platform services are ready."}
        </p>
        <button disabled={query.isFetching} onClick={() => query.refetch()}>
          Check again
        </button>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <BrowserRouter>
      <Routes>
        <Route path="/status" element={<ServiceStatus />} />
        <Route
          path="/"
          element={
            <main>
              <Portal />
              <footer>
                <Link to="/status">Service status</Link>
              </footer>
            </main>
          }
        />
      </Routes>
    </BrowserRouter>
  </QueryClientProvider>,
);
