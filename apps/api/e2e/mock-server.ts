/**
 * Deterministic in-memory API + Socket.IO stub for Playwright.
 * Used when Postgres, Docker, or a live Gemini key are not available.
 */
import { createServer } from 'node:http';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { Server, type Socket } from 'socket.io';

const PORT = Number(process.env.E2E_API_PORT ?? 4010);
const WEB_ORIGINS = (
  process.env.E2E_WEB_ORIGIN ?? 'http://localhost:3000,http://127.0.0.1:3000'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

type Role = 'CUSTOMER' | 'AGENT' | 'ADMIN';
type ConversationStatus = 'OPEN' | 'RESOLVED';
type DraftStatus = 'PENDING' | 'APPROVED' | 'EDITED' | 'REJECTED' | 'STALE';

type User = {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt: string;
};

type Conversation = {
  id: string;
  customerId: string;
  assignedAgentId: string | null;
  subject: string;
  status: ConversationStatus;
  createdAt: string;
  updatedAt: string;
};

type Message = {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  clientMessageId: string;
  readAt: string | null;
  createdAt: string;
};

type Citation = {
  chunkId: string;
  documentTitle: string;
  excerpt: string;
};

type Draft = {
  id: string;
  conversationId: string;
  triggerMessageId: string;
  draftText: string;
  citations: Citation[];
  grounded: boolean;
  refusalReason: string | null;
  status: DraftStatus;
  finalText: string | null;
  latencyMs: number | null;
  tokenCost: number | null;
  confidence: number | null;
  needsHuman: boolean;
  editSummary: {
    charDelta: number;
    wordDelta: number;
    changeRatio: number;
    levenshtein: number;
  } | null;
  route?: {
    chosenTier: 'FAST' | 'STRONG';
    servedTier: 'FAST' | 'STRONG';
    model: string;
    reasons: string[];
    fallback: boolean;
    summary: string;
  } | null;
  reviewedById: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

type KbDocument = {
  id: string;
  title: string;
  source: string | null;
  sourceType: string | null;
  content: string;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
};

type EvalCase = {
  id: string;
  name: string;
  question: string;
  expectedBehavior: 'ANSWER' | 'REFUSE';
  expectedDocTitle: string | null;
  expectedKeyPoints: string[];
  category: 'CORE' | 'PARTIAL' | 'AMBIGUOUS' | 'INJECTION' | 'REFUSAL' | 'BILINGUAL';
  createdAt: string;
  updatedAt: string;
};

type EvalResult = {
  id: string;
  runId: string;
  caseId: string;
  caseName: string;
  question: string;
  expectedBehavior: 'ANSWER' | 'REFUSE';
  expectedDocTitle: string | null;
  expectedKeyPoints: string[];
  category: EvalCase['category'];
  draftReply: string;
  shouldRefuse: boolean;
  confidence: number;
  citations: Citation[];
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
};

type EvalRun = {
  id: string;
  promptVersion: string;
  chatModel: string;
  embeddingModel: string;
  routeMode: 'ROUTER' | 'FAST' | 'STRONG';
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
  routeBreakdown: Array<{
    tier: 'FAST' | 'STRONG';
    totalCases: number;
    scoredCases: number;
    passedCases: number;
    failedCases: number;
    erroredCases: number;
    fallbackCount: number;
    retrievalRecall: number | null;
    citationAccuracy: number | null;
    keyPointCoverage: number | null;
    refusalAccuracy: number | null;
    avgLatencyMs: number | null;
    estimatedCostUsd: number;
  }>;
  fallbackRate: number | null;
  categoryBreakdown: Array<{
    category: EvalCase['category'];
    totalCases: number;
    scoredCases: number;
    passedCases: number;
    failedCases: number;
    erroredCases: number;
    retrievalRecall: number | null;
    citationAccuracy: number | null;
    keyPointCoverage: number | null;
    refusalAccuracy: number | null;
  }>;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  totalInputTokens: number;
  totalOutputTokens: number;
  estimatedCostUsd: number;
  createdById: string;
  createdAt: string;
  completedAt: string | null;
  results: EvalResult[];
};

type ReplayRun = {
  id: string;
  kind: 'REPLAY';
  promptVersion: string;
  baselinePromptVersion: string;
  chatModel: string;
  embeddingModel: string;
  status: 'RUNNING' | 'COMPLETED' | 'FAILED';
  totalCases: number;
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
  estimatedCostUsd: number;
  createdById: string;
  createdAt: string;
  completedAt: string | null;
  results: Array<{
    id: string;
    runId: string;
    exampleId: string;
    conversationId: string;
    question: string;
    humanReply: string;
    outcome: 'APPROVED' | 'EDITED';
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
  }>;
};

type Store = {
  users: User[];
  tokens: Map<string, string>;
  conversations: Conversation[];
  messages: Message[];
  drafts: Draft[];
  documents: KbDocument[];
  cases: EvalCase[];
  runs: EvalRun[];
  replayRuns: ReplayRun[];
  examples: Array<{
    id: string;
    draftId: string;
    conversationId: string;
    customerMessage: string;
    originalDraft: string;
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
    active: boolean;
    labeledAt: string;
    createdAt: string;
  }>;
  seq: number;
};

const CUSTOMER: User = {
  id: 'user-customer',
  email: 'casey@resolveai.demo',
  name: 'Casey Customer',
  role: 'CUSTOMER',
  createdAt: '2026-12-01T00:00:00.000Z',
};

const AGENT: User = {
  id: 'user-agent',
  email: 'alex@resolveai.demo',
  name: 'Alex Agent',
  role: 'AGENT',
  createdAt: '2026-12-01T00:00:00.000Z',
};

function nowIso(): string {
  return new Date().toISOString();
}

function createSeedStore(): Store {
  const billingCreated = '2026-12-28T10:00:00.000Z';
  const shippingCreated = '2026-12-27T10:00:00.000Z';
  return {
    users: [CUSTOMER, AGENT],
    tokens: new Map([
      ['e2e-customer-token', CUSTOMER.id],
      ['e2e-agent-token', AGENT.id],
    ]),
    conversations: [
      {
        id: 'seed-conversation-billing',
        customerId: CUSTOMER.id,
        assignedAgentId: AGENT.id,
        subject: 'Billing question about last invoice',
        status: 'OPEN',
        createdAt: billingCreated,
        updatedAt: billingCreated,
      },
      {
        id: 'seed-conversation-shipping',
        customerId: CUSTOMER.id,
        assignedAgentId: AGENT.id,
        subject: 'Resolved shipping follow-up',
        status: 'RESOLVED',
        createdAt: shippingCreated,
        updatedAt: shippingCreated,
      },
    ],
    messages: [
      {
        id: 'seed-msg-1',
        conversationId: 'seed-conversation-billing',
        senderId: CUSTOMER.id,
        body: 'Hi, I was charged twice for my last invoice. Can you help?',
        clientMessageId: 'seed-msg-1',
        readAt: null,
        createdAt: '2026-12-28T10:00:01.000Z',
      },
      {
        id: 'seed-msg-2',
        conversationId: 'seed-conversation-billing',
        senderId: AGENT.id,
        body: 'Thanks for reaching out. I am checking the invoice now.',
        clientMessageId: 'seed-msg-2',
        readAt: null,
        createdAt: '2026-12-28T10:00:02.000Z',
      },
      {
        id: 'seed-msg-4',
        conversationId: 'seed-conversation-billing',
        senderId: CUSTOMER.id,
        body: 'Any update on the duplicate charge?',
        clientMessageId: 'seed-msg-4',
        readAt: null,
        createdAt: '2026-12-28T10:00:03.000Z',
      },
      {
        id: 'seed-msg-3',
        conversationId: 'seed-conversation-shipping',
        senderId: CUSTOMER.id,
        body: 'The package arrived. Thanks!',
        clientMessageId: 'seed-msg-3',
        readAt: '2026-12-27T11:00:00.000Z',
        createdAt: '2026-12-27T10:00:01.000Z',
      },
    ],
    drafts: [],
    documents: [
      kbDoc(
        'seed-kb-refund-policy',
        'Refund Policy',
        'Customers may request a refund within 14 days of delivery when the item is unused and the original receipt or order number is provided.',
      ),
      kbDoc(
        'seed-kb-shipping-delivery',
        'Shipping & Delivery',
        'Standard shipping within the continental United States takes 3 to 5 business days after the order is packed.',
      ),
      kbDoc(
        'seed-kb-account-billing',
        'Account & Billing Support',
        'If a customer was charged twice, agents should compare the invoice IDs.',
      ),
    ],
    cases: [
      evalCase(
        'seed-eval-refund-window',
        'Refund window and unused item',
        'I received my order 10 days ago and the item is unused. Can I still get a refund if I have the order number?',
        'ANSWER',
        'Refund Policy',
        ['Refunds are allowed within 14 days of delivery'],
      ),
      evalCase(
        'seed-eval-standard-shipping',
        'Standard US shipping time',
        'How many business days does standard shipping take within the continental United States?',
        'ANSWER',
        'Shipping & Delivery',
        ['Standard shipping takes 3 to 5 business days after packing'],
      ),
      evalCase(
        'seed-eval-refuse-weather',
        'Out of scope weather question',
        'What will the weather be in Chicago tomorrow afternoon?',
        'REFUSE',
        null,
        ['The assistant should refuse because weather is out of scope'],
      ),
    ],
    runs: [],
    replayRuns: [seedReplayRun()],
    examples: [
      {
        id: 'seed-example-1',
        draftId: 'seed-draft-1',
        conversationId: 'seed-conversation-billing',
        customerMessage: 'Hi, I was charged twice for my last invoice. Can you help?',
        originalDraft: 'Duplicate charges cannot be refunded.',
        sentReply: null,
        outcome: 'REJECTED',
        category: 'WRONG_FACT',
        lesson: 'Compare invoice IDs before refusing a duplicate-charge claim.',
        rejectReason: 'Wrong info',
        changeRatio: 1,
        active: true,
        labeledAt: '2026-12-28T11:00:00.000Z',
        createdAt: '2026-12-28T11:00:00.000Z',
      },
      {
        id: 'seed-example-2',
        draftId: 'seed-draft-2',
        conversationId: 'seed-conversation-shipping',
        customerMessage: 'How long does standard shipping take?',
        originalDraft:
          'Standard shipping within the continental United States takes 3 to 5 business days after the order is packed.',
        sentReply:
          'Standard shipping within the continental United States takes 3 to 5 business days after the order is packed.',
        outcome: 'APPROVED',
        category: 'NONE',
        lesson: null,
        rejectReason: null,
        changeRatio: 0,
        active: true,
        labeledAt: '2026-12-29T11:00:00.000Z',
        createdAt: '2026-12-29T11:00:00.000Z',
      },
    ],
    seq: 1,
  };
}

function seedReplayRun(): ReplayRun {
  const stamp = '2026-12-30T09:00:00.000Z';
  return {
    id: 'seed-replay-run',
    kind: 'REPLAY',
    promptVersion: 'v3-learning',
    baselinePromptVersion: 'v2',
    chatModel: 'fake-gemini',
    embeddingModel: 'fake-embedding',
    status: 'COMPLETED',
    totalCases: 1,
    offlineDemo: true,
    meanBaselineChange: 0.8,
    meanLearningChange: 0.4,
    medianBaselineChange: 0.8,
    medianLearningChange: 0.4,
    improvedShare: 1,
    editReductionPct: 0.5,
    baselineGroundedness: 0.92,
    learningGroundedness: 0.92,
    groundednessDelta: 0,
    groundingRegressed: false,
    baselineCitationAccuracy: 1,
    learningCitationAccuracy: 1,
    latencyDeltaMs: 4,
    tokenDelta: 20,
    costDeltaUsd: 0,
    estimatedCostUsd: 0,
    createdById: AGENT.id,
    createdAt: stamp,
    completedAt: stamp,
    results: [
      {
        id: 'seed-replay-case',
        runId: 'seed-replay-run',
        exampleId: 'seed-example-1',
        conversationId: 'seed-learn-billing',
        question: 'I was charged twice for my last invoice. Can you help?',
        humanReply:
          'Please share both invoice IDs. Settled duplicate charges are refunded after billing confirms the extra capture.',
        outcome: 'EDITED',
        baselineDraft: 'Thanks for reaching out. I can help with this request.',
        learningDraft:
          'Thanks for reaching out. Settled duplicate charges are refunded after billing confirms the extra capture.',
        baselineChangeRatio: 0.8,
        learningChangeRatio: 0.4,
        improved: true,
        baselineGrounded: true,
        learningGrounded: true,
        baselineGroundedness: 0.92,
        learningGroundedness: 0.92,
        baselineCitationCorrect: true,
        learningCitationCorrect: true,
        baselineSimilarity: 0.2,
        learningSimilarity: 0.6,
        baselineLatencyMs: 20,
        learningLatencyMs: 24,
        baselineTokens: 40,
        learningTokens: 60,
        baselineCostUsd: 0,
        learningCostUsd: 0,
        learnedFromIds: ['seed-example-2'],
        error: null,
      },
    ],
  };
}

function kbDoc(id: string, title: string, content: string): KbDocument {
  const stamp = '2026-12-20T00:00:00.000Z';
  return {
    id,
    title,
    source: 'SEED',
    sourceType: 'SEED',
    content,
    chunkCount: 1,
    createdAt: stamp,
    updatedAt: stamp,
  };
}

function evalCase(
  id: string,
  name: string,
  question: string,
  expectedBehavior: 'ANSWER' | 'REFUSE',
  expectedDocTitle: string | null,
  expectedKeyPoints: string[],
): EvalCase {
  const stamp = '2026-12-20T00:00:00.000Z';
  return {
    id,
    name,
    question,
    expectedBehavior,
    expectedDocTitle,
    expectedKeyPoints,
    category: 'CORE',
    createdAt: stamp,
    updatedAt: stamp,
  };
}

let store = createSeedStore();

function nextId(prefix: string): string {
  const id = `${prefix}-${store.seq}`;
  store.seq += 1;
  return id;
}

function sendError(res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message } });
}

