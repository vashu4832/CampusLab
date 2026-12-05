-- CreateEnum
CREATE TYPE "RunState" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETE', 'FAILED');

-- CreateTable
CREATE TABLE "TestPlan" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "cases" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TestPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluationRun" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "requesterId" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "state" "RunState" NOT NULL DEFAULT 'QUEUED',
    "results" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMPTZ(3),
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "EvaluationRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TestPlan_assignmentId_createdAt_idx" ON "TestPlan"("assignmentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TestPlan_institutionId_assignmentId_id_key" ON "TestPlan"("institutionId", "assignmentId", "id");

-- CreateIndex
CREATE INDEX "EvaluationRun_state_createdAt_idx" ON "EvaluationRun"("state", "createdAt");

-- CreateIndex
CREATE INDEX "EvaluationRun_attemptId_createdAt_idx" ON "EvaluationRun"("attemptId", "createdAt");

-- AddForeignKey
ALTER TABLE "TestPlan" ADD CONSTRAINT "TestPlan_institutionId_assignmentId_fkey" FOREIGN KEY ("institutionId", "assignmentId") REFERENCES "PracticalAssignment"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestPlan" ADD CONSTRAINT "TestPlan_institutionId_authorId_fkey" FOREIGN KEY ("institutionId", "authorId") REFERENCES "Membership"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluationRun" ADD CONSTRAINT "EvaluationRun_institutionId_requesterId_fkey" FOREIGN KEY ("institutionId", "requesterId") REFERENCES "Membership"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluationRun" ADD CONSTRAINT "EvaluationRun_institutionId_assignmentId_planId_fkey" FOREIGN KEY ("institutionId", "assignmentId", "planId") REFERENCES "TestPlan"("institutionId", "assignmentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluationRun" ADD CONSTRAINT "EvaluationRun_institutionId_assignmentId_memberId_attemptI_fkey" FOREIGN KEY ("institutionId", "assignmentId", "memberId", "attemptId") REFERENCES "Attempt"("institutionId", "assignmentId", "memberId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "one_pending_run" ON "EvaluationRun" ("attemptId") WHERE state IN ('QUEUED', 'RUNNING');
