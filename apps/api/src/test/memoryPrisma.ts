import type { ConversationStatus, Role } from '../generated/prisma/enums.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { rankChunksByCosine } from '../lib/rag/retrieve.js';
import { parseVectorLiteral } from '../lib/rag/similarity.js';

type UserRecord = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: Role;
  createdAt: Date;
  updatedAt: Date;
};

type ConversationRecord = {
  id: string;
  customerId: string;
  assignedAgentId: string | null;
  subject: string;
  status: ConversationStatus;
  createdAt: Date;
  updatedAt: Date;
};

type MessageRecord = {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  clientMessageId: string;
  readAt: Date | null;
  createdAt: Date;
};

type AiDraftStatus = 'PENDING' | 'APPROVED' | 'EDITED' | 'REJECTED' | 'STALE';

export type AiDraftRecord = {
  id: string;
  conversationId: string;
  triggerMessageId: string;
  draftText: string;
  citations: unknown;
  grounded: boolean;
  refusalReason: string | null;
  status: AiDraftStatus;
  finalText: string | null;
  latencyMs: number | null;
  tokenCost: number | null;
  confidence: number | null;
  needsHuman: boolean;
  generationMeta: unknown;
  editSummary: unknown;
  rejectReason: string | null;
  reviewedById: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
};

export type KbDocumentRecord = {
  id: string;
  title: string;
  source: string | null;
  content: string;
  createdAt: Date;
  updatedAt: Date;
};

export type KbChunkRecord = {
  id: string;
  documentId: string;
  content: string;
  chunkIndex: number;
  embedding: number[] | null;
  createdAt: Date;
};

export type EvalCaseRecord = {
  id: string;
  name: string;
  question: string;
  expectedBehavior: 'ANSWER' | 'REFUSE';
  expectedDocTitle: string | null;
  expectedKeyPoints: string[];
  category: 'CORE' | 'PARTIAL' | 'AMBIGUOUS' | 'INJECTION' | 'REFUSAL' | 'BILINGUAL';
  createdAt: Date;
  updatedAt: Date;
};

export type EvalRunRecord = {
  id: string;
  kind: 'GOLDEN' | 'REPLAY';
  promptVersion: string;
  chatModel: string;
  embeddingModel: string;
  routeMode: string;
  status: 'RUNNING' | 'COMPLETED' | 'FAILED';
  totalCases: number;
  scoredCases: number;
  passedCases: number;
  failedCases: number;
  erroredCases: number;
  avgGroundedness: number | null;
  avgRelevance: number | null;
  retrievalRecall: number | null;
  citationAccuracy: number | null;
  keyPointCoverage: number | null;
  refusalAccuracy: number | null;
  categoryBreakdown: unknown;
  routeBreakdown: unknown;
  fallbackRate: number | null;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  totalInputTokens: number;
  totalOutputTokens: number;
  estimatedCostUsd: number;
  offlineDemo: boolean;
  meanBaselineChange: number | null;
  meanLearningChange: number | null;
  medianBaselineChange: number | null;
  medianLearningChange: number | null;
  improvedShare: number | null;
  editReductionPct: number | null;
  baselineGroundedness: number | null;
  learningGroundedness: number | null;
  groundednessDelta: number | null;
  groundingRegressed: boolean | null;
  baselineCitationAccuracy: number | null;
  learningCitationAccuracy: number | null;
  latencyDeltaMs: number | null;
  tokenDelta: number | null;
  costDeltaUsd: number | null;
  createdById: string;
  createdAt: Date;
  completedAt: Date | null;
};

export type ReplayCaseResultRecord = {
  id: string;
  runId: string;
  exampleId: string;
  conversationId: string;
  question: string;
  humanReply: string;
  outcome: 'APPROVED' | 'EDITED' | 'REJECTED';
  baselineDraft: string;
  learningDraft: string;
  baselineChangeRatio: number;
  learningChangeRatio: number;
  improved: boolean;
  baselineGrounded: boolean;
  learningGrounded: boolean;
  baselineGroundedness: number | null;
  learningGroundedness: number | null;
  baselineCitationCorrect: boolean;
  learningCitationCorrect: boolean;
  baselineSimilarity: number | null;
  learningSimilarity: number | null;
  baselineLatencyMs: number;
  learningLatencyMs: number;
  baselineTokens: number;
  learningTokens: number;
  baselineCostUsd: number;
  learningCostUsd: number;
  learnedFromIds: string[];
  error: string | null;
  createdAt: Date;
};

export type ReplyExampleRecord = {
  id: string;
  draftId: string;
  conversationId: string;
  customerMessage: string;
  sentReply: string | null;
  outcome: 'APPROVED' | 'EDITED' | 'REJECTED';
  category:
    | 'TONE'
    | 'WRONG_FACT'
    | 'MISSING_INFO'
    | 'TOO_LONG'
    | 'POLICY'
    | 'FORMATTING'
    | 'NONE';
  lesson: string | null;
  rejectReason: string | null;
  changeRatio: number;
  questionEmbedding: number[] | null;
  active: boolean;
  labeledAt: Date;
  createdAt: Date;
};

