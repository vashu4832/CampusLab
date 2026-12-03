import { it, expect } from "vitest";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createApp } from "../src/app.js";
it.each([true, false])(
  "reports dependency readiness %s separately from liveness",
  async (available) => {
    const server = createApp(async () => {
      if (!available) throw Error("private connection details");
    }).listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const url = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
      expect((await fetch(url + "/api/health")).status).toBe(200);
      const result = await fetch(url + "/api/ready");
      expect(result.status).toBe(available ? 200 : 503);
      expect(await result.json()).toEqual({
        status: available ? "ready" : "unavailable",
      });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
);
