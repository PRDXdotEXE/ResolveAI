-- CreateEnum
CREATE TYPE "EvalRunKind" AS ENUM ('GOLDEN', 'REPLAY');

-- AlterTable
ALTER TABLE "EvalRun" ADD COLUMN "kind" "EvalRunKind" NOT NULL DEFAULT 'GOLDEN';
ALTER TABLE "EvalRun" ADD COLUMN "offlineDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "EvalRun" ADD COLUMN "meanBaselineChange" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "meanLearningChange" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "medianBaselineChange" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "medianLearningChange" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "improvedShare" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "editReductionPct" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "baselineGroundedness" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "learningGroundedness" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "groundednessDelta" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "groundingRegressed" BOOLEAN;
ALTER TABLE "EvalRun" ADD COLUMN "baselineCitationAccuracy" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "learningCitationAccuracy" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "latencyDeltaMs" DOUBLE PRECISION;
ALTER TABLE "EvalRun" ADD COLUMN "tokenDelta" INTEGER;
ALTER TABLE "EvalRun" ADD COLUMN "costDeltaUsd" DOUBLE PRECISION;

-- CreateIndex
CREATE INDEX "EvalRun_kind_createdAt_idx" ON "EvalRun"("kind", "createdAt");

-- CreateTable
CREATE TABLE "ReplayCaseResult" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "exampleId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "humanReply" TEXT NOT NULL,
    "outcome" "ReplyExampleOutcome" NOT NULL,
    "baselineDraft" TEXT NOT NULL,
    "learningDraft" TEXT NOT NULL,
    "baselineChangeRatio" DOUBLE PRECISION NOT NULL,
    "learningChangeRatio" DOUBLE PRECISION NOT NULL,
    "improved" BOOLEAN NOT NULL,
    "baselineGrounded" BOOLEAN NOT NULL,
    "learningGrounded" BOOLEAN NOT NULL,
    "baselineGroundedness" DOUBLE PRECISION,
    "learningGroundedness" DOUBLE PRECISION,
    "baselineCitationCorrect" BOOLEAN NOT NULL,
    "learningCitationCorrect" BOOLEAN NOT NULL,
    "baselineSimilarity" DOUBLE PRECISION,
    "learningSimilarity" DOUBLE PRECISION,
    "baselineLatencyMs" INTEGER NOT NULL,
    "learningLatencyMs" INTEGER NOT NULL,
    "baselineTokens" INTEGER NOT NULL,
    "learningTokens" INTEGER NOT NULL,
    "baselineCostUsd" DOUBLE PRECISION NOT NULL,
    "learningCostUsd" DOUBLE PRECISION NOT NULL,
    "learnedFromIds" TEXT[],
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReplayCaseResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReplayCaseResult_runId_idx" ON "ReplayCaseResult"("runId");

-- CreateIndex
CREATE INDEX "ReplayCaseResult_exampleId_idx" ON "ReplayCaseResult"("exampleId");

-- AddForeignKey
ALTER TABLE "ReplayCaseResult" ADD CONSTRAINT "ReplayCaseResult_runId_fkey" FOREIGN KEY ("runId") REFERENCES "EvalRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
