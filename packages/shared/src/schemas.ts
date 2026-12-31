import { z } from 'zod';

const NUL_BYTE = '\u0000';
const MAX_PASSWORD_BYTES = 72;

function utf8ByteLength(value: string): number {
  const Encoder = (
    globalThis as typeof globalThis & {
      TextEncoder: new () => { encode(input: string): { length: number } };
    }
  ).TextEncoder;
  return new Encoder().encode(value).length;
}

function hasNoNulBytes(value: string): boolean {
  return !value.includes(NUL_BYTE);
}

function userFacingString() {
  return z.string().refine(hasNoNulBytes, {
    message: 'Must not contain null bytes',
  });
}

function passwordString(minLength: number) {
  return userFacingString()
    .min(minLength)
    .refine((value) => utf8ByteLength(value) <= MAX_PASSWORD_BYTES, {
      message: `Password must be at most ${MAX_PASSWORD_BYTES} UTF-8 bytes`,
    });
}

/** Health payload returned by GET /health. */
export const HealthOkResponseSchema = z.object({
  status: z.literal('ok'),
  db: z.literal('up'),
  pgvector: z.boolean(),
});

export const HealthErrorResponseSchema = z.object({
  status: z.literal('error'),
  db: z.literal('down'),
  pgvector: z.literal(false),
});

export const HealthResponseSchema = z.union([
  HealthOkResponseSchema,
  HealthErrorResponseSchema,
]);

export type HealthOkResponse = z.infer<typeof HealthOkResponseSchema>;
export type HealthErrorResponse = z.infer<typeof HealthErrorResponseSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const UserRoleSchema = z.enum(['CUSTOMER', 'AGENT', 'ADMIN']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const PublicUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string(),
  role: UserRoleSchema,
  createdAt: z.string(),
});
export type PublicUser = z.infer<typeof PublicUserSchema>;