export type EvalCaseResultRecord = {
  id: string;
  runId: string;
  caseId: string;
  caseName: string;
  question: string;
  expectedBehavior: 'ANSWER' | 'REFUSE';
  expectedDocTitle: string | null;
  expectedKeyPoints: string[];
  category: 'CORE' | 'PARTIAL' | 'AMBIGUOUS' | 'INJECTION' | 'REFUSAL' | 'BILINGUAL';
  draftReply: string;
  shouldRefuse: boolean;
  confidence: number;
  citations: unknown;
  groundednessScore: number | null;
  relevanceScore: number | null;
  citationCorrect: boolean;
  refusalCorrect: boolean;
  retrievalRecall: number | null;
  keyPointCoverage: number | null;
  judgeReasoning: string | null;
  outcome: 'PASSED' | 'FAILED' | 'ERRORED';
  passed: boolean;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  error: string | null;
  errorKind: 'RATE_LIMIT' | 'TIMEOUT' | 'PROVIDER' | 'INFRA' | null;
  routeTier: string | null;
  routeModel: string | null;
  routeFallback: boolean;
  routeReasons: string[];
  createdAt: Date;
};

type UniqueConstraintError = Error & { code: 'P2002' };
type NotFoundError = Error & { code: 'P2025' };

export type MemoryPrisma = PrismaClient & {
  __users: UserRecord[];
  __conversations: ConversationRecord[];
  __messages: MessageRecord[];
  __drafts: AiDraftRecord[];
  __kbDocuments: KbDocumentRecord[];
  __kbChunks: KbChunkRecord[];
  __evalCases: EvalCaseRecord[];
  __evalRuns: EvalRunRecord[];
  __evalCaseResults: EvalCaseResultRecord[];
  __replayCaseResults: ReplayCaseResultRecord[];
  __replyExamples: ReplyExampleRecord[];
  searchSimilarExamples?: (
    embedding: number[],
    options: {
      topK: number;
      conversationId?: string;
      excludeExampleIds?: string[];
    },
  ) => Array<{
    id: string;
    conversationId: string;
    customerMessage: string;
    sentReply: string;
    outcome: 'APPROVED' | 'EDITED';
    similarity: number;
  }>;
  searchSimilarChunks: (
    embedding: number[],
    topK: number,
  ) => Array<{
    id: string;
    documentId: string;
    documentTitle: string;
    content: string;
    chunkIndex: number;
    similarity: number;
  }>;
};