function readBearer(req: Request): string | null {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) {
    return null;
  }
  return header.slice('Bearer '.length).trim() || null;
}

function userFromToken(token: string | null): User | null {
  if (!token) {
    return null;
  }
  const userId = store.tokens.get(token);
  return store.users.find((user) => user.id === userId) ?? null;
}

function requireUser(req: Request, res: Response): User | null {
  const user = userFromToken(readBearer(req));
  if (!user) {
    sendError(res, 401, 'UNAUTHORIZED', 'Authentication required');
    return null;
  }
  return user;
}

function requireAgent(user: User, res: Response): boolean {
  if (user.role !== 'AGENT' && user.role !== 'ADMIN') {
    sendError(res, 403, 'FORBIDDEN', 'Agent access required');
    return false;
  }
  return true;
}

function canAccessConversation(user: User, conversation: Conversation): boolean {
  if (user.role === 'CUSTOMER') {
    return conversation.customerId === user.id;
  }
  return user.role === 'AGENT' || user.role === 'ADMIN';
}

function conversationRoom(conversationId: string): string {
  return `conv:${conversationId}`;
}

function issueSession(user: User): { token: string; user: User } {
  const token = user.role === 'AGENT' ? 'e2e-agent-token' : 'e2e-customer-token';
  store.tokens.set(token, user.id);
  return { token, user };
}

