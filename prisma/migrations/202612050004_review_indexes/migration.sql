CREATE INDEX "AcademicAccess_subjectId_memberId_idx" ON "AcademicAccess" ("subjectId","memberId");
CREATE INDEX "Attempt_institutionId_submittedAt_idx" ON "Attempt" ("institutionId","submittedAt");
CREATE INDEX "Artifact_institutionId_memberId_createdAt_idx" ON "Artifact" ("institutionId","memberId","createdAt");
CREATE TRIGGER immutable_test_plan BEFORE UPDATE OR DELETE ON "TestPlan" FOR EACH ROW EXECUTE FUNCTION campuslab_immutable();
CREATE TRIGGER immutable_published_rubric BEFORE UPDATE OR DELETE ON "Rubric" FOR EACH ROW WHEN (OLD.published) EXECUTE FUNCTION campuslab_immutable();
ALTER TABLE "GradeRevision" ADD CONSTRAINT grade_bounds CHECK (maximum > 0 AND points >= 0 AND points <= maximum AND revision > 0);