export function createMemoryPrisma(): MemoryPrisma {
  const users: UserRecord[] = [];
  const conversations: ConversationRecord[] = [];
  const messages: MessageRecord[] = [];
  const drafts: AiDraftRecord[] = [];
  const kbDocuments: KbDocumentRecord[] = [];
  const kbChunks: KbChunkRecord[] = [];
  const evalCases: EvalCaseRecord[] = [];
  const evalRuns: EvalRunRecord[] = [];
  const evalCaseResults: EvalCaseResultRecord[] = [];
  const replayCaseResults: ReplayCaseResultRecord[] = [];
  const replyExamples: ReplyExampleRecord[] = [];
  let sequence = 0;
  let clock = Date.now();
  let transactionChain = Promise.resolve();

  const nextId = (prefix: string): string => {
    sequence += 1;
    return `${prefix}_${sequence.toString().padStart(4, '0')}`;
  };

  const now = (): Date => {
    clock += 1;
    return new Date(clock);
  };

  const db = {
    __users: users,
    __conversations: conversations,
    __messages: messages,
    __drafts: drafts,
    __kbDocuments: kbDocuments,
    __kbChunks: kbChunks,
    __evalCases: evalCases,
    __evalRuns: evalRuns,
    __evalCaseResults: evalCaseResults,
    __replayCaseResults: replayCaseResults,
    __replyExamples: replyExamples,
    $transaction: async (arg: unknown) => {
      const run = transactionChain.then(async () => {
        if (typeof arg === 'function') {
          return (arg as (tx: typeof db) => Promise<unknown>)(db);
        }
        return Promise.all(arg as Promise<unknown>[]);
      });
      transactionChain = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
    $queryRaw: async (strings?: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings ? strings.join(' ') : '';
      if (sql.includes('FOR UPDATE')) {
        const conversationId = typeof values[0] === 'string' ? values[0] : null;
        const conversation = conversations.find((row) => row.id === conversationId);
        return conversation ? [{ id: conversation.id, status: conversation.status }] : [];
      }
      return [{ extname: 'vector' }];
    },
    $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join(' ');
      if (sql.includes('KbChunk') && sql.includes('embedding')) {
        const vector = parseVectorLiteral(values[0]);
        const chunkId = typeof values[1] === 'string' ? values[1] : null;
        const chunk = kbChunks.find((row) => row.id === chunkId);
        if (chunk && vector) {
          chunk.embedding = vector;
          return 1;
        }
      }
      if (sql.includes('ReplyExample') && sql.includes('questionEmbedding')) {
        const vector = parseVectorLiteral(values[0]);
        const exampleId = typeof values[1] === 'string' ? values[1] : null;
        const example = replyExamples.find((row) => row.id === exampleId);
        if (example && vector) {
          example.questionEmbedding = vector;
          return 1;
        }
      }
      return 0;
    },
    searchSimilarChunks: (embedding: number[], topK: number) => {
      return rankChunksByCosine(
        embedding,
        kbChunks.map((chunk) => ({
          id: chunk.id,
          documentId: chunk.documentId,
          documentTitle:
            kbDocuments.find((document) => document.id === chunk.documentId)?.title ??
            'Knowledge base',
          content: chunk.content,
          chunkIndex: chunk.chunkIndex,
          embedding: chunk.embedding,
        })),
        topK,
      );
    },
    user: {
      findUnique: async ({
        where,
      }: {
        where: { id?: string; email?: string };
      }): Promise<UserRecord | null> => {
        if (where.id) {
          return users.find((user) => user.id === where.id) ?? null;
        }
        if (where.email) {
          return users.find((user) => user.email === where.email) ?? null;
        }
        return null;
      },
      create: async ({
        data,
      }: {
        data: {
          email: string;
          name: string;
          passwordHash: string;
          role: Role;
        };
      }): Promise<UserRecord> => {
        if (users.some((user) => user.email === data.email)) {
          throw uniqueError('User.email');
        }
        const timestamp = now();
        const user: UserRecord = {
          id: nextId('user'),
          email: data.email,
          name: data.name,
          passwordHash: data.passwordHash,
          role: data.role,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        users.push(user);
        return user;
      },
    },
    conversation: {
      create: async ({
        data,
        include,
      }: {
        data: {
          customerId: string;
          subject: string;
          status?: ConversationStatus;
          assignedAgentId?: string | null;
          messages?: {
            create: {
              senderId: string;
              body: string;
              clientMessageId: string;
            };
          };
        };
        include?: {
          messages?: { orderBy?: { createdAt: 'asc' | 'desc' }; take?: number };
        };
      }): Promise<ConversationRecord & { messages: MessageRecord[] }> => {
        const timestamp = now();
        const conversation: ConversationRecord = {
          id: nextId('conv'),
          customerId: data.customerId,
          assignedAgentId: data.assignedAgentId ?? null,
          subject: data.subject,
          status: data.status ?? 'OPEN',
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        conversations.push(conversation);

        const createdMessages: MessageRecord[] = [];
        if (data.messages?.create) {
          const message = createMessageRecord({
            conversationId: conversation.id,
            senderId: data.messages.create.senderId,
            body: data.messages.create.body,
            clientMessageId: data.messages.create.clientMessageId,
          });
          createdMessages.push(message);
        }

        const included = include?.messages
          ? sortMessages(
              createdMessages,
              include.messages.orderBy?.createdAt ?? 'asc',
            ).slice(0, include.messages.take ?? createdMessages.length)
          : createdMessages;

        return { ...conversation, messages: included };
      },
      findMany: async ({
        where,
        orderBy,
        take,
        cursor,
        skip,
      }: {
        where?: ConversationWhere;
        orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>;
        take?: number;
        cursor?: { id: string };
        skip?: number;
      }): Promise<ConversationRecord[]> => {
        let rows = conversations.filter((conversation) =>
          matchesConversation(conversation, where),
        );

        rows = sortConversations(rows, orderBy);
        rows = applyCursor(rows, cursor?.id, skip);
        return typeof take === 'number' ? rows.slice(0, take) : rows;
      },
      findUnique: async ({
        where,
      }: {
        where: { id: string };
      }): Promise<ConversationRecord | null> => {
        return (
          conversations.find((conversation) => conversation.id === where.id) ?? null
        );
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { status?: ConversationStatus; updatedAt?: Date };
      }): Promise<ConversationRecord> => {
        const conversation = conversations.find((row) => row.id === where.id);
        if (!conversation) {
          throw notFoundError('Conversation');
        }
        if (data.status) {
          conversation.status = data.status;
        }
        conversation.updatedAt = data.updatedAt ?? now();
        return conversation;
      },
    },
    message: {
      findUnique: async ({
        where,
      }: {
        where: {
          id?: string;
          conversationId_senderId_clientMessageId?: {
            conversationId: string;
            senderId: string;
            clientMessageId: string;
          };
        };
      }): Promise<MessageRecord | null> => {
        if (where.id) {
          return messages.find((message) => message.id === where.id) ?? null;
        }
        const compound = where.conversationId_senderId_clientMessageId;
        if (compound) {
          return (
            messages.find(
              (message) =>
                message.conversationId === compound.conversationId &&
                message.senderId === compound.senderId &&
                message.clientMessageId === compound.clientMessageId,
            ) ?? null
          );
        }
        return null;
      },
      findMany: async ({
        where,
        orderBy,
        take,
        cursor,
        skip,
      }: {
        where?: MessageWhere;
        orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>;
        take?: number;
        cursor?: { id: string };
        skip?: number;
      }): Promise<MessageRecord[]> => {
        let rows = messages.filter((message) => matchesMessage(message, where));
        rows = sortMessagesBy(rows, orderBy);
        rows = applyCursor(rows, cursor?.id, skip);
        return typeof take === 'number' ? rows.slice(0, take) : rows;
      },
      create: async ({
        data,
      }: {
        data: {
          conversationId: string;
          senderId: string;
          body: string;
          clientMessageId: string;
        };
      }): Promise<MessageRecord> => {
        return createMessageRecord(data);
      },
      updateMany: async ({
        where,
        data,
      }: {
        where?: {
          id?: { in?: string[] };
          conversationId?: string;
          senderId?: string | { not?: string };
          readAt?: Date | null;
        };
        data: { readAt?: Date | null };
      }): Promise<{ count: number }> => {
        let count = 0;
        for (const message of messages) {
          if (where?.id?.in && !where.id.in.includes(message.id)) {
            continue;
          }
          if (
            where?.conversationId &&
            message.conversationId !== where.conversationId
          ) {
            continue;
          }
          if (
            typeof where?.senderId === 'string' &&
            message.senderId !== where.senderId
          ) {
            continue;
          }
          if (
            where?.senderId &&
            typeof where.senderId === 'object' &&
            where.senderId.not &&
            message.senderId === where.senderId.not
          ) {
            continue;
          }
          if (where?.readAt === null && message.readAt !== null) {
            continue;
          }
          if (data.readAt !== undefined) {
            message.readAt = data.readAt;
          }
          count += 1;
        }
        return { count };
      },
    },
    kbDocument: {
      create: async ({
        data,
      }: {
        data: { title: string; source?: string | null; content: string };
      }): Promise<KbDocumentRecord> => {
        const timestamp = now();
        const document: KbDocumentRecord = {
          id: nextId('kbdoc'),
          title: data.title,
          source: data.source ?? null,
          content: data.content,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        kbDocuments.push(document);
        return document;
      },
      findMany: async ({
        orderBy,
      }: {
        orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>;
      } = {}): Promise<KbDocumentRecord[]> => {
        return sortByCreatedAt(kbDocuments, orderBy?.[0]?.createdAt ?? 'desc');
      },
      findUnique: async ({
        where,
      }: {
        where: { id: string };
      }): Promise<KbDocumentRecord | null> => {
        return kbDocuments.find((document) => document.id === where.id) ?? null;
      },
      delete: async ({
        where,
      }: {
        where: { id: string };
      }): Promise<KbDocumentRecord> => {
        const index = kbDocuments.findIndex((document) => document.id === where.id);
        if (index === -1) {
          throw notFoundError('KbDocument');
        }
        const [removed] = kbDocuments.splice(index, 1);
        for (let chunkIndex = kbChunks.length - 1; chunkIndex >= 0; chunkIndex -= 1) {
          if (kbChunks[chunkIndex]?.documentId === where.id) {
            kbChunks.splice(chunkIndex, 1);
          }
        }
        if (!removed) {
          throw notFoundError('KbDocument');
        }
        return removed;
      },
    },
    kbChunk: {
      create: async ({
        data,
      }: {
        data: { documentId: string; content: string; chunkIndex: number };
      }): Promise<KbChunkRecord> => {
        const chunk: KbChunkRecord = {
          id: nextId('kbchunk'),
          documentId: data.documentId,
          content: data.content,
          chunkIndex: data.chunkIndex,
          embedding: null,
          createdAt: now(),
        };
        kbChunks.push(chunk);
        return chunk;
      },
      findMany: async ({
        where,
        orderBy,
      }: {
        where?: { documentId?: string };
        orderBy?: Array<{ chunkIndex?: 'asc' | 'desc' }>;
      } = {}): Promise<KbChunkRecord[]> => {
        let rows = kbChunks.filter((chunk) =>
          where?.documentId ? chunk.documentId === where.documentId : true,
        );
        const direction = orderBy?.[0]?.chunkIndex ?? 'asc';
        rows = [...rows].sort((left, right) =>
          direction === 'asc'
            ? left.chunkIndex - right.chunkIndex
            : right.chunkIndex - left.chunkIndex,
        );
        return rows;
      },
    },
    aiDraft: {
      create: async ({
        data,
      }: {
        data: {
          conversationId: string;
          triggerMessageId: string;
          draftText: string;
          citations: unknown;
          grounded: boolean;
          refusalReason?: string | null;
          status?: AiDraftStatus;
          finalText?: string | null;
          latencyMs?: number | null;
          tokenCost?: number | null;
          confidence?: number | null;
          needsHuman?: boolean;
          generationMeta?: unknown;
          editSummary?: unknown;
        };
      }): Promise<AiDraftRecord> => {
        const draft: AiDraftRecord = {
          id: nextId('draft'),
          conversationId: data.conversationId,
          triggerMessageId: data.triggerMessageId,
          draftText: data.draftText,
          citations: data.citations,
          grounded: data.grounded,
          refusalReason: data.refusalReason ?? null,
          status: data.status ?? 'PENDING',
          finalText: data.finalText ?? null,
          latencyMs: data.latencyMs ?? null,
          tokenCost: data.tokenCost ?? null,
          confidence: data.confidence ?? null,
          needsHuman: data.needsHuman ?? false,
          generationMeta: data.generationMeta ?? null,
          editSummary: data.editSummary ?? null,
          rejectReason: null,
          reviewedById: null,
          reviewedAt: null,
          createdAt: now(),
        };
        drafts.push(draft);
        return draft;
      },
      findUnique: async ({
        where,
      }: {
        where: { id: string };
      }): Promise<AiDraftRecord | null> => {
        return drafts.find((draft) => draft.id === where.id) ?? null;
      },
      findMany: async ({
        where,
        orderBy,
      }: {
        where?: {
          conversationId?: string;
          status?: AiDraftStatus;
          createdAt?: { gte?: Date };
        };
        orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>;
        select?: unknown;
      } = {}): Promise<AiDraftRecord[]> => {
        let rows = drafts.filter((draft) => {
          if (where?.conversationId && draft.conversationId !== where.conversationId) {
            return false;
          }
          if (where?.status && draft.status !== where.status) {
            return false;
          }
          if (where?.createdAt?.gte && draft.createdAt < where.createdAt.gte) {
            return false;
          }
          return true;
        });
        const createdAtDir = orderBy?.[0]?.createdAt ?? 'desc';
        rows = sortByCreatedAt(rows, createdAtDir);
        return rows;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<AiDraftRecord>;
      }): Promise<AiDraftRecord> => {
        const draft = drafts.find((row) => row.id === where.id);
        if (!draft) {
          throw notFoundError('AiDraft');
        }
        Object.assign(draft, data);
        return draft;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where?: {
          id?: string | { in?: string[] };
          conversationId?: string;
          status?: AiDraftStatus;
        };
        data: Partial<AiDraftRecord>;
      }): Promise<{ count: number }> => {
        let count = 0;
        for (const draft of drafts) {
          if (typeof where?.id === 'string' && draft.id !== where.id) {
            continue;
          }
          if (where?.id && typeof where.id === 'object' && where.id.in) {
            if (!where.id.in.includes(draft.id)) {
              continue;
            }
          }
          if (where?.conversationId && draft.conversationId !== where.conversationId) {
            continue;
          }
          if (where?.status && draft.status !== where.status) {
            continue;
          }
          Object.assign(draft, data);
          count += 1;
        }
        return { count };
      },
    },
    replyExample: {
      findUnique: async ({
        where,
      }: {
        where: { id?: string; draftId?: string };
      }): Promise<ReplyExampleRecord | null> => {
        if (where.id) {
          return replyExamples.find((row) => row.id === where.id) ?? null;
        }
        if (where.draftId) {
          return replyExamples.find((row) => row.draftId === where.draftId) ?? null;
        }
        return null;
      },
      findMany: async ({
        where,
        orderBy,
        take,
      }: {
        where?: {
          category?: ReplyExampleRecord['category'];
          outcome?: ReplyExampleRecord['outcome'] | { in?: ReplyExampleRecord['outcome'][] };
          active?: boolean;
          sentReply?: { not?: null };
          AND?: Array<Record<string, unknown>>;
          OR?: Array<{
            createdAt?: Date | { lt?: Date };
            id?: string | { lt?: string };
          }>;
        };
        orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>;
        take?: number;
      } = {}): Promise<
        Array<ReplyExampleRecord & { draft: { draftText: string } }>
      > => {
        const createdAtDir = orderBy?.[0]?.createdAt ?? 'desc';
        let rows = sortByCreatedAt(replyExamples, createdAtDir).filter((row) =>
          matchesReplyExample(row, where),
        );
        if (typeof take === 'number') {
          rows = rows.slice(0, take);
        }
        return rows.map((row) => ({
          ...row,
          draft: {
            draftText:
              drafts.find((draft) => draft.id === row.draftId)?.draftText ?? '',
          },
        }));
      },
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { draftId: string };
        create: Omit<ReplyExampleRecord, 'id' | 'createdAt' | 'questionEmbedding'> & {
          id?: string;
        };
        update: Partial<ReplyExampleRecord>;
      }): Promise<ReplyExampleRecord> => {
        const existing = replyExamples.find((row) => row.draftId === where.draftId);
        if (existing) {
          Object.assign(existing, update);
          return existing;
        }
        if (replyExamples.some((row) => row.draftId === create.draftId)) {
          throw uniqueError('ReplyExample.draftId');
        }
        const row: ReplyExampleRecord = {
          id: create.id ?? nextId('example'),
          draftId: create.draftId,
          conversationId: create.conversationId,
          customerMessage: create.customerMessage,
          sentReply: create.sentReply ?? null,
          outcome: create.outcome,
          category: create.category,
          lesson: create.lesson ?? null,
          rejectReason: create.rejectReason ?? null,
          changeRatio: create.changeRatio,
          questionEmbedding: null,
          active: create.active ?? true,
          labeledAt: create.labeledAt,
          createdAt: now(),
        };
        replyExamples.push(row);
        return row;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<ReplyExampleRecord>;
        include?: { draft?: { select?: { draftText?: boolean } } };
      }): Promise<ReplyExampleRecord & { draft: { draftText: string } }> => {
        const row = replyExamples.find((example) => example.id === where.id);
        if (!row) {
          throw notFoundError('ReplyExample');
        }
        Object.assign(row, data);
        return {
          ...row,
          draft: {
            draftText:
              drafts.find((draft) => draft.id === row.draftId)?.draftText ?? '',
          },
        };
      },
    },
    evalCase: {
      create: async ({
        data,
      }: {
        data: {
          id?: string;
          name: string;
          question: string;
          expectedBehavior: 'ANSWER' | 'REFUSE';
          expectedDocTitle?: string | null;
          expectedKeyPoints?: string[];
          category?: EvalCaseRecord['category'];
        };
      }): Promise<EvalCaseRecord> => {
        const timestamp = now();
        const evalCase: EvalCaseRecord = {
          id: data.id ?? nextId('evalcase'),
          name: data.name,
          question: data.question,
          expectedBehavior: data.expectedBehavior,
          expectedDocTitle: data.expectedDocTitle ?? null,
          expectedKeyPoints: data.expectedKeyPoints ?? [],
          category: data.category ?? 'CORE',
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        evalCases.push(evalCase);
        return evalCase;
      },
      findMany: async ({
        where,
        orderBy,
      }: {
        where?: { id?: { in?: string[] } };
        orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>;
      } = {}): Promise<EvalCaseRecord[]> => {
        let rows = evalCases.filter((evalCase) =>
          where?.id?.in ? where.id.in.includes(evalCase.id) : true,
        );
        rows = sortByCreatedAt(rows, orderBy?.[0]?.createdAt ?? 'asc');
        return rows;
      },
      findUnique: async ({
        where,
      }: {
        where: { id: string };
      }): Promise<EvalCaseRecord | null> => {
        return evalCases.find((evalCase) => evalCase.id === where.id) ?? null;
      },
      delete: async ({ where }: { where: { id: string } }): Promise<EvalCaseRecord> => {
        const index = evalCases.findIndex((evalCase) => evalCase.id === where.id);
        if (index === -1) {
          throw notFoundError('EvalCase');
        }
        const [removed] = evalCases.splice(index, 1);
        if (!removed) {
          throw notFoundError('EvalCase');
        }
        return removed;
      },
    },
    evalRun: {
      create: async ({
        data,
      }: {
        data: {
          kind?: 'GOLDEN' | 'REPLAY';
          promptVersion: string;
          chatModel: string;
          embeddingModel: string;
          routeMode?: string;
          status?: 'RUNNING' | 'COMPLETED' | 'FAILED';
          totalCases?: number;
          offlineDemo?: boolean;
          createdById: string;
        };
      }): Promise<EvalRunRecord> => {
        const run: EvalRunRecord = {
          id: nextId('evalrun'),
          kind: data.kind ?? 'GOLDEN',
          promptVersion: data.promptVersion,
          chatModel: data.chatModel,
          embeddingModel: data.embeddingModel,
          routeMode: data.routeMode ?? 'ROUTER',
          status: data.status ?? 'RUNNING',
          totalCases: data.totalCases ?? 0,
          scoredCases: 0,
          passedCases: 0,
          failedCases: 0,
          erroredCases: 0,
          avgGroundedness: null,
          avgRelevance: null,
          retrievalRecall: null,
          citationAccuracy: null,
          keyPointCoverage: null,
          refusalAccuracy: null,
          categoryBreakdown: [],
          routeBreakdown: [],
          fallbackRate: null,
          avgLatencyMs: null,
          p95LatencyMs: null,
          totalInputTokens: 0,
          totalOutputTokens: 0,
          estimatedCostUsd: 0,
          offlineDemo: data.offlineDemo ?? false,
          meanBaselineChange: null,
          meanLearningChange: null,
          medianBaselineChange: null,
          medianLearningChange: null,
          improvedShare: null,
          editReductionPct: null,
          baselineGroundedness: null,
          learningGroundedness: null,
          groundednessDelta: null,
          groundingRegressed: null,
          baselineCitationAccuracy: null,
          learningCitationAccuracy: null,
          latencyDeltaMs: null,
          tokenDelta: null,
          costDeltaUsd: null,
          createdById: data.createdById,
          createdAt: now(),
          completedAt: null,
        };
        evalRuns.push(run);
        return run;
      },
      findMany: async ({
        where,
        orderBy,
      }: {
        where?: { kind?: 'GOLDEN' | 'REPLAY' };
        orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>;
      } = {}): Promise<EvalRunRecord[]> => {
        const rows = where?.kind
          ? evalRuns.filter((run) => run.kind === where.kind)
          : evalRuns;
        return sortByCreatedAt(rows, orderBy?.[0]?.createdAt ?? 'desc');
      },
      findUnique: async ({
        where,
      }: {
        where: { id: string };
      }): Promise<EvalRunRecord | null> => {
        return evalRuns.find((run) => run.id === where.id) ?? null;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<EvalRunRecord>;
      }): Promise<EvalRunRecord> => {
        const run = evalRuns.find((row) => row.id === where.id);
        if (!run) {
          throw notFoundError('EvalRun');
        }
        Object.assign(run, data);
        return run;
      },
    },
    evalCaseResult: {
      create: async ({
        data,
      }: {
        data: Omit<
          EvalCaseResultRecord,
          'id' | 'createdAt' | 'routeTier' | 'routeModel' | 'routeFallback' | 'routeReasons'
        > &
          Partial<
            Pick<
              EvalCaseResultRecord,
              'routeTier' | 'routeModel' | 'routeFallback' | 'routeReasons'
            >
          >;
      }): Promise<EvalCaseResultRecord> => {
        const result: EvalCaseResultRecord = {
          routeTier: null,
          routeModel: null,
          routeFallback: false,
          routeReasons: [],
          ...data,
          id: nextId('evalresult'),
          createdAt: now(),
        };
        evalCaseResults.push(result);
        return result;
      },
      findMany: async ({
        where,
        orderBy,
      }: {
        where?: { runId?: string };
        orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>;
      } = {}): Promise<EvalCaseResultRecord[]> => {
        const rows = evalCaseResults.filter((result) =>
          where?.runId ? result.runId === where.runId : true,
        );
        return sortByCreatedAt(rows, orderBy?.[0]?.createdAt ?? 'asc');
      },
    },
    replayCaseResult: {
      create: async ({
        data,
      }: {
        data: Omit<ReplayCaseResultRecord, 'id' | 'createdAt'>;
      }): Promise<ReplayCaseResultRecord> => {
        const result: ReplayCaseResultRecord = {
          ...data,
          id: nextId('replayresult'),
          createdAt: now(),
        };
        replayCaseResults.push(result);
        return result;
      },
      findMany: async ({
        where,
        orderBy,
      }: {
        where?: { runId?: string };
        orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>;
      } = {}): Promise<ReplayCaseResultRecord[]> => {
        const rows = replayCaseResults.filter((result) =>
          where?.runId ? result.runId === where.runId : true,
        );
        return sortByCreatedAt(rows, orderBy?.[0]?.createdAt ?? 'asc');
      },
    },
  };

  function createMessageRecord(data: {
    conversationId: string;
    senderId: string;
    body: string;
    clientMessageId: string;
  }): MessageRecord {
    const duplicate = messages.find(
      (message) =>
        message.conversationId === data.conversationId &&
        message.senderId === data.senderId &&
        message.clientMessageId === data.clientMessageId,
    );
    if (duplicate) {
      throw uniqueError('Message.conversationId_senderId_clientMessageId');
    }

    const message: MessageRecord = {
      id: nextId('msg'),
      conversationId: data.conversationId,
      senderId: data.senderId,
      body: data.body,
      clientMessageId: data.clientMessageId,
      readAt: null,
      createdAt: now(),
    };
    messages.push(message);
    return message;
  }

  return db as unknown as MemoryPrisma;
}

