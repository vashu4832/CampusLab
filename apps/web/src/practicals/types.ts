export type Mode = "FILE_UPLOAD" | "BROWSER_WORKSPACE" | "HYBRID";
export type Rules = {
  formats?: string[];
  maxFiles: number;
  maxBytes?: number;
  maxTotalBytes: number;
};
export type Spec = {
  title: string;
  instructions: string;
  mode: Mode;
  revision: number;
  policy: {
    maxAttempts: number;
    configuration: { mode: Mode; runtime?: string; files?: Rules };
  };
};
export type Draft = Spec & { id: string; subjectId: string };
export type Assignment = {
  id: string;
  dueAt: string;
  version: Spec & { practical: { subjectId: string } };
};
export type Artifact = {
  id: string;
  filename: string;
  state: string;
  detail: string | null;
  bytes: number;
};
export type Receipt = {
  evaluationStatus?:string;
  workspaceSnapshot?: { fileCount: number; bytes: number } | null;
  id: string;
  number: number;
  submittedAt: string;
  member: { account: { name: string } };
  files: { artifact: Artifact }[];
};