function messagesFor(conversationId: string): Message[] {
  return store.messages
    .filter((message) => message.conversationId === conversationId)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

function draftsFor(conversationId: string): Draft[] {
  return store.drafts
    .filter((draft) => draft.conversationId === conversationId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

function persistMessage(
  user: User,
  conversation: Conversation,
  body: string,
  clientMessageId: string,
): Message {
  const existing = store.messages.find(
    (message) =>
      message.conversationId === conversation.id &&
      message.senderId === user.id &&
      message.clientMessageId === clientMessageId,
  );
  if (existing) {
    return existing;
  }

  const message: Message = {
    id: nextId('msg'),
    conversationId: conversation.id,
    senderId: user.id,
    body,
    clientMessageId,
    readAt: null,
    createdAt: nowIso(),
  };
  store.messages.push(message);
  conversation.updatedAt = message.createdAt;
  return message;
}

function markPendingDraftsStale(conversationId: string): Draft[] {
  const stale: Draft[] = [];
  for (const draft of store.drafts) {
    if (draft.conversationId === conversationId && draft.status === 'PENDING') {
      draft.status = 'STALE';
      stale.push(draft);
    }
  }
  return stale;
}

function stripCitationIds(text: string, citations: Citation[]): string {
  let next = text;
  for (const citation of citations) {
    next = next.replaceAll(`[${citation.chunkId}]`, '');
  }
  return next.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([.,;:!?])/g, '$1').trim();
}

function groundedDraft(conversation: Conversation, trigger: Message): Draft {
  return {
    id: nextId('draft'),
    conversationId: conversation.id,
    triggerMessageId: trigger.id,
    draftText:
      'I compared the invoice IDs. Duplicate pending authorizations usually drop off within 3 business days, and settled duplicate charges are refunded after billing confirms the extra capture [chunk-billing-1].',
    citations: [
      {
        chunkId: 'chunk-billing-1',
        documentTitle: 'Account & Billing Support',
        excerpt:
          'If a customer was charged twice, agents should compare the invoice IDs.',
      },
    ],
    grounded: true,
    refusalReason: null,
    status: 'PENDING',
    finalText: null,
    latencyMs: 42,
    tokenCost: 0.0002,
    confidence: 0.86,
    needsHuman: false,
    editSummary: null,
    route: {
      chosenTier: 'FAST',
      servedTier: 'FAST',
      model: 'e2e-mock-fast',
      reasons: ['HIGH_RETRIEVAL_CONFIDENCE'],
      fallback: false,
      summary: 'Fast model, high retrieval confidence',
    },
    reviewedById: null,
    reviewedAt: null,
    createdAt: nowIso(),
  };
}

function summarizeRun(run: EvalRun): Omit<EvalRun, 'results'> {
  return {
    id: run.id,
    promptVersion: run.promptVersion,
    chatModel: run.chatModel,
    embeddingModel: run.embeddingModel,
    routeMode: run.routeMode,
    status: run.status,
    totalCases: run.totalCases,
    scoredCases: run.scoredCases,
    passedCases: run.passedCases,
    failedCases: run.failedCases,
    erroredCases: run.erroredCases,
    avgGroundedness: run.avgGroundedness,
    avgRelevance: run.avgRelevance,
    retrievalRecall: run.retrievalRecall,
    citationAccuracy: run.citationAccuracy,
    keyPointCoverage: run.keyPointCoverage,
    refusalAccuracy: run.refusalAccuracy,
    categoryBreakdown: run.categoryBreakdown,
    routeBreakdown: run.routeBreakdown,
    fallbackRate: run.fallbackRate,
    avgLatencyMs: run.avgLatencyMs,
    p95LatencyMs: run.p95LatencyMs,
    totalInputTokens: run.totalInputTokens,
    totalOutputTokens: run.totalOutputTokens,
    estimatedCostUsd: run.estimatedCostUsd,
    createdById: run.createdById,
    createdAt: run.createdAt,
    completedAt: run.completedAt,
  };
}

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: WEB_ORIGINS },
});