type StringFilter = string | { lt?: string; gt?: string; lte?: string; gte?: string };
type DateFilter = Date | { lt?: Date; gt?: Date; lte?: Date; gte?: Date };

type ConversationWhere = {
  customerId?: string;
  status?: ConversationStatus;
  id?: StringFilter;
  createdAt?: DateFilter;
  AND?: ConversationWhere | ConversationWhere[];
  OR?: ConversationWhere[];
};

type MessageWhere = {
  conversationId?: string;
  senderId?: string;
  id?: StringFilter;
  createdAt?: DateFilter;
  AND?: MessageWhere | MessageWhere[];
  OR?: MessageWhere[];
};

function matchesConversation(
  row: ConversationRecord,
  where?: ConversationWhere,
): boolean {
  if (!where) {
    return true;
  }
  if (where.AND) {
    const clauses = Array.isArray(where.AND) ? where.AND : [where.AND];
    if (!clauses.every((clause) => matchesConversation(row, clause))) {
      return false;
    }
  }
  if (where.OR && !where.OR.some((clause) => matchesConversation(row, clause))) {
    return false;
  }
  if (where.customerId && row.customerId !== where.customerId) {
    return false;
  }
  if (where.status && row.status !== where.status) {
    return false;
  }
  if (where.id !== undefined && !matchesString(row.id, where.id)) {
    return false;
  }
  if (where.createdAt !== undefined && !matchesDate(row.createdAt, where.createdAt)) {
    return false;
  }
  return true;
}

