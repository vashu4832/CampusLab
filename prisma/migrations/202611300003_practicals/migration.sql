-- CreateEnum
CREATE TYPE "ExecutionMode" AS ENUM ('BROWSER_WORKSPACE', 'FILE_UPLOAD', 'HYBRID');

-- CreateEnum
CREATE TYPE "ArtifactState" AS ENUM ('PENDING_UPLOAD', 'SCANNING', 'CLEAN', 'REJECTED', 'QUARANTINED', 'REMOVED');

-- CreateTable
CREATE TABLE "Practical" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "mode" "ExecutionMode" NOT NULL,
    "policy" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Practical_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PracticalVersion" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "practicalId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "mode" "ExecutionMode" NOT NULL,
    "policy" JSONB NOT NULL,
    "publishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PracticalVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PracticalAssignment" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PracticalAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Artifact" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "filename" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "state" "ArtifactState" NOT NULL DEFAULT 'PENDING_UPLOAD',
    "detail" TEXT,
    "checksum" TEXT,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Artifact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attempt" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "requestId" UUID NOT NULL,
    "submittedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttemptFile" (
    "institutionId" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "artifactId" UUID NOT NULL,

    CONSTRAINT "AttemptFile_pkey" PRIMARY KEY ("attemptId","artifactId")
);

-- CreateIndex
CREATE INDEX "Practical_institutionId_subjectId_idx" ON "Practical"("institutionId", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "Practical_institutionId_id_key" ON "Practical"("institutionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PracticalVersion_institutionId_id_key" ON "PracticalVersion"("institutionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PracticalVersion_practicalId_revision_key" ON "PracticalVersion"("practicalId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "PracticalAssignment_institutionId_id_key" ON "PracticalAssignment"("institutionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PracticalAssignment_versionId_key" ON "PracticalAssignment"("versionId");

-- CreateIndex
CREATE INDEX "Artifact_state_expiresAt_idx" ON "Artifact"("state", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Artifact_institutionId_assignmentId_memberId_id_key" ON "Artifact"("institutionId", "assignmentId", "memberId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_institutionId_assignmentId_memberId_id_key" ON "Attempt"("institutionId", "assignmentId", "memberId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_assignmentId_memberId_number_key" ON "Attempt"("assignmentId", "memberId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_assignmentId_memberId_requestId_key" ON "Attempt"("assignmentId", "memberId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "AttemptFile_artifactId_key" ON "AttemptFile"("artifactId");

-- CreateIndex
CREATE UNIQUE INDEX "AttemptFile_institutionId_assignmentId_memberId_artifactId_key" ON "AttemptFile"("institutionId", "assignmentId", "memberId", "artifactId");

-- AddForeignKey
ALTER TABLE "Practical" ADD CONSTRAINT "Practical_institutionId_subjectId_fkey" FOREIGN KEY ("institutionId", "subjectId") REFERENCES "AcademicUnit"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Practical" ADD CONSTRAINT "Practical_institutionId_authorId_fkey" FOREIGN KEY ("institutionId", "authorId") REFERENCES "Membership"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalVersion" ADD CONSTRAINT "PracticalVersion_institutionId_practicalId_fkey" FOREIGN KEY ("institutionId", "practicalId") REFERENCES "Practical"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalAssignment" ADD CONSTRAINT "PracticalAssignment_institutionId_versionId_fkey" FOREIGN KEY ("institutionId", "versionId") REFERENCES "PracticalVersion"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Artifact" ADD CONSTRAINT "Artifact_institutionId_assignmentId_fkey" FOREIGN KEY ("institutionId", "assignmentId") REFERENCES "PracticalAssignment"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Artifact" ADD CONSTRAINT "Artifact_institutionId_memberId_fkey" FOREIGN KEY ("institutionId", "memberId") REFERENCES "Membership"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_institutionId_assignmentId_fkey" FOREIGN KEY ("institutionId", "assignmentId") REFERENCES "PracticalAssignment"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_institutionId_memberId_fkey" FOREIGN KEY ("institutionId", "memberId") REFERENCES "Membership"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttemptFile" ADD CONSTRAINT "AttemptFile_institutionId_assignmentId_memberId_attemptId_fkey" FOREIGN KEY ("institutionId", "assignmentId", "memberId", "attemptId") REFERENCES "Attempt"("institutionId", "assignmentId", "memberId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttemptFile" ADD CONSTRAINT "AttemptFile_institutionId_assignmentId_memberId_artifactId_fkey" FOREIGN KEY ("institutionId", "assignmentId", "memberId", "artifactId") REFERENCES "Artifact"("institutionId", "assignmentId", "memberId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE FUNCTION campuslab_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Academic history is immutable'; END;
$$;
CREATE TRIGGER immutable_version BEFORE UPDATE OR DELETE ON "PracticalVersion" FOR EACH ROW EXECUTE FUNCTION campuslab_immutable();
CREATE TRIGGER immutable_assignment BEFORE UPDATE OR DELETE ON "PracticalAssignment" FOR EACH ROW EXECUTE FUNCTION campuslab_immutable();
CREATE TRIGGER immutable_attempt BEFORE UPDATE OR DELETE ON "Attempt" FOR EACH ROW EXECUTE FUNCTION campuslab_immutable();
CREATE TRIGGER immutable_evidence BEFORE UPDATE OR DELETE ON "AttemptFile" FOR EACH ROW EXECUTE FUNCTION campuslab_immutable();
INSERT INTO "RolePermission" ("roleName","permission") VALUES ('FACULTY','practical.manage'),('FACULTY','submission.review'),('STUDENT','submission.create');
ALTER TABLE "Artifact" ADD COLUMN "stagingCleaned" BOOLEAN NOT NULL DEFAULT FALSE;
