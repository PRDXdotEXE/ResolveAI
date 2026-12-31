-- AlterTable
ALTER TABLE "EvalRun" ADD COLUMN "routeMode" TEXT NOT NULL DEFAULT 'ROUTER';
ALTER TABLE "EvalRun" ADD COLUMN "routeBreakdown" JSONB;
ALTER TABLE "EvalRun" ADD COLUMN "fallbackRate" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "EvalCaseResult" ADD COLUMN "routeTier" TEXT;
ALTER TABLE "EvalCaseResult" ADD COLUMN "routeModel" TEXT;
ALTER TABLE "EvalCaseResult" ADD COLUMN "routeFallback" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "EvalCaseResult" ADD COLUMN "routeReasons" TEXT[] DEFAULT ARRAY[]::TEXT[];