function matchesMessage(row: MessageRecord, where?: MessageWhere): boolean {
  if (!where) {
    return true;
  }
  if (where.AND) {
    const clauses = Array.isArray(where.AND) ? where.AND : [where.AND];
    if (!clauses.every((clause) => matchesMessage(row, clause))) {
      return false;
    }
  }
  if (where.OR && !where.OR.some((clause) => matchesMessage(row, clause))) {
    return false;
  }
  if (where.conversationId && row.conversationId !== where.conversationId) {
    return false;
  }
  if (where.senderId && row.senderId !== where.senderId) {
    return false;
  }
  if (where.id !== undefined && !matchesString(row.id, where.id)) {
    return false;
  }
  if (where.createdAt !== undefined && !matchesDate(row.createdAt, where.createdAt)) {
    return false;
  }
  return true;
}

function matchesString(value: string, filter: StringFilter): boolean {
  if (typeof filter === 'string') {
    return value === filter;
  }
  if (filter.lt !== undefined && !(value < filter.lt)) {
    return false;
  }
  if (filter.gt !== undefined && !(value > filter.gt)) {
    return false;
  }
  if (filter.lte !== undefined && !(value <= filter.lte)) {
    return false;
  }
  if (filter.gte !== undefined && !(value >= filter.gte)) {
    return false;
  }
  return true;
}