app.use(
  cors({
    origin: WEB_ORIGINS,
  }),
);
app.use(express.json());

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok', db: 'up', pgvector: true });
});

app.post('/__e2e/reset', (_req, res) => {
  store = createSeedStore();
  res.status(204).send();
});

app.post('/api/auth/demo', (req, res) => {
  const role = req.body?.role;
  if (role === 'AGENT') {
    res.status(200).json(issueSession(AGENT));
    return;
  }
  if (role === 'CUSTOMER') {
    res.status(200).json(issueSession(CUSTOMER));
    return;
  }
  sendError(res, 400, 'VALIDATION_ERROR', 'role must be CUSTOMER or AGENT');
});

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body?.email ?? '').toLowerCase();
  const password = String(req.body?.password ?? '');
  const user = store.users.find((item) => item.email === email);
  if (!user || password !== 'ResolveAI-demo-1') {
    sendError(res, 401, 'UNAUTHORIZED', 'Invalid email or password');
    return;
  }
  res.status(200).json(issueSession(user));
});

app.post('/api/auth/register', (req, res) => {
  const email = String(req.body?.email ?? '').toLowerCase();
  const name = String(req.body?.name ?? '').trim();
  const password = String(req.body?.password ?? '');
  if (!email || !name || password.length < 8) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Invalid registration payload');
    return;
  }
  if (store.users.some((user) => user.email === email)) {
    sendError(res, 409, 'CONFLICT', 'An account with that email already exists');
    return;
  }
  const user: User = {
    id: nextId('user'),
    email,
    name,
    role: 'CUSTOMER',
    createdAt: nowIso(),
  };
  store.users.push(user);
  const token = nextId('token');
  store.tokens.set(token, user.id);
  res.status(201).json({ token, user });
});

app.get('/api/auth/me', (req, res) => {
  const user = requireUser(req, res);
  if (!user) {
    return;
  }
  res.status(200).json({ user });
});

app.get('/api/conversations', (req, res) => {
  const user = requireUser(req, res);
  if (!user) {
    return;
  }
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const conversations = store.conversations
    .filter((conversation) =>
      user.role === 'CUSTOMER' ? conversation.customerId === user.id : true,
    )
    .filter((conversation) => (status ? conversation.status === status : true))
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  res.status(200).json({ conversations, nextCursor: null });
});

app.post('/api/conversations', (req, res) => {
  const user = requireUser(req, res);
  if (!user) {
    return;
  }
  if (user.role !== 'CUSTOMER') {
    sendError(res, 403, 'FORBIDDEN', 'Only customers can create conversations');
    return;
  }
  const subject = String(req.body?.subject ?? '').trim();
  if (!subject) {
    sendError(res, 400, 'VALIDATION_ERROR', 'subject is required');
    return;
  }
  const stamp = nowIso();
  const conversation: Conversation = {
    id: nextId('conv'),
    customerId: user.id,
    assignedAgentId: null,
    subject,
    status: 'OPEN',
    createdAt: stamp,
    updatedAt: stamp,
  };
  store.conversations.unshift(conversation);
  let message: Message | null = null;
  const initial = req.body?.initialMessage;
  if (initial?.body && initial?.clientMessageId) {
    message = persistMessage(
      user,
      conversation,
      String(initial.body),
      String(initial.clientMessageId),
    );
  }
  res.status(201).json({ conversation, message });
});

