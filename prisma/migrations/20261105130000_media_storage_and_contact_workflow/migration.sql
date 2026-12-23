-- Media storage, article indexes, and the contact notification workflow.
--
-- Idempotent: the ContactStatus enum is only rebuilt when the new values are
-- still missing, columns are added with IF NOT EXISTS, indexes are created with
-- IF NOT EXISTS, and the foreign key is guarded by a pg_constraint lookup. The
-- file can therefore be re-applied to an already-migrated database.

-- AlterEnum (only when the enum predates this migration)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    WHERE t.typname = 'ContactStatus' AND e.enumlabel = 'IN_PROGRESS'
  ) THEN
    EXECUTE 'CREATE TYPE "ContactStatus_new" AS ENUM (''NEW'', ''READ'', ''IN_PROGRESS'', ''RESPONDED'', ''ARCHIVED'', ''SPAM'')';
    EXECUTE 'ALTER TABLE "public"."ContactSubmission" ALTER COLUMN "status" DROP DEFAULT';
    EXECUTE 'ALTER TABLE "ContactSubmission" ALTER COLUMN "status" TYPE "ContactStatus_new" USING ("status"::text::"ContactStatus_new")';
    EXECUTE 'ALTER TYPE "ContactStatus" RENAME TO "ContactStatus_old"';
    EXECUTE 'ALTER TYPE "ContactStatus_new" RENAME TO "ContactStatus"';
    EXECUTE 'DROP TYPE "public"."ContactStatus_old"';
    EXECUTE 'ALTER TABLE "ContactSubmission" ALTER COLUMN "status" SET DEFAULT ''NEW''';
  END IF;
END $$;

-- AlterTable
ALTER TABLE "ContactSubmission" ADD COLUMN IF NOT EXISTS "notificationError" TEXT,
ADD COLUMN IF NOT EXISTS "notifiedAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "organization" TEXT;

-- AlterTable
ALTER TABLE "Media" ADD COLUMN IF NOT EXISTS "articleId" TEXT,
ADD COLUMN IF NOT EXISTS "checksum" TEXT,
ADD COLUMN IF NOT EXISTS "storageKey" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Article_status_scheduledFor_idx" ON "Article"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Article_visibility_status_idx" ON "Article"("visibility", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ContactSubmission_status_idx" ON "ContactSubmission"("status");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Media_storageKey_key" ON "Media"("storageKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Media_storageClass_idx" ON "Media"("storageClass");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'Media_articleId_fkey' AND conrelid = '"Media"'::regclass
  ) THEN
    ALTER TABLE "Media" ADD CONSTRAINT "Media_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