function matchesDate(value: Date, filter: DateFilter): boolean {
  if (filter instanceof Date) {
    return value.getTime() === filter.getTime();
  }
  const time = value.getTime();
  if (filter.lt !== undefined && !(time < filter.lt.getTime())) {
    return false;
  }
  if (filter.gt !== undefined && !(time > filter.gt.getTime())) {
    return false;
  }
  if (filter.lte !== undefined && !(time <= filter.lte.getTime())) {
    return false;
  }
  if (filter.gte !== undefined && !(time >= filter.gte.getTime())) {
    return false;
  }
  return true;
}

function sortConversations(
  rows: ConversationRecord[],
  orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>,
): ConversationRecord[] {
  const createdAtDir = orderBy?.[0]?.createdAt ?? 'desc';
  const idDir = orderBy?.[1]?.id ?? createdAtDir;
  return [...rows].sort((left, right) => {
    const created = left.createdAt.getTime() - right.createdAt.getTime();
    if (created !== 0) {
      return createdAtDir === 'asc' ? created : -created;
    }
    const idCompare = left.id.localeCompare(right.id);
    return idDir === 'asc' ? idCompare : -idCompare;
  });
}

function sortMessages(
  rows: MessageRecord[],
  direction: 'asc' | 'desc',
): MessageRecord[] {
  return [...rows].sort((left, right) => {
    const created = left.createdAt.getTime() - right.createdAt.getTime();
    return direction === 'asc' ? created : -created;
  });
}