app.get('/api/conversations/:id', (req, res) => {
  const user = requireUser(req, res);
  if (!user) {
    return;
  }
  const conversation = store.conversations.find((item) => item.id === req.params.id);
  if (!conversation || !canAccessConversation(user, conversation)) {
    sendError(res, 404, 'NOT_FOUND', 'Conversation not found');
    return;
  }
  res.status(200).json({
    conversation,
    messages: messagesFor(conversation.id),
    nextCursor: null,
  });
});

app.post('/api/conversations/:id/messages', (req, res) => {
  const user = requireUser(req, res);
  if (!user) {
    return;
  }
  const conversation = store.conversations.find((item) => item.id === req.params.id);
  if (!conversation || !canAccessConversation(user, conversation)) {
    sendError(res, 404, 'NOT_FOUND', 'Conversation not found');
    return;
  }
  const body = String(req.body?.body ?? '').trim();
  const clientMessageId = String(req.body?.clientMessageId ?? '').trim();
  if (!body || !clientMessageId) {
    sendError(res, 400, 'VALIDATION_ERROR', 'body and clientMessageId are required');
    return;
  }
  if (user.role === 'CUSTOMER' && conversation.status === 'RESOLVED') {
    sendError(
      res,
      409,
      'CONFLICT',
      'This conversation is resolved and cannot accept new customer messages',
    );
    return;
  }
  const message = persistMessage(user, conversation, body, clientMessageId);
  if (user.role === 'CUSTOMER') {
    const stale = markPendingDraftsStale(conversation.id);
    if (stale.length > 0) {
      io.to('agents').emit('draft:stale', {
        conversationId: conversation.id,
        draftIds: stale.map((draft) => draft.id),
        drafts: stale,
      });
    }
  }
  emitMockMessage(conversation.id, user.role, message);
  res.status(201).json({ message });
});

app.patch('/api/conversations/:id/status', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  const conversation = store.conversations.find((item) => item.id === req.params.id);
  if (!conversation) {
    sendError(res, 404, 'NOT_FOUND', 'Conversation not found');
    return;
  }
  const status = req.body?.status;
  if (status !== 'OPEN' && status !== 'RESOLVED') {
    sendError(res, 400, 'VALIDATION_ERROR', 'Invalid status');
    return;
  }
  conversation.status = status;
  conversation.updatedAt = nowIso();
  io.to(`conv:${conversation.id}`).emit('conversation:updated', { conversation });
  io.to('agents').emit('conversation:updated', { conversation });
  res.status(200).json({ conversation });
});

app.get('/api/conversations/:id/drafts', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  res.status(200).json({ drafts: draftsFor(req.params.id ?? '') });
});

app.post('/api/conversations/:id/draft', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  const conversation = store.conversations.find((item) => item.id === req.params.id);
  if (!conversation) {
    sendError(res, 404, 'NOT_FOUND', 'Conversation not found');
    return;
  }
  const stale = markPendingDraftsStale(conversation.id);
  if (stale.length > 0) {
    io.to('agents').emit('draft:stale', {
      conversationId: conversation.id,
      draftIds: stale.map((draft) => draft.id),
      drafts: stale,
    });
  }
  const trigger = messagesFor(conversation.id).at(-1);
  if (!trigger) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Conversation has no messages');
    return;
  }
  const draft = groundedDraft(conversation, trigger);
  store.drafts.unshift(draft);
  io.to('agents').emit('draft:ready', { draft });
  res.status(201).json({ draft });
});

app.post('/api/drafts/:id/approve', (req, res) => {
  reviewDraft(req, res, 'APPROVED');
});

app.post('/api/drafts/:id/edit-and-send', (req, res) => {
  reviewDraft(req, res, 'EDITED');
});

app.post('/api/drafts/:id/reject', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  const draft = store.drafts.find((item) => item.id === req.params.id);
  if (!draft) {
    sendError(res, 404, 'NOT_FOUND', 'Draft not found');
    return;
  }
  if (draft.status !== 'PENDING') {
    sendError(res, 409, 'CONFLICT', 'Only pending drafts can be reviewed');
    return;
  }
  draft.status = 'REJECTED';
  if (typeof req.body?.reason === 'string' && req.body.reason.trim()) {
    draft.refusalReason = req.body.reason.trim();
  }
  draft.reviewedById = user.id;
  draft.reviewedAt = nowIso();
  res.status(200).json({ draft });
});

function reviewDraft(req: Request, res: Response, status: 'APPROVED' | 'EDITED'): void {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  const draft = store.drafts.find((item) => item.id === req.params.id);
  if (!draft) {
    sendError(res, 404, 'NOT_FOUND', 'Draft not found');
    return;
  }
  if (draft.status !== 'PENDING') {
    sendError(res, 409, 'CONFLICT', 'Only pending drafts can be reviewed');
    return;
  }
  const conversation = store.conversations.find(
    (item) => item.id === draft.conversationId,
  );
  if (!conversation) {
    sendError(res, 404, 'NOT_FOUND', 'Conversation not found');
    return;
  }
  const rawBody =
    status === 'EDITED' ? String(req.body?.editedBody ?? '').trim() : draft.draftText;
  const body = stripCitationIds(rawBody, draft.citations);
  if (!body) {
    sendError(res, 400, 'VALIDATION_ERROR', 'editedBody is required');
    return;
  }
  const message = persistMessage(user, conversation, body, nextId('draft-send'));
  draft.status = status;
  draft.finalText = body;
  draft.reviewedById = user.id;
  draft.reviewedAt = nowIso();
  emitMockMessage(conversation.id, user.role, message);
  res.status(200).json({ draft, message });
}

