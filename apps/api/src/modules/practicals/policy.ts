import { z } from "zod";
import { HttpError } from "../contracts.js";
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const filePolicy = z.object({
  // Accept historical policy JSON without modifying its published version.
  formats: z.array(z.string()).optional(),
  maxBytes: z.number().optional(),
  maxFiles: z.number().int().min(1).max(8),
  maxTotalBytes: z
    .number()
    .int()
    .min(1)
    .max(64 * 1024 * 1024),
});
const runtime = z.enum(["C", "CPP", "JAVA", "PYTHON", "SQL", "PHP", "WEB"]);
export const configuration = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("BROWSER_WORKSPACE"), runtime }),
  z.object({ mode: z.literal("FILE_UPLOAD"), files: filePolicy }),
  z.object({ mode: z.literal("HYBRID"), runtime, files: filePolicy }),
]);
export const draft = z.object({
  title: z.string().trim().min(1).max(180),
  instructions: z.string().trim().min(1).max(12000),
  configuration,
  maxAttempts: z.number().int().min(1).max(10),
});
export const policy = z.object({
  configuration,
  maxAttempts: z.number().int().min(1).max(10),
});
export const metadata = z.object({
  filename: z
    .string()
    .trim()
    .min(1)
    .max(240)
    .refine(
      (name) => !/[\\/]/.test(name) && name !== "." && name !== "..",
      "Use a filename without directories",
    )
    .transform((name) =>
      Array.from(name.normalize("NFC"))
        .map((c) => (/[\p{L}\p{N}._() +-]/u.test(c) ? c : "_"))
        .join(""),
    ),
  mime: z.unknown().transform(() => "application/octet-stream"),
  bytes: z.number().int().nonnegative(),
});
export function checkFile(file: z.infer<typeof metadata>) {
  if (file.bytes > MAX_FILE_BYTES)
    throw new HttpError(422, "Maximum 10 MB per file.");
}