function sortMessagesBy(
  rows: MessageRecord[],
  orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>,
): MessageRecord[] {
  const createdAtDir = orderBy?.[0]?.createdAt ?? 'asc';
  const idDir = orderBy?.[1]?.id ?? createdAtDir;
  return [...rows].sort((left, right) => {
    const created = left.createdAt.getTime() - right.createdAt.getTime();
    if (created !== 0) {
      return createdAtDir === 'asc' ? created : -created;
    }
    const idCompare = left.id.localeCompare(right.id);
    return idDir === 'asc' ? idCompare : -idCompare;
  });
}

function sortByCreatedAt<T extends { createdAt: Date; id: string }>(
  rows: T[],
  direction: 'asc' | 'desc',
): T[] {
  return [...rows].sort((left, right) => {
    const created = left.createdAt.getTime() - right.createdAt.getTime();
    if (created !== 0) {
      return direction === 'asc' ? created : -created;
    }
    return direction === 'asc'
      ? left.id.localeCompare(right.id)
      : right.id.localeCompare(left.id);
  });
}

function applyCursor<T extends { id: string }>(
  rows: T[],
  cursorId: string | undefined,
  skip: number | undefined,
): T[] {
  if (!cursorId) {
    return rows;
  }
  const index = rows.findIndex((row) => row.id === cursorId);
  if (index === -1) {
    throw notFoundError('Cursor');
  }
  return rows.slice(index + (skip ?? 0));
}

