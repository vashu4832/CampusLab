-- CreateEnum
CREATE TYPE "SessionState" AS ENUM ('SCHEDULED', 'READY', 'LIVE', 'PAUSED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED');

-- CreateTable
CREATE TABLE "LabSession" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "state" "SessionState" NOT NULL DEFAULT 'SCHEDULED',
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "LabSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attendance" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "source" TEXT NOT NULL,
    "markedBy" UUID NOT NULL,
    "markedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceChange" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "attendanceId" UUID NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "previous" "AttendanceStatus",
    "actorId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "markedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SessionNotice" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SessionNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LabSession_institutionId_startsAt_idx" ON "LabSession"("institutionId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "LabSession_institutionId_id_key" ON "LabSession"("institutionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_sessionId_memberId_key" ON "Attendance"("sessionId", "memberId");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_institutionId_id_key" ON "Attendance"("institutionId", "id");

-- CreateIndex
CREATE INDEX "SessionNotice_institutionId_memberId_createdAt_idx" ON "SessionNotice"("institutionId", "memberId", "createdAt");

-- AddForeignKey
ALTER TABLE "LabSession" ADD CONSTRAINT "LabSession_institutionId_assignmentId_fkey" FOREIGN KEY ("institutionId", "assignmentId") REFERENCES "PracticalAssignment"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_institutionId_memberId_fkey" FOREIGN KEY ("institutionId", "memberId") REFERENCES "Membership"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_institutionId_sessionId_fkey" FOREIGN KEY ("institutionId", "sessionId") REFERENCES "LabSession"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceChange" ADD CONSTRAINT "AttendanceChange_institutionId_attendanceId_fkey" FOREIGN KEY ("institutionId", "attendanceId") REFERENCES "Attendance"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionNotice" ADD CONSTRAINT "SessionNotice_institutionId_memberId_fkey" FOREIGN KEY ("institutionId", "memberId") REFERENCES "Membership"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionNotice" ADD CONSTRAINT "SessionNotice_institutionId_sessionId_fkey" FOREIGN KEY ("institutionId", "sessionId") REFERENCES "LabSession"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LabSession" ADD CONSTRAINT "session_interval" CHECK ("endsAt" > "startsAt");
CREATE TRIGGER immutable_attendance_history BEFORE UPDATE OR DELETE ON "AttendanceChange" FOR EACH ROW EXECUTE FUNCTION campuslab_immutable();
INSERT INTO "RolePermission" ("roleName","permission") VALUES ('FACULTY','session.manage'),('FACULTY','attendance.mark'),('STUDENT','session.join');