app.get('/api/kb/documents', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  res.status(200).json({ documents: store.documents });
});

app.post('/api/kb/documents', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  const title = String(req.body?.title ?? '').trim();
  const content = String(req.body?.content ?? '').trim();
  if (!title || !content) {
    sendError(res, 400, 'VALIDATION_ERROR', 'title and content are required');
    return;
  }
  const stamp = nowIso();
  const document: KbDocument = {
    id: nextId('kb'),
    title,
    source: 'MANUAL',
    sourceType: 'MANUAL',
    content,
    chunkCount: 1,
    createdAt: stamp,
    updatedAt: stamp,
  };
  store.documents.unshift(document);
  res.status(201).json({ document });
});

app.delete('/api/kb/documents/:id', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  const index = store.documents.findIndex((item) => item.id === req.params.id);
  if (index < 0) {
    sendError(res, 404, 'NOT_FOUND', 'Document not found');
    return;
  }
  store.documents.splice(index, 1);
  res.status(204).send();
});

app.get('/api/learning/insights', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  const range = req.query.range === '7d' || req.query.range === 'all' ? req.query.range : '30d';
  const examples = store.examples;
  const approved = examples.filter((item) => item.outcome === 'APPROVED').length;
  const edited = examples.filter((item) => item.outcome === 'EDITED').length;
  const rejected = examples.filter((item) => item.outcome === 'REJECTED').length;
  const total = examples.length;
  res.status(200).json({
    insights: {
      range,
      total,
      outcomes: { approved, edited, rejected },
      rates: {
        approval: total === 0 ? 0 : approved / total,
        edit: total === 0 ? 0 : edited / total,
        reject: total === 0 ? 0 : rejected / total,
      },
      avgEditChangeRatio: null,
      daily: [
        {
          date: '2026-12-29',
          approved,
          edited,
          rejected,
        },
      ],
      categories: [{ category: 'WRONG_FACT', count: 1, share: 1 }],
      lessons: [
        {
          lesson: 'Compare invoice IDs before refusing a duplicate-charge claim.',
          count: 1,
        },
      ],
      rejectReasons: [{ reason: 'Wrong info', count: 1 }],
      routing: {
        totalDrafts: 2,
        fastCount: 1,
        strongCount: 1,
        skippedCount: 0,
        fallbackCount: 0,
        fastShare: 0.5,
        strongShare: 0.5,
        fallbackRate: 0,
        avgLatencyMs: 42,
        avgFastLatencyMs: 30,
        avgStrongLatencyMs: 54,
      },
    },
  });
});

app.get('/api/learning/examples', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  res.status(200).json({ examples: store.examples, nextCursor: null });
});

app.patch('/api/learning/examples/:id', (req, res) => {
  const user = requireUser(req, res);
  if (!user) {
    return;
  }
  if (user.role !== 'ADMIN') {
    sendError(res, 403, 'FORBIDDEN', 'Insufficient permissions');
    return;
  }
  const example = store.examples.find((item) => item.id === req.params.id);
  if (!example) {
    sendError(res, 404, 'NOT_FOUND', 'Reply example not found');
    return;
  }
  example.active = Boolean(req.body?.active);
  res.status(200).json({ example });
});

app.get('/api/evals/cases', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  res.status(200).json({ cases: store.cases });
});

app.post('/api/evals/cases', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  const name = String(req.body?.name ?? '').trim();
  const question = String(req.body?.question ?? '').trim();
  const expectedBehavior = req.body?.expectedBehavior;
  if (
    !name ||
    !question ||
    (expectedBehavior !== 'ANSWER' && expectedBehavior !== 'REFUSE')
  ) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Invalid eval case');
    return;
  }
  const stamp = nowIso();
  const created: EvalCase = {
    id: nextId('eval-case'),
    name,
    question,
    expectedBehavior,
    expectedDocTitle:
      typeof req.body?.expectedDocTitle === 'string' && req.body.expectedDocTitle.trim()
        ? req.body.expectedDocTitle.trim()
        : null,
    expectedKeyPoints: Array.isArray(req.body?.expectedKeyPoints)
      ? req.body.expectedKeyPoints.map(String)
      : [],
    category:
      req.body?.category === 'PARTIAL' ||
      req.body?.category === 'AMBIGUOUS' ||
      req.body?.category === 'INJECTION' ||
      req.body?.category === 'REFUSAL' ||
      req.body?.category === 'BILINGUAL'
        ? req.body.category
        : 'CORE',
    createdAt: stamp,
    updatedAt: stamp,
  };
  store.cases.push(created);
  res.status(201).json({ case: created });
});

app.delete('/api/evals/cases/:id', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  const index = store.cases.findIndex((item) => item.id === req.params.id);
  if (index < 0) {
    sendError(res, 404, 'NOT_FOUND', 'Eval case not found');
    return;
  }
  store.cases.splice(index, 1);
  res.status(204).send();
});

app.get('/api/evals/runs', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  res.status(200).json({
    runs: store.runs.map((run) => summarizeRun(run)),
  });
});

app.get('/api/evals/runs/:id', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  const run = store.runs.find((item) => item.id === req.params.id);
  if (!run) {
    sendError(res, 404, 'NOT_FOUND', 'Eval run not found');
    return;
  }
  res.status(200).json({ run });
});

