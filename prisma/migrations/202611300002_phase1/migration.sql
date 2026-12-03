-- CreateEnum
CREATE TYPE "AcademicKind" AS ENUM ('DEPARTMENT', 'PROGRAM', 'YEAR', 'SEMESTER', 'COURSE', 'SECTION', 'BATCH', 'SUBJECT');

-- CreateTable
CREATE TABLE "Account" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshSession" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "digest" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Role" (
    "name" TEXT NOT NULL,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "roleName" TEXT NOT NULL,
    "permission" TEXT NOT NULL,

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("roleName","permission")
);

-- CreateTable
CREATE TABLE "Membership" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "roleName" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademicUnit" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "kind" "AcademicKind" NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parentId" UUID,

    CONSTRAINT "AcademicUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademicAccess" (
    "institutionId" UUID NOT NULL,
    "memberId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,

    CONSTRAINT "AcademicAccess_pkey" PRIMARY KEY ("institutionId","memberId","subjectId")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "resourceId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Account_email_key" ON "Account"("email");

-- CreateIndex
CREATE INDEX "RefreshSession_accountId_idx" ON "RefreshSession"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_institutionId_accountId_key" ON "Membership"("institutionId", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_institutionId_id_key" ON "Membership"("institutionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AcademicUnit_institutionId_id_key" ON "AcademicUnit"("institutionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AcademicUnit_institutionId_parentId_kind_code_key" ON "AcademicUnit"("institutionId", "parentId", "kind", "code");

-- CreateIndex
CREATE INDEX "AuditEvent_institutionId_createdAt_idx" ON "AuditEvent"("institutionId", "createdAt");

-- AddForeignKey
ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_roleName_fkey" FOREIGN KEY ("roleName") REFERENCES "Role"("name") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_roleName_fkey" FOREIGN KEY ("roleName") REFERENCES "Role"("name") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademicUnit" ADD CONSTRAINT "AcademicUnit_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademicUnit" ADD CONSTRAINT "AcademicUnit_institutionId_parentId_fkey" FOREIGN KEY ("institutionId", "parentId") REFERENCES "AcademicUnit"("institutionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademicAccess" ADD CONSTRAINT "AcademicAccess_institutionId_memberId_fkey" FOREIGN KEY ("institutionId", "memberId") REFERENCES "Membership"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademicAccess" ADD CONSTRAINT "AcademicAccess_institutionId_subjectId_fkey" FOREIGN KEY ("institutionId", "subjectId") REFERENCES "AcademicUnit"("institutionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "AcademicUnit_root_code" ON "AcademicUnit" ("institutionId","kind","code") WHERE "parentId" IS NULL;
INSERT INTO "Role" ("name") VALUES ('ADMIN'),('FACULTY'),('STUDENT');
INSERT INTO "RolePermission" ("roleName","permission") VALUES
('ADMIN','academic.manage'),('ADMIN','user.manage'),('ADMIN','audit.view'),('ADMIN','academic.view.all'),
('FACULTY','subject.teach'),('STUDENT','subject.study');
