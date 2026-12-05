import { Client } from "minio";
export function objectStore(env: NodeJS.ProcessEnv) {
  const client = new Client({
    endPoint: env.MINIO_ENDPOINT!,
    port: Number(env.MINIO_PORT),
    useSSL: env.MINIO_TLS === "true",
    accessKey: env.MINIO_ROOT_USER!,
    secretKey: env.MINIO_ROOT_PASSWORD!,
  });
  const bucket = env.ARTIFACT_BUCKET ?? "campuslab-desktop-artifacts";
  let ready: Promise<void> | undefined;
  async function ensure() {
    if (!(await client.bucketExists(bucket))) {
      try {
        await client.makeBucket(bucket);
      } catch (e) {
        if (!(await client.bucketExists(bucket))) throw e;
      }
    }
  }
  return {
    client,
    bucket,
    async init() {
      ready ??= ensure().catch((e) => {
        ready = undefined;
        throw e;
      });
      await ready;
    },
    async upload(id: string, mime: string, bytes: number, expiresAt: Date) {
      await this.init();
      const p = client.newPostPolicy();
      p.setBucket(bucket);
      p.setKey("incoming/" + id);
      p.setContentType(mime);
      p.setContentLengthRange(bytes, bytes);
      p.setExpires(expiresAt);
      return client.presignedPostPolicy(p);
    },
    download(id: string, checksum: string, filename: string) {
      return client.presignedGetObject(
        bucket,
        "evidence/" + id + "/" + checksum,
        60,
        {
          "response-content-disposition":
            'attachment; filename="' +
            filename.replace(/[^A-Za-z0-9._() -]/g, "_") +
            '"',
          "response-content-type": "application/octet-stream",
        },
      );
    },
  };
}
export type ObjectStore = ReturnType<typeof objectStore>;
