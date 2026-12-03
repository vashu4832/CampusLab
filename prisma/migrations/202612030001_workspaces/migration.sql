-- CreateEnum
CREATE TYPE "WorkspaceState" AS ENUM ('QUEUED', 'PROVISIONING', 'RUNNING', 'SUSPENDED', 'SUBMITTED', 'EXPIRED', 'FAILED', 'TERMINATED');

-- CreateEnum
CREATE TYPE "WorkspaceCommand" AS ENUM ('START', 'SUSPEND', 'RESUME', 'SUBMIT', 'TERMINATE');

-- CreateTable
CREATE TABLE "Workspace" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "loginSessionId" UUID NOT NULL,
    "runtime" TEXT NOT NULL,
    "templateVersion" TEXT NOT NULL,
    "state" "WorkspaceState" NOT NULL DEFAULT 'QUEUED',
    "command" "WorkspaceCommand",
    "requestId" UUID,
    "artifactIds" UUID[],
    "port" INTEGER,
    "error" TEXT,
    "ticketDigest" TEXT,
    "ticketUntil" TIMESTAMPTZ(3),
    "accessDigest" TEXT,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "cleanedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceSnapshot" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "checksum" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "fileCount" INTEGER NOT NULL,

    CONSTRAINT "WorkspaceSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Workspace_state_expiresAt_idx" ON "Workspace"("state", "expiresAt");

-- CreateIndex
CREATE INDEX "Workspace_sessionId_memberId_idx" ON "Workspace"("sessionId", "memberId");

-- CreateIndex
CREATE UNIQUE INDEX "Workspace_institutionId_memberId_id_key" ON "Workspace"("institutionId", "memberId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceSnapshot_workspaceId_key" ON "WorkspaceSnapshot"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceSnapshot_attemptId_key" ON "WorkspaceSnapshot"("attemptId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceSnapshot_institutionId_memberId_workspaceId_key" ON "WorkspaceSnapshot"("institutionId", "memberId", "workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceSnapshot_institutionId_assignmentId_memberId_attem_key" ON "WorkspaceSnapshot"("institutionId", "assignmentId", "memberId", "attemptId");

-- AddForeignKey
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_institutionId_sessionId_fkey" FOREIGN KEY ("institutionId", "sessionId") REFERENCES "LabSession"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_institutionId_memberId_fkey" FOREIGN KEY ("institutionId", "memberId") REFERENCES "Membership"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceSnapshot" ADD CONSTRAINT "WorkspaceSnapshot_institutionId_memberId_workspaceId_fkey" FOREIGN KEY ("institutionId", "memberId", "workspaceId") REFERENCES "Workspace"("institutionId", "memberId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceSnapshot" ADD CONSTRAINT "WorkspaceSnapshot_institutionId_assignmentId_memberId_atte_fkey" FOREIGN KEY ("institutionId", "assignmentId", "memberId", "attemptId") REFERENCES "Attempt"("institutionId", "assignmentId", "memberId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "one_active_workspace_per_student_session" ON "Workspace" ("sessionId","memberId") WHERE state IN ('QUEUED','PROVISIONING','RUNNING','SUSPENDED');
CREATE TRIGGER immutable_workspace_snapshot BEFORE UPDATE OR DELETE ON "WorkspaceSnapshot" FOR EACH ROW EXECUTE FUNCTION campuslab_immutable();
INSERT INTO "RolePermission" ("roleName","permission") VALUES ('STUDENT','workspace.use'),('FACULTY','workspace.monitor');