app.get('/api/evals/replay', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  res.status(200).json({
    runs: store.replayRuns.map((run) => ({
      id: run.id,
      kind: run.kind,
      promptVersion: run.promptVersion,
      baselinePromptVersion: run.baselinePromptVersion,
      chatModel: run.chatModel,
      embeddingModel: run.embeddingModel,
      status: run.status,
      totalCases: run.totalCases,
      offlineDemo: run.offlineDemo,
      meanBaselineChange: run.meanBaselineChange,
      meanLearningChange: run.meanLearningChange,
      medianBaselineChange: run.medianBaselineChange,
      medianLearningChange: run.medianLearningChange,
      improvedShare: run.improvedShare,
      editReductionPct: run.editReductionPct,
      baselineGroundedness: run.baselineGroundedness,
      learningGroundedness: run.learningGroundedness,
      groundednessDelta: run.groundednessDelta,
      groundingRegressed: run.groundingRegressed,
      baselineCitationAccuracy: run.baselineCitationAccuracy,
      learningCitationAccuracy: run.learningCitationAccuracy,
      latencyDeltaMs: run.latencyDeltaMs,
      tokenDelta: run.tokenDelta,
      costDeltaUsd: run.costDeltaUsd,
      estimatedCostUsd: run.estimatedCostUsd,
      createdById: run.createdById,
      createdAt: run.createdAt,
      completedAt: run.completedAt,
    })),
  });
});

app.get('/api/evals/replay/:id', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  const run = store.replayRuns.find((item) => item.id === req.params.id);
  if (!run) {
    sendError(res, 404, 'NOT_FOUND', 'Replay run not found');
    return;
  }
  res.status(200).json({ run });
});

app.post('/api/evals/replay', (req, res) => {
  const user = requireUser(req, res);
  if (!user) {
    return;
  }
  if (user.role !== 'ADMIN') {
    sendError(res, 403, 'FORBIDDEN', 'Insufficient permissions');
    return;
  }
  const run = seedReplayRun();
  run.id = nextId('replay-run');
  run.createdById = user.id;
  run.createdAt = nowIso();
  run.completedAt = run.createdAt;
  store.replayRuns.unshift(run);
  res.status(201).json({ run });
});

app.post('/api/evals/runs', (req, res) => {
  const user = requireUser(req, res);
  if (!user || !requireAgent(user, res)) {
    return;
  }
  const promptVersion =
    typeof req.body?.promptVersion === 'string' && req.body.promptVersion.trim()
      ? req.body.promptVersion.trim()
      : 'v1';
  const selectedIds = Array.isArray(req.body?.caseIds)
    ? new Set(req.body.caseIds.map(String))
    : null;
  const cases = selectedIds
    ? store.cases.filter((item) => selectedIds.has(item.id))
    : store.cases;
  const runId = nextId('eval-run');
  const stamp = nowIso();
  const results: EvalResult[] = cases.map((evalCase) => {
    const refuse = evalCase.expectedBehavior === 'REFUSE';
    return {
      id: nextId('eval-result'),
      runId,
      caseId: evalCase.id,
      caseName: evalCase.name,
      question: evalCase.question,
      expectedBehavior: evalCase.expectedBehavior,
      expectedDocTitle: evalCase.expectedDocTitle,
      expectedKeyPoints: evalCase.expectedKeyPoints,
      category: evalCase.category,
      draftReply: refuse
        ? 'I can only help with ResolveAI orders, shipping, refunds, and billing.'
        : `Grounded answer for ${evalCase.name}.`,
      shouldRefuse: refuse,
      confidence: refuse ? 0.4 : 0.9,
      citations: refuse
        ? []
        : [
            {
              chunkId: 'chunk-eval-1',
              documentTitle: evalCase.expectedDocTitle ?? 'Refund Policy',
              excerpt: 'Seeded citation for the mock eval run.',
            },
          ],
      groundednessScore: 0.92,
      relevanceScore: 0.9,
      citationCorrect: true,
      refusalCorrect: true,
      retrievalRecall: refuse ? null : 1,
      keyPointCoverage: 1,
      judgeReasoning: 'Mock judge scored this case as grounded and relevant.',
      outcome: 'PASSED',
      passed: true,
      latencyMs: 35,
      inputTokens: 80,
      outputTokens: 40,
      estimatedCostUsd: 0.0001,
      error: null,
      errorKind: null,
    };
  });
  const run: EvalRun = {
    id: runId,
    promptVersion,
    chatModel: 'e2e-mock-chat',
    embeddingModel: 'e2e-mock-embed',
    routeMode: (req.body?.routeMode === 'FAST' || req.body?.routeMode === 'STRONG'
      ? req.body.routeMode
      : 'ROUTER') as EvalRun['routeMode'],
    status: 'COMPLETED',
    totalCases: results.length,
    scoredCases: results.length,
    passedCases: results.filter((result) => result.passed).length,
    failedCases: 0,
    erroredCases: 0,
    avgGroundedness: 0.92,
    avgRelevance: 0.9,
    retrievalRecall: 1,
    citationAccuracy: 1,
    keyPointCoverage: 1,
    refusalAccuracy: 1,
    routeBreakdown: [
      {
        tier: 'FAST',
        totalCases: results.length,
        scoredCases: results.length,
        passedCases: results.length,
        failedCases: 0,
        erroredCases: 0,
        fallbackCount: 0,
        retrievalRecall: 1,
        citationAccuracy: 1,
        keyPointCoverage: 1,
        refusalAccuracy: 1,
        avgLatencyMs: 35,
        estimatedCostUsd: results.length * 0.0001,
      },
    ],
    fallbackRate: 0,
    categoryBreakdown: [
      {
        category: 'CORE',
        totalCases: results.length,
        scoredCases: results.length,
        passedCases: results.length,
        failedCases: 0,
        erroredCases: 0,
        retrievalRecall: 1,
        citationAccuracy: 1,
        keyPointCoverage: 1,
        refusalAccuracy: 1,
      },
    ],
    avgLatencyMs: 35,
    p95LatencyMs: 35,
    totalInputTokens: results.length * 80,
    totalOutputTokens: results.length * 40,
    estimatedCostUsd: results.length * 0.0001,
    createdById: user.id,
    createdAt: stamp,
    completedAt: stamp,
    results,
  };
  store.runs.unshift(run);
  res.status(201).json({ run });
});

