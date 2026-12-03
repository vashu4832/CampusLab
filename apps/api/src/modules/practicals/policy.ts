import { z } from "zod";
import { HttpError } from "../contracts.js";
export const formats = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  txt: "text/plain",
} as const;
const filePolicy = z.object({
  formats: z
    .array(z.enum(["pdf", "png", "jpg", "txt"]))
    .min(1)
    .max(4),
  maxFiles: z.number().int().min(1).max(8),
  maxBytes: z
    .number()
    .int()
    .min(1)
    .max(16 * 1024 * 1024),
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
    .min(1)
    .max(128)
    .regex(/^[\w -]+(?:\.[\w -]+)*\.[a-zA-Z0-9]+$/),
  mime: z.string().max(80),
  bytes: z.number().int().positive(),
});
export function checkFile(
  file: z.infer<typeof metadata>,
  rule: z.infer<typeof filePolicy>,
) {
  const ext = file.filename
    .split(".")
    .pop()!
    .toLowerCase() as keyof typeof formats;
  if (
    !rule.formats.includes(ext) ||
    formats[ext] !== file.mime ||
    file.bytes > rule.maxBytes
  )
    throw new HttpError(
      422,
      "File type or size is outside the assignment policy",
    );
}
export function signatureMatches(mime: string, data: Buffer) {
  if (mime === "application/pdf")
    return (
      data.subarray(0, 5).toString() === "%PDF-" &&
      data.subarray(-1024).includes(Buffer.from("%%EOF"))
    );
  if (mime === "image/png")
    return (
      data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
      data.subarray(12, 16).toString() === "IHDR" &&
      data.subarray(-8, -4).toString() === "IEND"
    );
  if (mime === "image/jpeg")
    return (
      data.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex")) &&
      data.subarray(-2).equals(Buffer.from("ffd9", "hex"))
    );
  if (mime === "text/plain") {
    try {
      return (
        !data.includes(0) &&
        new TextDecoder("utf-8", { fatal: true }).decode(data).length > 0
      );
    } catch {
      return false;
    }
  }
  return false;
}
