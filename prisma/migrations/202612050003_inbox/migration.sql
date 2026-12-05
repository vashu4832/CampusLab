-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "institutionId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "subjectId" UUID,
    "assignmentId" UUID,
    "attemptId" UUID,
    "workspaceId" UUID,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "deliverAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "until" TIMESTAMPTZ(3),
    "readAt" TIMESTAMPTZ(3),

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Notification_institutionId_memberId_deliverAt_idx" ON "Notification"("institutionId", "memberId", "deliverAt");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_institutionId_memberId_fkey" FOREIGN KEY ("institutionId", "memberId") REFERENCES "Membership"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_institutionId_subjectId_fkey" FOREIGN KEY ("institutionId", "subjectId") REFERENCES "AcademicUnit"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Delivery is atomic with the academic event. Future rows become visible on their due date.
CREATE FUNCTION campuslab_deliver_notice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE aid uuid; tid uuid; wid uuid; student uuid; audience text; event text; caption text;
        scheduled timestamptz := now(); expires timestamptz; sid uuid; title text;
BEGIN
 IF TG_TABLE_NAME = 'PracticalAssignment' THEN
   aid := NEW.id; audience := 'STUDENT'; event := 'practical.published'; caption := 'New practical';
 ELSIF TG_TABLE_NAME = 'SessionNotice' THEN
   SELECT "assignmentId" INTO aid FROM "LabSession" WHERE id=NEW."sessionId";
   student := NEW."memberId"; event := 'session.notice'; caption := NEW.message;
 ELSIF TG_TABLE_NAME = 'Attendance' THEN
   SELECT "assignmentId" INTO aid FROM "LabSession" WHERE id=NEW."sessionId";
   student := NEW."memberId"; event := 'attendance.marked'; caption := 'Attendance marked '||lower(NEW.status::text);
 ELSIF TG_TABLE_NAME = 'Attempt' THEN
   aid:=NEW."assignmentId"; tid:=NEW.id; audience:='FACULTY'; event:='submission.received'; caption:='Submission received';
 ELSIF TG_TABLE_NAME = 'Workspace' THEN
   SELECT "assignmentId" INTO aid FROM "LabSession" WHERE id=NEW."sessionId";
   wid:=NEW.id; student:=NEW."memberId"; event:='workspace.expiring'; caption:='Workspace expires soon';
   scheduled:=greatest(now(),NEW."expiresAt"-interval '10 minutes');expires:=NEW."expiresAt";
 ELSIF TG_TABLE_NAME = 'GradeRevision' THEN
   aid:=NEW."assignmentId";tid:=NEW."attemptId";
   IF NEW.state='FINAL' THEN student:=NEW."evaluatorId";event:='evaluation.final';caption:='Evaluation ready to publish';
   ELSIF NEW.state IN ('PUBLISHED','RESUBMISSION_REQUESTED') THEN student:=NEW."memberId";event:='evaluation.'||lower(NEW.state::text);
     caption:=CASE WHEN NEW.state='PUBLISHED' THEN 'Marks and feedback published' ELSE 'Resubmission requested' END;
   ELSE RETURN NEW; END IF;
 END IF;
 SELECT p."subjectId",v.title INTO sid,title FROM "PracticalAssignment" a JOIN "PracticalVersion" v ON v.id=a."versionId" JOIN "Practical" p ON p.id=v."practicalId" WHERE a.id=aid;
 INSERT INTO "Notification" ("institutionId","memberId","subjectId","assignmentId","attemptId","workspaceId",kind,message,"deliverAt",until)
 SELECT NEW."institutionId",m.id,sid,aid,tid,wid,event,caption||' · '||title,scheduled,expires
 FROM "AcademicAccess" x JOIN "Membership" m ON m.id=x."memberId" AND m.active
 WHERE x."institutionId"=NEW."institutionId" AND x."subjectId"=sid AND (m.id=student OR m."roleName"=audience);
 IF event='practical.published' THEN
   INSERT INTO "Notification" ("institutionId","memberId","subjectId","assignmentId",kind,message,"deliverAt",until)
   SELECT NEW."institutionId",x."memberId",sid,aid,'deadline.approaching','Deadline approaching · '||title,greatest(now(),NEW."dueAt"-interval '24 hours'),NEW."dueAt"
   FROM "AcademicAccess" x JOIN "Membership" m ON m.id=x."memberId" AND m.active AND m."roleName"='STUDENT'
   WHERE x."subjectId"=sid AND x."institutionId"=NEW."institutionId";
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER notice_publish AFTER INSERT ON "PracticalAssignment" FOR EACH ROW EXECUTE FUNCTION campuslab_deliver_notice();
CREATE TRIGGER notice_session AFTER INSERT ON "SessionNotice" FOR EACH ROW EXECUTE FUNCTION campuslab_deliver_notice();
CREATE TRIGGER notice_attendance AFTER INSERT OR UPDATE OF status ON "Attendance" FOR EACH ROW EXECUTE FUNCTION campuslab_deliver_notice();
CREATE TRIGGER notice_attempt AFTER INSERT ON "Attempt" FOR EACH ROW EXECUTE FUNCTION campuslab_deliver_notice();
CREATE TRIGGER notice_workspace AFTER INSERT ON "Workspace" FOR EACH ROW EXECUTE FUNCTION campuslab_deliver_notice();
CREATE TRIGGER notice_grade AFTER INSERT ON "GradeRevision" FOR EACH ROW EXECUTE FUNCTION campuslab_deliver_notice();
