import fs from "node:fs/promises";
import { Buffer } from "node:buffer";
import { constants } from "node:fs";
import path from "node:path";
import process from "node:process";
const root = "/home/project",
  files = [];
let total = 0,
  entries = 0;
async function walk(dir) {
  for (const item of await fs.readdir(dir, { withFileTypes: true })) {
    if (++entries > 512) throw Error("Too many workspace entries");
    const fn = path.join(dir, item.name),
      name = path.relative(root, fn);
    if (
      name.length > 240 ||
      Array.from(name).some(
        (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 92,
      ) ||
      item.isSymbolicLink()
    )
      throw Error("Unsupported workspace path");
    if (item.isDirectory()) {
      await walk(fn);
      continue;
    }
    if (!item.isFile()) throw Error("Only regular files can be submitted");
    const handle = await fs.open(
      fn,
      constants.O_NOFOLLOW | constants.O_RDONLY | constants.O_NONBLOCK,
    );
    try {
      const before = await handle.stat();
      const real = await fs.realpath("/proc/self/fd/" + handle.fd);
      if (
        !real.startsWith(root + "/") ||
        !before.isFile() ||
        before.size > 2 * 1024 * 1024 ||
        total + before.size > 8 * 1024 * 1024
      )
        throw Error("Snapshot limit exceeded");
      const data = Buffer.alloc(before.size);
      let offset = 0;
      while (offset < data.length) {
        const read = await handle.read(
          data,
          offset,
          data.length - offset,
          offset,
        );
        if (!read.bytesRead) throw Error("File changed");
        offset += read.bytesRead;
      }
      const after = await handle.stat();
      if (before.size !== after.size || before.mtimeMs !== after.mtimeMs)
        throw Error("Save your files and retry");
      files.push({ path: name, data: data.toString("base64") });
      total += data.length;
    } finally {
      await handle.close();
    }
  }
}
await walk(root);
if (!files.length) throw Error("Save at least one file before submitting");
files.sort((a, b) => a.path.localeCompare(b.path));
process.stdout.write(
  JSON.stringify({ format: "campuslab-workspace-v1", files }),
);
