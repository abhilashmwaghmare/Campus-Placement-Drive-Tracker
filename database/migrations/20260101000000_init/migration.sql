-- CreateEnum
CREATE TYPE "DriveStatus" AS ENUM ('UPCOMING', 'OPEN', 'INTERVIEWING', 'CLOSED');

-- CreateEnum
CREATE TYPE "ApplicationStage" AS ENUM ('APPLIED', 'SHORTLISTED', 'INTERVIEW', 'OFFERED', 'REJECTED');

-- CreateTable
CREATE TABLE "placement_drives" (
    "id" UUID NOT NULL,
    "company_name" VARCHAR(120) NOT NULL,
    "role_title" VARCHAR(120) NOT NULL,
    "package_lpa" DECIMAL(6,2) NOT NULL,
    "location" VARCHAR(120) NOT NULL,
    "drive_date" TIMESTAMP(3) NOT NULL,
    "min_cgpa" DECIMAL(3,2) NOT NULL,
    "max_seats" INTEGER NOT NULL,
    "status" "DriveStatus" NOT NULL DEFAULT 'UPCOMING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "placement_drives_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "applications" (
    "id" UUID NOT NULL,
    "drive_id" UUID NOT NULL,
    "student_name" VARCHAR(120) NOT NULL,
    "roll_number" VARCHAR(40) NOT NULL,
    "email" VARCHAR(160) NOT NULL,
    "cgpa" DECIMAL(3,2) NOT NULL,
    "stage" "ApplicationStage" NOT NULL DEFAULT 'APPLIED',
    "notes" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "drive_id" UUID,
    "event_type" VARCHAR(80) NOT NULL,
    "summary" VARCHAR(400) NOT NULL,
    "request_id" VARCHAR(64) NOT NULL,
    "source_service" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "placement_drives_status_drive_date_idx" ON "placement_drives"("status", "drive_date");

-- CreateIndex
CREATE INDEX "applications_drive_id_stage_idx" ON "applications"("drive_id", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "applications_drive_id_roll_number_key" ON "applications"("drive_id", "roll_number");

-- CreateIndex
CREATE INDEX "audit_events_created_at_idx" ON "audit_events"("created_at" DESC);

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_drive_id_fkey" FOREIGN KEY ("drive_id") REFERENCES "placement_drives"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_drive_id_fkey" FOREIGN KEY ("drive_id") REFERENCES "placement_drives"("id") ON DELETE SET NULL ON UPDATE CASCADE;
