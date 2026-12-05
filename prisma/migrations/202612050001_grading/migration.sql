-- CreateEnum
CREATE TYPE "GradeState" AS ENUM ('DRAFT', 'FINAL', 'PUBLISHED', 'RESUBMISSION_REQUESTED');

-- CreateTable
CREATE TABLE "Rubric" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "criteria" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "published" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Rubric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GradeRevision" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "evaluatorId" UUID NOT NULL,
    "rubricId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "state" "GradeState" NOT NULL,
    "scores" JSONB NOT NULL,
    "points" DECIMAL(8,2) NOT NULL,
    "maximum" INTEGER NOT NULL,
    "feedback" TEXT NOT NULL,
    "privateNotes" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GradeRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Rubric_institutionId_subjectId_idx" ON "Rubric"("institutionId", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "Rubric_institutionId_id_key" ON "Rubric"("institutionId", "id");

-- CreateIndex
CREATE INDEX "GradeRevision_institutionId_memberId_state_createdAt_idx" ON "GradeRevision"("institutionId", "memberId", "state", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "GradeRevision_attemptId_revision_key" ON "GradeRevision"("attemptId", "revision");

-- AddForeignKey
ALTER TABLE "Rubric" ADD CONSTRAINT "Rubric_institutionId_subjectId_fkey" FOREIGN KEY ("institutionId", "subjectId") REFERENCES "AcademicUnit"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rubric" ADD CONSTRAINT "Rubric_institutionId_authorId_fkey" FOREIGN KEY ("institutionId", "authorId") REFERENCES "Membership"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeRevision" ADD CONSTRAINT "GradeRevision_institutionId_assignmentId_memberId_attemptI_fkey" FOREIGN KEY ("institutionId", "assignmentId", "memberId", "attemptId") REFERENCES "Attempt"("institutionId", "assignmentId", "memberId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeRevision" ADD CONSTRAINT "GradeRevision_institutionId_evaluatorId_fkey" FOREIGN KEY ("institutionId", "evaluatorId") REFERENCES "Membership"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeRevision" ADD CONSTRAINT "GradeRevision_institutionId_rubricId_fkey" FOREIGN KEY ("institutionId", "rubricId") REFERENCES "Rubric"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TRIGGER immutable_grade BEFORE UPDATE OR DELETE ON "GradeRevision" FOR EACH ROW EXECUTE FUNCTION campuslab_immutable();