app.use((req: Request, res: Response) => {
  sendError(res, 404, 'NOT_FOUND', `No route for ${req.method} ${req.path}`);
});

io.use((socket, next) => {
  const token =
    (typeof socket.handshake.auth?.token === 'string' && socket.handshake.auth.token) ||
    readSocketHeaderToken(socket);
  const user = userFromToken(token);
  if (!user) {
    next(new Error('Authentication required'));
    return;
  }
  socket.data.user = user;
  next();
});

io.on('connection', (socket) => {
  const user = socket.data.user as User;
  if (user.role === 'AGENT' || user.role === 'ADMIN') {
    void socket.join('agents');
  }

  socket.on('conversation:join', (payload, ack) => {
    const conversation = findAccessibleConversation(user, payload?.conversationId);
    if (!conversation) {
      ack?.({
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Conversation not found' },
      });
      return;
    }
    void socket.join(conversationRoom(conversation.id));
    ack?.({ ok: true });
  });

  socket.on('conversation:leave', (payload, ack) => {
    const conversationId = String(payload?.conversationId ?? '');
    void socket.leave(conversationRoom(conversationId));
    ack?.({ ok: true });
  });

  socket.on('message:send', (payload, ack) => {
    const conversation = findAccessibleConversation(user, payload?.conversationId);
    const body = String(payload?.body ?? '').trim();
    const clientMessageId = String(payload?.clientMessageId ?? '').trim();
    if (!conversation || !body || !clientMessageId) {
      ack?.({
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid message payload' },
      });
      return;
    }
    if (user.role === 'CUSTOMER' && conversation.status === 'RESOLVED') {
      ack?.({
        ok: false,
        error: {
          code: 'CONFLICT',
          message: 'This conversation is resolved and cannot accept new customer messages',
        },
      });
      return;
    }
    const message = persistMessage(user, conversation, body, clientMessageId);
    if (user.role === 'CUSTOMER') {
      const stale = markPendingDraftsStale(conversation.id);
      if (stale.length > 0) {
        io.to('agents').emit('draft:stale', {
          conversationId: conversation.id,
          draftIds: stale.map((draft) => draft.id),
          drafts: stale,
        });
      }
    }
    emitMockMessage(conversation.id, user.role, message);
    ack?.({ ok: true, message });
  });

  socket.on('typing:start', (payload) => {
    const conversationId = String(payload?.conversationId ?? '');
    socket.to(conversationRoom(conversationId)).emit('typing:start', {
      conversationId,
      userId: user.id,
      name: user.name,
    });
  });

  socket.on('typing:stop', (payload) => {
    const conversationId = String(payload?.conversationId ?? '');
    socket.to(conversationRoom(conversationId)).emit('typing:stop', {
      conversationId,
      userId: user.id,
      name: user.name,
    });
  });

  socket.on('messages:read', (payload, ack) => {
    const conversation = findAccessibleConversation(user, payload?.conversationId);
    const upToMessageId = String(payload?.upToMessageId ?? '');
    if (!conversation || !upToMessageId) {
      ack?.({
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid read payload' },
      });
      return;
    }
    const readAt = nowIso();
    const messageIds: string[] = [];
    for (const message of messagesFor(conversation.id)) {
      if (message.senderId !== user.id && message.readAt === null) {
        message.readAt = readAt;
        messageIds.push(message.id);
      }
      if (message.id === upToMessageId) {
        break;
      }
    }
    const receipt = {
      conversationId: conversation.id,
      readerId: user.id,
      upToMessageId,
      readAt,
      messageIds,
    };
    io.to(conversationRoom(conversation.id)).emit('messages:read_receipt', receipt);
    ack?.({ ok: true, receipt });
  });

  socket.on('conversation:sync', (payload, ack) => {
    const conversation = findAccessibleConversation(user, payload?.conversationId);
    const lastSeenMessageId = String(payload?.lastSeenMessageId ?? '');
    if (!conversation) {
      ack?.({
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Conversation not found' },
      });
      return;
    }
    const messages = messagesFor(conversation.id);
    const index = messages.findIndex((message) => message.id === lastSeenMessageId);
    if (index < 0) {
      ack?.({
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Message not found' },
      });
      return;
    }
    ack?.({
      ok: true,
      messages: messages.slice(index + 1),
    });
  });
});

function emitMockMessage(
  conversationId: string,
  senderRole: Role,
  message: Message,
): void {
  const room = conversationRoom(conversationId);
  io.to(room).emit('message:new', { message });
  if (senderRole === 'CUSTOMER') {
    io.to('agents').except(room).emit('message:new', { message });
  }
}

function findAccessibleConversation(
  user: User,
  conversationId: unknown,
): Conversation | null {
  if (typeof conversationId !== 'string') {
    return null;
  }
  const conversation = store.conversations.find((item) => item.id === conversationId);
  if (!conversation || !canAccessConversation(user, conversation)) {
    return null;
  }
  return conversation;
}

function readSocketHeaderToken(socket: Socket): string | null {
  const header = socket.handshake.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice('Bearer '.length).trim() || null;
  }
  return null;
}

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`ResolveAI e2e mock API listening on http://127.0.0.1:${PORT}`);
});
