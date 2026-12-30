-- CreateEnum
CREATE TYPE "ReplyExampleOutcome" AS ENUM ('APPROVED', 'EDITED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReplyExampleCategory" AS ENUM ('TONE', 'WRONG_FACT', 'MISSING_INFO', 'TOO_LONG', 'POLICY', 'FORMATTING', 'NONE');

-- CreateTable
CREATE TABLE "ReplyExample" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "customerMessage" TEXT NOT NULL,
    "sentReply" TEXT,
    "outcome" "ReplyExampleOutcome" NOT NULL,
    "category" "ReplyExampleCategory" NOT NULL,
    "lesson" TEXT,
    "rejectReason" TEXT,
    "changeRatio" DOUBLE PRECISION NOT NULL,
    "questionEmbedding" vector(768),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "labeledAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReplyExample_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReplyExample_draftId_key" ON "ReplyExample"("draftId");

-- CreateIndex
CREATE INDEX "ReplyExample_createdAt_id_idx" ON "ReplyExample"("createdAt", "id");

-- CreateIndex
CREATE INDEX "ReplyExample_active_createdAt_idx" ON "ReplyExample"("active", "createdAt");

-- CreateIndex
CREATE INDEX "ReplyExample_questionEmbedding_hnsw_idx" ON "ReplyExample" USING hnsw ("questionEmbedding" vector_cosine_ops);

-- AddForeignKey
ALTER TABLE "ReplyExample" ADD CONSTRAINT "ReplyExample_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "AiDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE;