export const RegisterRequestSchema = z.object({
  email: userFacingString().email(),
  password: passwordString(8),
  name: userFacingString().trim().min(1).max(100),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: userFacingString().email(),
  password: passwordString(1),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const DemoLoginRequestSchema = z.object({
  role: z.enum(['CUSTOMER', 'AGENT']),
});
export type DemoLoginRequest = z.infer<typeof DemoLoginRequestSchema>;

export const AuthResponseSchema = z.object({
  token: z.string(),
  user: PublicUserSchema,
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

export const MeResponseSchema = z.object({
  user: PublicUserSchema,
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const PaginationQuerySchema = z.object({
  cursor: userFacingString().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

export const PaginationMetaSchema = z.object({
  nextCursor: z.string().nullable(),
});
export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

export const ConversationStatusSchema = z.enum(['OPEN', 'RESOLVED']);
export type ConversationStatus = z.infer<typeof ConversationStatusSchema>;

export const ConversationSchema = z.object({
  id: z.string(),
  customerId: z.string(),
  assignedAgentId: z.string().nullable(),
  subject: z.string(),
  status: ConversationStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Conversation = z.infer<typeof ConversationSchema>;

export const MessageSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  senderId: z.string(),
  body: z.string(),
  clientMessageId: z.string(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
});
export type Message = z.infer<typeof MessageSchema>;

export const CreateMessageRequestSchema = z.object({
  body: userFacingString().trim().min(1).max(10_000),
  clientMessageId: userFacingString().trim().min(1).max(100),
});
export type CreateMessageRequest = z.infer<typeof CreateMessageRequestSchema>;

export const CreateConversationRequestSchema = z.object({
  subject: userFacingString().trim().min(1).max(200),
  initialMessage: CreateMessageRequestSchema.optional(),
});
export type CreateConversationRequest = z.infer<typeof CreateConversationRequestSchema>;

export const ListConversationsQuerySchema = PaginationQuerySchema.extend({
  status: ConversationStatusSchema.optional(),
});
export type ListConversationsQuery = z.infer<typeof ListConversationsQuerySchema>;

export const ConversationListResponseSchema = z.object({
  conversations: z.array(ConversationSchema),
  nextCursor: z.string().nullable(),
});
export type ConversationListResponse = z.infer<typeof ConversationListResponseSchema>;

export const ConversationDetailQuerySchema = PaginationQuerySchema.extend({
  after: userFacingString().trim().min(1).optional(),
});
export type ConversationDetailQuery = z.infer<typeof ConversationDetailQuerySchema>;

export const ConversationDetailResponseSchema = z.object({
  conversation: ConversationSchema,
  messages: z.array(MessageSchema),
  nextCursor: z.string().nullable(),
});
export type ConversationDetailResponse = z.infer<
  typeof ConversationDetailResponseSchema
>;

export const CreateConversationResponseSchema = z.object({
  conversation: ConversationSchema,
  message: MessageSchema.nullable(),
});
export type CreateConversationResponse = z.infer<
  typeof CreateConversationResponseSchema
>;

export const CreateMessageResponseSchema = z.object({
  message: MessageSchema,
});
export type CreateMessageResponse = z.infer<typeof CreateMessageResponseSchema>;

export const UpdateConversationStatusRequestSchema = z.object({
  status: ConversationStatusSchema,
});
export type UpdateConversationStatusRequest = z.infer<
  typeof UpdateConversationStatusRequestSchema
>;

export const UpdateConversationStatusResponseSchema = z.object({
  conversation: ConversationSchema,
});
export type UpdateConversationStatusResponse = z.infer<
  typeof UpdateConversationStatusResponseSchema
>;

export const AiDraftStatusSchema = z.enum([
  'PENDING',
  'APPROVED',
  'EDITED',
  'REJECTED',
  'STALE',
]);
export type AiDraftStatus = z.infer<typeof AiDraftStatusSchema>;

export const DraftCitationSchema = z.object({
  chunkId: userFacingString().trim().min(1),
  documentTitle: userFacingString().trim().min(1),
  excerpt: userFacingString().trim().min(1),
});
export type DraftCitation = z.infer<typeof DraftCitationSchema>;

export const GeminiDraftOutputSchema = z.object({
  draftReply: userFacingString().trim().min(1).max(10_000),
  citations: z.array(DraftCitationSchema),
  confidence: z.number().min(0).max(1),
  needsHuman: z.boolean(),
  refusalReason: userFacingString().trim().min(1).max(1_000).nullable().optional(),
});
export type GeminiDraftOutput = z.infer<typeof GeminiDraftOutputSchema>;

export const EditSummarySchema = z.object({
  charDelta: z.number().int(),
  wordDelta: z.number().int(),
  changeRatio: z.number().min(0).max(1),
  levenshtein: z.number().int().min(0),
});
export type EditSummary = z.infer<typeof EditSummarySchema>;

export const LearnedFromExampleSchema = z.object({
  id: z.string(),
  questionSnippet: z.string(),
  outcome: z.enum(['APPROVED', 'EDITED']),
});
export type LearnedFromExample = z.infer<typeof LearnedFromExampleSchema>;

export const ModelTierSchema = z.enum(['FAST', 'STRONG']);
export type ModelTier = z.infer<typeof ModelTierSchema>;

export const RouteModeSchema = z.enum(['ROUTER', 'FAST', 'STRONG']);
export type RouteMode = z.infer<typeof RouteModeSchema>;

export const RouteReasonSchema = z.enum([
  'HIGH_RETRIEVAL_CONFIDENCE',
  'LOW_RETRIEVAL_CONFIDENCE',
  'THIN_RETRIEVAL',
  'LOW_SIMILARITY_MARGIN',
  'LONG_THREAD',
  'AMBIGUOUS_QUESTION',
  'CONFLICTING_POLICY',
  'SUSPICIOUS_INSTRUCTION',
  'FORCED_TIER',
]);
export type RouteReason = z.infer<typeof RouteReasonSchema>;

export const DraftRouteSchema = z.object({
  chosenTier: ModelTierSchema,
  servedTier: ModelTierSchema,
  model: z.string(),
  reasons: z.array(RouteReasonSchema),
  fallback: z.boolean(),
  summary: z.string(),
});
export type DraftRoute = z.infer<typeof DraftRouteSchema>;

export const AiDraftSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  triggerMessageId: z.string(),
  draftText: z.string(),
  citations: z.array(DraftCitationSchema),
  grounded: z.boolean(),
  refusalReason: z.string().nullable(),
  status: AiDraftStatusSchema,
  finalText: z.string().nullable(),
  latencyMs: z.number().int().nullable(),
  tokenCost: z.number().nullable(),
  confidence: z.number().nullable(),
  needsHuman: z.boolean(),
  editSummary: EditSummarySchema.nullable(),
  learnedFrom: z.array(LearnedFromExampleSchema).optional(),
  route: DraftRouteSchema.nullable().optional(),
  reviewedById: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type AiDraft = z.infer<typeof AiDraftSchema>;

export const KbSourceTypeSchema = z.enum(['MANUAL', 'UPLOAD', 'SEED', 'URL']);
export type KbSourceType = z.infer<typeof KbSourceTypeSchema>;

export const CreateKbDocumentRequestSchema = z.object({
  title: userFacingString().trim().min(1).max(200),
  content: userFacingString().trim().min(1).max(100_000),
  sourceType: KbSourceTypeSchema.optional(),
  source: userFacingString().trim().min(1).max(200).optional(),
});
export type CreateKbDocumentRequest = z.infer<typeof CreateKbDocumentRequestSchema>;

export const KbDocumentSchema = z.object({
  id: z.string(),
  title: z.string(),
  source: z.string().nullable(),
  sourceType: z.string().nullable(),
  content: z.string(),
  chunkCount: z.number().int().min(0),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type KbDocument = z.infer<typeof KbDocumentSchema>;

export const CreateKbDocumentResponseSchema = z.object({
  document: KbDocumentSchema,
});
export type CreateKbDocumentResponse = z.infer<typeof CreateKbDocumentResponseSchema>;

export const KbDocumentListResponseSchema = z.object({
  documents: z.array(KbDocumentSchema),
});
export type KbDocumentListResponse = z.infer<typeof KbDocumentListResponseSchema>;

export const GenerateDraftResponseSchema = z.object({
  draft: AiDraftSchema,
});
export type GenerateDraftResponse = z.infer<typeof GenerateDraftResponseSchema>;

export const DraftListResponseSchema = z.object({
  drafts: z.array(AiDraftSchema),
});
export type DraftListResponse = z.infer<typeof DraftListResponseSchema>;

export const ApproveDraftRequestSchema = z.object({}).strict();
export type ApproveDraftRequest = z.infer<typeof ApproveDraftRequestSchema>;

export const EditAndSendDraftRequestSchema = z.object({
  editedBody: userFacingString().trim().min(1).max(10_000),
});
export type EditAndSendDraftRequest = z.infer<typeof EditAndSendDraftRequestSchema>;

export const RejectReasonPresetSchema = z.enum([
  'Wrong info',
  'Wrong tone',
  'Missing info',
  'Too long',
  'Policy issue',
  'Other',
]);
export type RejectReasonPreset = z.infer<typeof RejectReasonPresetSchema>;

export const RejectDraftRequestSchema = z.object({
  reason: userFacingString().trim().min(1).max(500).optional(),
});
export type RejectDraftRequest = z.infer<typeof RejectDraftRequestSchema>;

export const ApproveDraftResponseSchema = z.object({
  draft: AiDraftSchema,
  message: MessageSchema,
});
export type ApproveDraftResponse = z.infer<typeof ApproveDraftResponseSchema>;

export const EditAndSendDraftResponseSchema = ApproveDraftResponseSchema;
export type EditAndSendDraftResponse = ApproveDraftResponse;

export const RejectDraftResponseSchema = z.object({
  draft: AiDraftSchema,
});
export type RejectDraftResponse = z.infer<typeof RejectDraftResponseSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const EvalExpectedBehaviorSchema = z.enum(['ANSWER', 'REFUSE']);
export type EvalExpectedBehavior = z.infer<typeof EvalExpectedBehaviorSchema>;

export const EvalCaseCategorySchema = z.enum([
  'CORE',
  'PARTIAL',
  'AMBIGUOUS',
  'INJECTION',
  'REFUSAL',
  'BILINGUAL',
]);
export type EvalCaseCategory = z.infer<typeof EvalCaseCategorySchema>;

export const EvalCaseOutcomeSchema = z.enum(['PASSED', 'FAILED', 'ERRORED']);
export type EvalCaseOutcome = z.infer<typeof EvalCaseOutcomeSchema>;

export const EvalErrorKindSchema = z.enum([
  'RATE_LIMIT',
  'TIMEOUT',
  'PROVIDER',
  'INFRA',
]);
export type EvalErrorKind = z.infer<typeof EvalErrorKindSchema>;

export const EvalRunStatusSchema = z.enum(['RUNNING', 'COMPLETED', 'FAILED']);
export type EvalRunStatus = z.infer<typeof EvalRunStatusSchema>;

export const EvalRunKindSchema = z.enum(['GOLDEN', 'REPLAY']);
export type EvalRunKind = z.infer<typeof EvalRunKindSchema>;

export const EvalCategoryMetricsSchema = z.object({
  category: EvalCaseCategorySchema,
  totalCases: z.number().int(),
  scoredCases: z.number().int(),
  passedCases: z.number().int(),
  failedCases: z.number().int(),
  erroredCases: z.number().int(),
  retrievalRecall: z.number().nullable(),
  citationAccuracy: z.number().nullable(),
  keyPointCoverage: z.number().nullable(),
  refusalAccuracy: z.number().nullable(),
});
export type EvalCategoryMetrics = z.infer<typeof EvalCategoryMetricsSchema>;

export const EvalCaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  question: z.string(),
  expectedBehavior: EvalExpectedBehaviorSchema,
  expectedDocTitle: z.string().nullable(),
  expectedKeyPoints: z.array(z.string()),
  category: EvalCaseCategorySchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type EvalCase = z.infer<typeof EvalCaseSchema>;

export const CreateEvalCaseRequestSchema = z.object({
  name: userFacingString().trim().min(1).max(200),
  question: userFacingString().trim().min(1).max(4_000),
  expectedBehavior: EvalExpectedBehaviorSchema,
  expectedDocTitle: userFacingString().trim().min(1).max(200).nullable().optional(),
  expectedKeyPoints: z
    .array(userFacingString().trim().min(1).max(300))
    .max(20)
    .default([]),
  category: EvalCaseCategorySchema.optional(),
});
export type CreateEvalCaseRequest = z.infer<typeof CreateEvalCaseRequestSchema>;

export const EvalCaseListResponseSchema = z.object({
  cases: z.array(EvalCaseSchema),
});
export type EvalCaseListResponse = z.infer<typeof EvalCaseListResponseSchema>;

export const CreateEvalCaseResponseSchema = z.object({
  case: EvalCaseSchema,
});
export type CreateEvalCaseResponse = z.infer<typeof CreateEvalCaseResponseSchema>;

export const EvalCaseResultSchema = z.object({
  id: z.string(),
  runId: z.string(),
  caseId: z.string(),
  caseName: z.string(),
  question: z.string(),
  expectedBehavior: EvalExpectedBehaviorSchema,
  expectedDocTitle: z.string().nullable(),
  expectedKeyPoints: z.array(z.string()),
  category: EvalCaseCategorySchema,
  draftReply: z.string(),
  shouldRefuse: z.boolean(),
  confidence: z.number(),
  citations: z.array(DraftCitationSchema),
  groundednessScore: z.number().nullable(),
  relevanceScore: z.number().nullable(),
  citationCorrect: z.boolean(),
  refusalCorrect: z.boolean(),
  retrievalRecall: z.number().nullable(),
  keyPointCoverage: z.number().nullable(),
  judgeReasoning: z.string().nullable(),
  outcome: EvalCaseOutcomeSchema,
  passed: z.boolean(),
  latencyMs: z.number().int(),
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  estimatedCostUsd: z.number(),
  error: z.string().nullable(),
  errorKind: EvalErrorKindSchema.nullable(),
  routeTier: ModelTierSchema.nullable().optional(),
  routeModel: z.string().nullable().optional(),
  routeFallback: z.boolean().optional(),
  routeReasons: z.array(RouteReasonSchema).optional(),
});
export type EvalCaseResult = z.infer<typeof EvalCaseResultSchema>;

export const EvalRouteMetricsSchema = z.object({
  tier: ModelTierSchema,
  totalCases: z.number().int(),
  scoredCases: z.number().int(),
  passedCases: z.number().int(),
  failedCases: z.number().int(),
  erroredCases: z.number().int(),
  fallbackCount: z.number().int(),
  retrievalRecall: z.number().nullable(),
  citationAccuracy: z.number().nullable(),
  keyPointCoverage: z.number().nullable(),
  refusalAccuracy: z.number().nullable(),
  avgLatencyMs: z.number().nullable(),
  estimatedCostUsd: z.number(),
});
export type EvalRouteMetrics = z.infer<typeof EvalRouteMetricsSchema>;

export const EvalRunSummarySchema = z.object({
  id: z.string(),
  promptVersion: z.string(),
  chatModel: z.string(),
  embeddingModel: z.string(),
  routeMode: RouteModeSchema.default('ROUTER'),
  status: EvalRunStatusSchema,
  totalCases: z.number().int(),
  scoredCases: z.number().int(),
  passedCases: z.number().int(),
  failedCases: z.number().int(),
  erroredCases: z.number().int(),
  avgGroundedness: z.number().nullable(),
  avgRelevance: z.number().nullable(),
  retrievalRecall: z.number().nullable(),
  citationAccuracy: z.number().nullable(),
  keyPointCoverage: z.number().nullable(),
  refusalAccuracy: z.number().nullable(),
  categoryBreakdown: z.array(EvalCategoryMetricsSchema),
  routeBreakdown: z.array(EvalRouteMetricsSchema).default([]),
  fallbackRate: z.number().nullable().default(null),
  avgLatencyMs: z.number().nullable(),
  p95LatencyMs: z.number().nullable(),
  totalInputTokens: z.number().int(),
  totalOutputTokens: z.number().int(),
  estimatedCostUsd: z.number(),
  createdById: z.string(),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
});
export type EvalRunSummary = z.infer<typeof EvalRunSummarySchema>;

export const EvalRunDetailSchema = EvalRunSummarySchema.extend({
  results: z.array(EvalCaseResultSchema),
});
export type EvalRunDetail = z.infer<typeof EvalRunDetailSchema>;

export const EvalRunListResponseSchema = z.object({
  runs: z.array(EvalRunSummarySchema),
});
export type EvalRunListResponse = z.infer<typeof EvalRunListResponseSchema>;

export const EvalRunDetailResponseSchema = z.object({
  run: EvalRunDetailSchema,
});
export type EvalRunDetailResponse = z.infer<typeof EvalRunDetailResponseSchema>;

export const CreateEvalRunRequestSchema = z
  .object({
    promptVersion: userFacingString().trim().min(1).max(80).optional(),
    caseIds: z.array(userFacingString().trim().min(1)).max(100).optional(),
    routeMode: RouteModeSchema.optional(),
  })
  .strict();
export type CreateEvalRunRequest = z.infer<typeof CreateEvalRunRequestSchema>;

export const CreateEvalRunResponseSchema = EvalRunDetailResponseSchema;
export type CreateEvalRunResponse = EvalRunDetailResponse;

export const REPLAY_CASE_CAP = 20;
export const REPLAY_BASELINE_PROMPT_VERSION = 'v2';
export const REPLAY_LEARNING_PROMPT_VERSION = 'v3-learning';
export const GROUNDING_REGRESSION_MARGIN = 0.05;

export const ReplayCaseResultSchema = z.object({
  id: z.string(),
  runId: z.string(),
  exampleId: z.string(),
  conversationId: z.string(),
  question: z.string(),
  humanReply: z.string(),
  outcome: z.enum(['APPROVED', 'EDITED']),
  baselineDraft: z.string(),
  learningDraft: z.string(),
  baselineChangeRatio: z.number(),
  learningChangeRatio: z.number(),
  improved: z.boolean(),
  baselineGrounded: z.boolean(),
  learningGrounded: z.boolean(),
  baselineGroundedness: z.number().nullable(),
  learningGroundedness: z.number().nullable(),
  baselineCitationCorrect: z.boolean(),
  learningCitationCorrect: z.boolean(),
  baselineSimilarity: z.number().nullable(),
  learningSimilarity: z.number().nullable(),
  baselineLatencyMs: z.number().int(),
  learningLatencyMs: z.number().int(),
  baselineTokens: z.number().int(),
  learningTokens: z.number().int(),
  baselineCostUsd: z.number(),
  learningCostUsd: z.number(),
  learnedFromIds: z.array(z.string()),
  error: z.string().nullable(),
});
export type ReplayCaseResult = z.infer<typeof ReplayCaseResultSchema>;

export const ReplayRunSummarySchema = z.object({
  id: z.string(),
  kind: z.literal('REPLAY'),
  promptVersion: z.string(),
  baselinePromptVersion: z.string(),
  chatModel: z.string(),
  embeddingModel: z.string(),
  status: EvalRunStatusSchema,
  totalCases: z.number().int(),
  offlineDemo: z.boolean(),
  meanBaselineChange: z.number().nullable(),
  meanLearningChange: z.number().nullable(),
  medianBaselineChange: z.number().nullable(),
  medianLearningChange: z.number().nullable(),
  improvedShare: z.number().nullable(),
  editReductionPct: z.number().nullable(),
  baselineGroundedness: z.number().nullable(),
  learningGroundedness: z.number().nullable(),
  groundednessDelta: z.number().nullable(),
  groundingRegressed: z.boolean().nullable(),
  baselineCitationAccuracy: z.number().nullable(),
  learningCitationAccuracy: z.number().nullable(),
  latencyDeltaMs: z.number().nullable(),
  tokenDelta: z.number().int().nullable(),
  costDeltaUsd: z.number().nullable(),
  estimatedCostUsd: z.number(),
  createdById: z.string(),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
});
export type ReplayRunSummary = z.infer<typeof ReplayRunSummarySchema>;

export const ReplayRunDetailSchema = ReplayRunSummarySchema.extend({
  results: z.array(ReplayCaseResultSchema),
});
export type ReplayRunDetail = z.infer<typeof ReplayRunDetailSchema>;

export const ReplayRunListResponseSchema = z.object({
  runs: z.array(ReplayRunSummarySchema),
});
export type ReplayRunListResponse = z.infer<typeof ReplayRunListResponseSchema>;

export const ReplayRunDetailResponseSchema = z.object({
  run: ReplayRunDetailSchema,
});
export type ReplayRunDetailResponse = z.infer<typeof ReplayRunDetailResponseSchema>;

export const CreateReplayRunRequestSchema = z
  .object({
    limit: z.number().int().min(1).max(REPLAY_CASE_CAP).optional(),
  })
  .strict();
export type CreateReplayRunRequest = z.infer<typeof CreateReplayRunRequestSchema>;

export const CreateReplayRunResponseSchema = ReplayRunDetailResponseSchema;
export type CreateReplayRunResponse = ReplayRunDetailResponse;

export const ReplaySimilarityJudgeOutputSchema = z.object({
  similarityScore: z.number().min(0).max(1),
  judgeReasoning: userFacingString().trim().min(1).max(2_000),
});
export type ReplaySimilarityJudgeOutput = z.infer<
  typeof ReplaySimilarityJudgeOutputSchema
>;

export const EvalJudgeOutputSchema = z.object({
  groundednessScore: z.number().min(0).max(1),
  relevanceScore: z.number().min(0).max(1),
  judgeReasoning: userFacingString().trim().min(1).max(2_000),
});
export type EvalJudgeOutput = z.infer<typeof EvalJudgeOutputSchema>;

export const ReplyExampleOutcomeSchema = z.enum(['APPROVED', 'EDITED', 'REJECTED']);
export type ReplyExampleOutcome = z.infer<typeof ReplyExampleOutcomeSchema>;

export const ReplyExampleCategorySchema = z.enum([
  'TONE',
  'WRONG_FACT',
  'MISSING_INFO',
  'TOO_LONG',
  'POLICY',
  'FORMATTING',
  'NONE',
]);
export type ReplyExampleCategory = z.infer<typeof ReplyExampleCategorySchema>;

export const GeminiReplyLabelOutputSchema = z.object({
  category: ReplyExampleCategorySchema,
  lesson: userFacingString().trim().min(1).max(280).nullable().optional(),
});
export type GeminiReplyLabelOutput = z.infer<typeof GeminiReplyLabelOutputSchema>;

export const ReplyExampleSchema = z.object({
  id: z.string(),
  draftId: z.string(),
  conversationId: z.string(),
  customerMessage: z.string(),
  originalDraft: z.string(),
  sentReply: z.string().nullable(),
  outcome: ReplyExampleOutcomeSchema,
  category: ReplyExampleCategorySchema,
  lesson: z.string().nullable(),
  rejectReason: z.string().nullable(),
  changeRatio: z.number().min(0).max(1),
  active: z.boolean(),
  labeledAt: z.string(),
  createdAt: z.string(),
});
export type ReplyExample = z.infer<typeof ReplyExampleSchema>;

const QueryBooleanSchema = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((value) => value === true || value === 'true');

export const ReplyExampleListQuerySchema = PaginationQuerySchema.extend({
  category: ReplyExampleCategorySchema.optional(),
  outcome: ReplyExampleOutcomeSchema.optional(),
  active: QueryBooleanSchema.optional(),
});
export type ReplyExampleListQuery = z.infer<typeof ReplyExampleListQuerySchema>;

export const ReplyExampleListResponseSchema = z.object({
  examples: z.array(ReplyExampleSchema),
  nextCursor: z.string().nullable(),
});
export type ReplyExampleListResponse = z.infer<typeof ReplyExampleListResponseSchema>;

export const UpdateReplyExampleRequestSchema = z
  .object({
    active: z.boolean(),
  })
  .strict();
export type UpdateReplyExampleRequest = z.infer<
  typeof UpdateReplyExampleRequestSchema
>;

export const UpdateReplyExampleResponseSchema = z.object({
  example: ReplyExampleSchema,
});
export type UpdateReplyExampleResponse = z.infer<
  typeof UpdateReplyExampleResponseSchema
>;

export const LearningRangeSchema = z.enum(['7d', '30d', 'all']);
export type LearningRange = z.infer<typeof LearningRangeSchema>;

export const LearningInsightsQuerySchema = z.object({
  range: LearningRangeSchema.default('30d'),
});
export type LearningInsightsQuery = z.infer<typeof LearningInsightsQuerySchema>;

export const LearningOutcomeCountsSchema = z.object({
  approved: z.number().int().min(0),
  edited: z.number().int().min(0),
  rejected: z.number().int().min(0),
});
export type LearningOutcomeCounts = z.infer<typeof LearningOutcomeCountsSchema>;

export const LearningDailyBucketSchema = LearningOutcomeCountsSchema.extend({
  date: z.string(),
});
export type LearningDailyBucket = z.infer<typeof LearningDailyBucketSchema>;

export const LearningCategoryInsightSchema = z.object({
  category: ReplyExampleCategorySchema,
  count: z.number().int().min(0),
  share: z.number().min(0).max(1),
});
export type LearningCategoryInsight = z.infer<typeof LearningCategoryInsightSchema>;

export const LearningLessonInsightSchema = z.object({
  lesson: z.string(),
  count: z.number().int().min(0),
});
export type LearningLessonInsight = z.infer<typeof LearningLessonInsightSchema>;

export const LearningRejectReasonInsightSchema = z.object({
  reason: z.string(),
  count: z.number().int().min(0),
});
export type LearningRejectReasonInsight = z.infer<
  typeof LearningRejectReasonInsightSchema
>;

export const LearningRoutingStatsSchema = z.object({
  totalDrafts: z.number().int().min(0),
  fastCount: z.number().int().min(0),
  strongCount: z.number().int().min(0),
  skippedCount: z.number().int().min(0),
  fallbackCount: z.number().int().min(0),
  fastShare: z.number().min(0).max(1),
  strongShare: z.number().min(0).max(1),
  fallbackRate: z.number().min(0).max(1),
  avgLatencyMs: z.number().nullable(),
  avgFastLatencyMs: z.number().nullable(),
  avgStrongLatencyMs: z.number().nullable(),
});
export type LearningRoutingStats = z.infer<typeof LearningRoutingStatsSchema>;

export const LearningInsightsSchema = z.object({
  range: LearningRangeSchema,
  total: z.number().int().min(0),
  outcomes: LearningOutcomeCountsSchema,
  rates: z.object({
    approval: z.number().min(0).max(1),
    edit: z.number().min(0).max(1),
    reject: z.number().min(0).max(1),
  }),
  avgEditChangeRatio: z.number().min(0).max(1).nullable(),
  daily: z.array(LearningDailyBucketSchema),
  categories: z.array(LearningCategoryInsightSchema),
  lessons: z.array(LearningLessonInsightSchema),
  rejectReasons: z.array(LearningRejectReasonInsightSchema),
  routing: LearningRoutingStatsSchema.default({
    totalDrafts: 0,
    fastCount: 0,
    strongCount: 0,
    skippedCount: 0,
    fallbackCount: 0,
    fastShare: 0,
    strongShare: 0,
    fallbackRate: 0,
    avgLatencyMs: null,
    avgFastLatencyMs: null,
    avgStrongLatencyMs: null,
  }),
});
export type LearningInsights = z.infer<typeof LearningInsightsSchema>;

export const LearningInsightsResponseSchema = z.object({
  insights: LearningInsightsSchema,
});
export type LearningInsightsResponse = z.infer<typeof LearningInsightsResponseSchema>;
