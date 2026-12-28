-- Snapshot golden-case fields onto each result so deleting a case cannot erase history.
ALTER TABLE "EvalCaseResult" ADD COLUMN "caseName" TEXT;
ALTER TABLE "EvalCaseResult" ADD COLUMN "question" TEXT;
ALTER TABLE "EvalCaseResult" ADD COLUMN "expectedBehavior" "EvalExpectedBehavior";
ALTER TABLE "EvalCaseResult" ADD COLUMN "expectedDocTitle" TEXT;
ALTER TABLE "EvalCaseResult" ADD COLUMN "expectedKeyPoints" TEXT[] DEFAULT ARRAY[]::TEXT[];

UPDATE "EvalCaseResult" AS result
SET
  "caseName" = eval_case."name",
  "question" = eval_case."question",
  "expectedBehavior" = eval_case."expectedBehavior",
  "expectedDocTitle" = eval_case."expectedDocTitle",
  "expectedKeyPoints" = eval_case."expectedKeyPoints"
FROM "EvalCase" AS eval_case
WHERE result."caseId" = eval_case."id";

UPDATE "EvalCaseResult"
SET
  "caseName" = COALESCE("caseName", 'Deleted case'),
  "question" = COALESCE("question", ''),
  "expectedBehavior" = COALESCE("expectedBehavior", 'ANSWER'),
  "expectedKeyPoints" = COALESCE("expectedKeyPoints", ARRAY[]::TEXT[]);

ALTER TABLE "EvalCaseResult" ALTER COLUMN "caseName" SET NOT NULL;
ALTER TABLE "EvalCaseResult" ALTER COLUMN "question" SET NOT NULL;
ALTER TABLE "EvalCaseResult" ALTER COLUMN "expectedBehavior" SET NOT NULL;
ALTER TABLE "EvalCaseResult" ALTER COLUMN "expectedKeyPoints" SET NOT NULL;
ALTER TABLE "EvalCaseResult" ALTER COLUMN "expectedKeyPoints" DROP DEFAULT;

ALTER TABLE "EvalCaseResult" DROP CONSTRAINT "EvalCaseResult_caseId_fkey";
