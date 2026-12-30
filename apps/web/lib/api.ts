import {
  ApproveDraftResponseSchema,
  AuthResponseSchema,
  ConversationDetailResponseSchema,
  ConversationListResponseSchema,
  CreateConversationResponseSchema,
  CreateKbDocumentResponseSchema,
  CreateMessageResponseSchema,
  DraftListResponseSchema,
  EditAndSendDraftResponseSchema,
  GenerateDraftResponseSchema,
  HealthResponseSchema,
  KbDocumentListResponseSchema,
  MeResponseSchema,
  RejectDraftResponseSchema,
  UpdateConversationStatusResponseSchema,
  CreateEvalCaseResponseSchema,
  CreateEvalRunResponseSchema,
  EvalCaseListResponseSchema,
  EvalRunDetailResponseSchema,
  EvalRunListResponseSchema,
  type ApproveDraftResponse,
  type AuthResponse,
  type ConversationDetailQuery,
  type ConversationDetailResponse,
  type ConversationListResponse,
  type ConversationStatus,
  type CreateConversationRequest,
  type CreateConversationResponse,
  type CreateKbDocumentRequest,
  type CreateKbDocumentResponse,
  type CreateMessageRequest,
  type CreateMessageResponse,
  type DraftListResponse,
  type EditAndSendDraftRequest,
  type EditAndSendDraftResponse,
  type GenerateDraftResponse,
  type HealthResponse,
  type KbDocumentListResponse,
  type ListConversationsQuery,
  type DemoLoginRequest,
  type LoginRequest,
  type MeResponse,
  type Message,
  type RegisterRequest,
  type RejectDraftRequest,
  type RejectDraftResponse,
  type UpdateConversationStatusResponse,
  type CreateEvalCaseRequest,
  type CreateEvalCaseResponse,
  type CreateEvalRunRequest,
  type CreateEvalRunResponse,
  type EvalCaseListResponse,
  type EvalRunDetailResponse,
  type EvalRunListResponse,
} from '@resolveai/shared';
import { getApiBaseUrl } from './config';
import { ApiClientError, parseApiErrorBody } from './errors';

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  token?: string | null;
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  allowStatuses?: number[];
};

const WAKE_RETRY_DELAYS_MS = [400, 800, 1600, 3200, 5000, 8000, 8000, 8000];

function delay(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isTransientWakeFailure(status: number): boolean {
  return status === 502 || status === 504;
}

async function fetchWithWakeRetry(
  url: URL,
  init: RequestInit,
): Promise<Response> {
  for (let attempt = 0; attempt <= WAKE_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      const response = await fetch(url, init);
      if (
        isTransientWakeFailure(response.status) &&
        attempt < WAKE_RETRY_DELAYS_MS.length
      ) {
        await delay(WAKE_RETRY_DELAYS_MS[attempt] ?? 8000);
        continue;
      }
      return response;
    } catch {
      if (attempt < WAKE_RETRY_DELAYS_MS.length) {
        await delay(WAKE_RETRY_DELAYS_MS[attempt] ?? 8000);
        continue;
      }
    }
  }

  throw new ApiClientError(
    0,
    'NETWORK_ERROR',
    'Could not reach the ResolveAI API. Check that the server is running.',
  );
}

