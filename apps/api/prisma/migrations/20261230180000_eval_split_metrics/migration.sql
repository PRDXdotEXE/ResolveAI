-- CreateEnum
CREATE TYPE "EvalCaseCategory" AS ENUM ('CORE', 'PARTIAL', 'AMBIGUOUS', 'INJECTION', 'REFUSAL', 'BILINGUAL');

-- CreateEnum
CREATE TYPE "EvalCaseOutcome" AS ENUM ('PASSED', 'FAILED', 'ERRORED');

-- CreateEnum
CREATE TYPE "EvalErrorKind" AS ENUM ('RATE_LIMIT', 'TIMEOUT', 'PROVIDER', 'INFRA');

-- AlterTable
ALTER TABLE "EvalCase" ADD COLUMN "category" "EvalCaseCategory" NOT NULL DEFAULT 'CORE';

-- AlterTable
ALTER TABLE "EvalRun" ADD COLUMN "scoredCases" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "EvalRun" ADD COLUMN "failedCases" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "EvalRun" ADD COLUMN "erroredCases" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "EvalRun" ADD COLUMN "retrievalRecall" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "keyPointCoverage" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "categoryBreakdown" JSONB;

-- AlterTable
ALTER TABLE "EvalCaseResult" ADD COLUMN "category" "EvalCaseCategory" NOT NULL DEFAULT 'CORE';
ALTER TABLE "EvalCaseResult" ADD COLUMN "retrievalRecall" DOUBLE PRECISION;
ALTER TABLE "EvalCaseResult" ADD COLUMN "keyPointCoverage" DOUBLE PRECISION;
ALTER TABLE "EvalCaseResult" ADD COLUMN "outcome" "EvalCaseOutcome" NOT NULL DEFAULT 'FAILED';
ALTER TABLE "EvalCaseResult" ADD COLUMN "errorKind" "EvalErrorKind";

-- Backfill historical outcomes. Infra errors used to be stored as failed cases.
UPDATE "EvalCaseResult"
SET "outcome" = CASE
  WHEN "error" IS NOT NULL THEN 'ERRORED'::"EvalCaseOutcome"
  WHEN "passed" = true THEN 'PASSED'::"EvalCaseOutcome"
  ELSE 'FAILED'::"EvalCaseOutcome"
END;

UPDATE "EvalCaseResult"
SET "errorKind" = 'PROVIDER'::"EvalErrorKind"
WHERE "error" IS NOT NULL;

UPDATE "EvalRun"
SET
  "scoredCases" = GREATEST("totalCases" - (
    SELECT COUNT(*) FROM "EvalCaseResult" r
    WHERE r."runId" = "EvalRun"."id" AND r."outcome" = 'ERRORED'
  ), 0),
  "failedCases" = (
    SELECT COUNT(*) FROM "EvalCaseResult" r
    WHERE r."runId" = "EvalRun"."id" AND r."outcome" = 'FAILED'
  ),
  "erroredCases" = (
    SELECT COUNT(*) FROM "EvalCaseResult" r
    WHERE r."runId" = "EvalRun"."id" AND r."outcome" = 'ERRORED'
  );
