import { URL } from "node:url";
import { readFileSync, appendFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
const path = new URL("../.env", import.meta.url);
const env = readFileSync(path, "utf8");
for (const name of ["ACCESS_SECRET", "REFRESH_SECRET"]) {
  if (!new RegExp("^" + name + "=", "m").test(env))
    appendFileSync(
      path,
      "\n" + name + "=" + randomBytes(48).toString("base64url") + "\n",
    );
}