function matchesReplyExample(
  row: ReplyExampleRecord,
  where?: {
    category?: ReplyExampleRecord['category'];
    outcome?: ReplyExampleRecord['outcome'] | { in?: ReplyExampleRecord['outcome'][] };
    active?: boolean;
    sentReply?: { not?: null };
    AND?: Array<Record<string, unknown>>;
    OR?: Array<{
      createdAt?: Date | { lt?: Date };
      id?: string | { lt?: string };
    }>;
  },
): boolean {
  if (!where) {
    return true;
  }
  if (where.AND && !where.AND.every((clause) => matchesReplyExample(row, clause as typeof where))) {
    return false;
  }
  if (where.OR) {
    const matched = where.OR.some((clause) => {
      if (clause.createdAt instanceof Date && clause.id && typeof clause.id === 'object') {
        return (
          row.createdAt.getTime() === clause.createdAt.getTime() &&
          typeof clause.id.lt === 'string' &&
          row.id < clause.id.lt
        );
      }
      if (
        clause.createdAt &&
        typeof clause.createdAt === 'object' &&
        !(clause.createdAt instanceof Date) &&
        clause.createdAt.lt
      ) {
        return row.createdAt < clause.createdAt.lt;
      }
      return false;
    });
    if (!matched) {
      return false;
    }
  }
  if (where.category && row.category !== where.category) {
    return false;
  }
  if (typeof where.outcome === 'string' && row.outcome !== where.outcome) {
    return false;
  }
  if (
    where.outcome &&
    typeof where.outcome === 'object' &&
    where.outcome.in &&
    !where.outcome.in.includes(row.outcome)
  ) {
    return false;
  }
  if (where.sentReply?.not === null && row.sentReply === null) {
    return false;
  }
  if (where.active !== undefined && row.active !== where.active) {
    return false;
  }
  return true;
}

function uniqueError(target: string): UniqueConstraintError {
  const error = new Error(
    `Unique constraint failed on ${target}`,
  ) as UniqueConstraintError;
  error.code = 'P2002';
  return error;
}

function notFoundError(target: string): NotFoundError {
  const error = new Error(`${target} not found`) as NotFoundError;
  error.code = 'P2025';
  return error;
}
