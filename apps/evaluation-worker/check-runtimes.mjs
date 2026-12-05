import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import process from "node:process";
import { evaluate } from "./src/execution.ts";
const programs = [
  ["C", "main.c", '#include <stdio.h>\nint main(void){puts("42");}'],
  ["CPP", "main.cpp", "#include <iostream>\nint main(){std::cout<<42;}"],
  [
    "JAVA",
    "Main.java",
    "class Main { public static void main(String[] args){System.out.println(42);} }",
  ],
  ["PYTHON", "main.py", "print(int(input())+1)"],
  ["SQL", "query.sql", "SELECT 42;"],
  ["WEB", "app.js", "console.log(42)"],
  ["PHP", "index.php", "<?php echo 42;"],
];
for (const [runtime, path, source] of programs) {
  const archive = JSON.stringify({
    format: "campuslab-workspace-v1",
    files: [{ path, data: Buffer.from(source).toString("base64") }],
  });
  const result = await evaluate(runtime, archive, {
    name: "Reference output",
    input: runtime === "PYTHON" ? "41\n" : "",
    expected: "42",
    marks: 2,
  });
  assert.equal(result.passed, true, runtime + " " + result.error);
  assert.equal(result.awarded, 2);
  process.stdout.write(runtime + " check passed\n");
}
const archiveOf = (source) =>
  JSON.stringify({
    format: "campuslab-workspace-v1",
    files: [{ path: "main.py", data: Buffer.from(source).toString("base64") }],
  });
const isolation = await evaluate(
  "PYTHON",
  archiveOf(
    "import os,socket\nassert os.getuid()!=0\nassert not os.path.exists('/var/run/docker.sock')\nassert all(name=='lo' for _,name in socket.if_nameindex())\nprint('isolated')",
  ),
  { name: "isolation", input: "", expected: "isolated", marks: 1 },
);
assert.equal(isolation.passed, true);
const timeout = await evaluate(
  "PYTHON",
  archiveOf("import time\ntime.sleep(30)"),
  { name: "deadline", input: "", expected: "", marks: 1 },
);
assert.equal(timeout.passed, false);
assert.equal(timeout.error, "Execution timed out");
process.stdout.write(
  "Network, identity, Docker socket and timeout checks passed\n",
);
