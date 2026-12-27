-- DropIndex
DROP INDEX "Message_conversationId_clientMessageId_key";

-- CreateIndex
CREATE UNIQUE INDEX "Message_conversationId_senderId_clientMessageId_key" ON "Message"("conversationId", "senderId", "clientMessageId");