async function request<T>(
  path: string,
  schema: { parse: (value: unknown) => T } | null,
  options: RequestOptions = {},
): Promise<T> {
  const url = new URL(path, `${getApiBaseUrl()}/`);
  if (options.query) {
    for (const [key, value] of Object.entries(options.query)) {
      if (value !== undefined && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const response = await fetchWithWakeRetry(url, {
    method: options.method ?? 'GET',
    headers: {
      Accept: 'application/json',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const rawText = await response.text();
  let payload: unknown = null;
  if (rawText) {
    try {
      payload = JSON.parse(rawText) as unknown;
    } catch {
      throw new ApiClientError(
        response.status,
        'INVALID_RESPONSE',
        'The API returned a response that could not be read.',
      );
    }
  }

  const allowed = options.allowStatuses ?? [];
  if (!response.ok && !allowed.includes(response.status)) {
    const parsed = parseApiErrorBody(payload);
    throw new ApiClientError(
      response.status,
      parsed?.code ?? 'REQUEST_FAILED',
      parsed?.message ?? `Request failed with status ${response.status}`,
      parsed?.details,
    );
  }

  if (!schema) {
    return payload as T;
  }

  try {
    return schema.parse(payload);
  } catch {
    throw new ApiClientError(
      response.status,
      'INVALID_RESPONSE',
      'The API returned data that did not match the expected contract.',
    );
  }
}

export const api = {
  health: {
    get(): Promise<HealthResponse> {
      return request('/health', HealthResponseSchema, { allowStatuses: [503] });
    },
  },
  auth: {
    register(input: RegisterRequest): Promise<AuthResponse> {
      return request('/api/auth/register', AuthResponseSchema, {
        method: 'POST',
        body: input,
      });
    },
    login(input: LoginRequest): Promise<AuthResponse> {
      return request('/api/auth/login', AuthResponseSchema, {
        method: 'POST',
        body: input,
      });
    },
    demoLogin(input: DemoLoginRequest): Promise<AuthResponse> {
      return request('/api/auth/demo', AuthResponseSchema, {
        method: 'POST',
        body: input,
      });
    },
    me(token: string): Promise<MeResponse> {
      return request('/api/auth/me', MeResponseSchema, { token });
    },
  },
  conversations: {
    list(
      token: string,
      query: Partial<ListConversationsQuery> = {},
    ): Promise<ConversationListResponse> {
      return request('/api/conversations', ConversationListResponseSchema, {
        token,
        query: {
          status: query.status,
          cursor: query.cursor,
          limit: query.limit,
        },
      });
    },
    create(
      token: string,
      input: CreateConversationRequest,
    ): Promise<CreateConversationResponse> {
      return request('/api/conversations', CreateConversationResponseSchema, {
        method: 'POST',
        token,
        body: input,
      });
    },
    get(
      token: string,
      conversationId: string,
      query: Partial<ConversationDetailQuery> = {},
    ): Promise<ConversationDetailResponse> {
      return request(
        `/api/conversations/${conversationId}`,
        ConversationDetailResponseSchema,
        {
          token,
          query: {
            cursor: query.cursor,
            limit: query.limit,
            after: query.after,
          },
        },
      );
    },
    async getAllMessages(
      token: string,
      conversationId: string,
    ): Promise<ConversationDetailResponse> {
      const first = await api.conversations.get(token, conversationId, {
        limit: 100,
      });
      const messages: Message[] = [...first.messages];
      let cursor = first.nextCursor;

      while (cursor) {
        const page = await api.conversations.get(token, conversationId, {
          cursor,
          limit: 100,
        });
        messages.push(...page.messages);
        cursor = page.nextCursor;
      }

      return {
        conversation: first.conversation,
        messages,
        nextCursor: null,
      };
    },
    sendMessage(
      token: string,
      conversationId: string,
      input: CreateMessageRequest,
    ): Promise<CreateMessageResponse> {
      return request(
        `/api/conversations/${conversationId}/messages`,
        CreateMessageResponseSchema,
        {
          method: 'POST',
          token,
          body: input,
        },
      );
    },
    updateStatus(
      token: string,
      conversationId: string,
      status: ConversationStatus,
    ): Promise<UpdateConversationStatusResponse> {
      return request(
        `/api/conversations/${conversationId}/status`,
        UpdateConversationStatusResponseSchema,
        {
          method: 'PATCH',
          token,
          body: { status },
        },
      );
    },
  },
  kb: {
    list(token: string): Promise<KbDocumentListResponse> {
      return request('/api/kb/documents', KbDocumentListResponseSchema, { token });
    },
    create(
      token: string,
      input: CreateKbDocumentRequest,
    ): Promise<CreateKbDocumentResponse> {
      return request('/api/kb/documents', CreateKbDocumentResponseSchema, {
        method: 'POST',
        token,
        body: input,
      });
    },
    delete(token: string, documentId: string): Promise<void> {
      return request(`/api/kb/documents/${documentId}`, null, {
        method: 'DELETE',
        token,
      });
    },
  },
  drafts: {
    generate(token: string, conversationId: string): Promise<GenerateDraftResponse> {
      return request(
        `/api/conversations/${conversationId}/draft`,
        GenerateDraftResponseSchema,
        {
          method: 'POST',
          token,
          body: {},
        },
      );
    },
    list(token: string, conversationId: string): Promise<DraftListResponse> {
      return request(
        `/api/conversations/${conversationId}/drafts`,
        DraftListResponseSchema,
        { token },
      );
    },
    approve(token: string, draftId: string): Promise<ApproveDraftResponse> {
      return request(`/api/drafts/${draftId}/approve`, ApproveDraftResponseSchema, {
        method: 'POST',
        token,
        body: {},
      });
    },
    editAndSend(
      token: string,
      draftId: string,
      input: EditAndSendDraftRequest,
    ): Promise<EditAndSendDraftResponse> {
      return request(
        `/api/drafts/${draftId}/edit-and-send`,
        EditAndSendDraftResponseSchema,
        {
          method: 'POST',
          token,
          body: input,
        },
      );
    },
    reject(
      token: string,
      draftId: string,
      input: RejectDraftRequest = {},
    ): Promise<RejectDraftResponse> {
      return request(`/api/drafts/${draftId}/reject`, RejectDraftResponseSchema, {
        method: 'POST',
        token,
        body: input,
      });
    },
  },
  evals: {
    listCases(token: string): Promise<EvalCaseListResponse> {
      return request('/api/evals/cases', EvalCaseListResponseSchema, { token });
    },
    createCase(
      token: string,
      input: CreateEvalCaseRequest,
    ): Promise<CreateEvalCaseResponse> {
      return request('/api/evals/cases', CreateEvalCaseResponseSchema, {
        method: 'POST',
        token,
        body: input,
      });
    },
    deleteCase(token: string, caseId: string): Promise<void> {
      return request(`/api/evals/cases/${caseId}`, null, {
        method: 'DELETE',
        token,
      });
    },
    listRuns(token: string): Promise<EvalRunListResponse> {
      return request('/api/evals/runs', EvalRunListResponseSchema, { token });
    },
    getRun(token: string, runId: string): Promise<EvalRunDetailResponse> {
      return request(`/api/evals/runs/${runId}`, EvalRunDetailResponseSchema, {
        token,
      });
    },
    createRun(
      token: string,
      input: CreateEvalRunRequest = {},
    ): Promise<CreateEvalRunResponse> {
      return request('/api/evals/runs', CreateEvalRunResponseSchema, {
        method: 'POST',
        token,
        body: input,
      });
    },
  },
};
