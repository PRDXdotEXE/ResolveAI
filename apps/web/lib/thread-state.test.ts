import { describe, expect, it } from 'vitest';
import type { AiDraft, Conversation, Message } from '@resolveai/shared';
import { mergeMessagesById } from './socket';
import {
  applyDraftStale,
  applyIncomingMessage,
  applyReadReceipt,
  canReviewDraft,
  createOptimisticMessage,
  createRequestGate,
  filterConversations,
  inboxDraftArea,
  inboxDraftView,
  isAiDraftFailure,
  lastPersistedMessageId,
  latestDraft,
  replaceOptimisticMessage,
  unreadCount,
  upsertConversation,
  upsertDraft,
} from './thread-state';

const conversation = (overrides: Partial<Conversation> = {}): Conversation => ({
  id: 'c1',
  customerId: 'cust',
  assignedAgentId: null,
  subject: 'Billing',
  status: 'OPEN',
  createdAt: '2026-12-27T10:00:00.000Z',
  updatedAt: '2026-12-27T10:00:00.000Z',
  ...overrides,
});

const message = (overrides: Partial<Message> = {}): Message => ({
  id: 'm1',
  conversationId: 'c1',
  senderId: 'cust',
  body: 'Hello',
  clientMessageId: 'client-1',
  readAt: null,
  createdAt: '2026-12-27T10:00:00.000Z',
  ...overrides,
});

const draft = (overrides: Partial<AiDraft> = {}): AiDraft => ({
  id: 'd1',
  conversationId: 'c1',
  triggerMessageId: 'm1',
  draftText: 'We can help with that invoice.',
  citations: [],
  grounded: true,
  refusalReason: null,
  status: 'PENDING',
  finalText: null,
  latencyMs: 12,
  tokenCost: 0.01,
  confidence: 0.82,
  needsHuman: false,
  editSummary: null,
  reviewedById: null,
  reviewedAt: null,
  createdAt: '2026-12-27T10:05:00.000Z',
  ...overrides,
});

describe('thread state helpers', () => {
  it('merges live messages without duplicating ids', () => {
    const merged = mergeMessagesById(
      [message()],
      [message({ id: 'm1', body: 'Hello again' }), message({ id: 'm2', createdAt: '2026-12-27T10:01:00.000Z' })],
    );
    expect(merged.map((item) => item.id)).toEqual(['m1', 'm2']);
    expect(merged[0]?.body).toBe('Hello again');
  });

  it('replaces an optimistic send with the persisted message', () => {
    const optimistic = createOptimisticMessage({
      conversationId: 'c1',
      senderId: 'cust',
      body: 'Need help',
      clientMessageId: 'uuid-1',
    });
    const persisted = message({
      id: 'm9',
      body: 'Need help',
      clientMessageId: 'uuid-1',
    });
    const next = replaceOptimisticMessage([optimistic], 'uuid-1', persisted);
    expect(next).toEqual([persisted]);
  });

  it('counts unread messages from the other participant', () => {
    const thread = [
      message({ id: 'm1', senderId: 'agent', readAt: null }),
      message({ id: 'm2', senderId: 'cust', readAt: null }),
    ];
    expect(unreadCount(thread, 'cust')).toBe(1);
    expect(
      applyReadReceipt(thread, {
        conversationId: 'c1',
        readerId: 'cust',
        upToMessageId: 'm1',
        readAt: '2026-12-27T10:02:00.000Z',
        messageIds: ['m1'],
      })[0]?.readAt,
    ).toBe('2026-12-27T10:02:00.000Z');
  });

  it('ignores pending ids when computing the reconnect watermark', () => {
    expect(
      lastPersistedMessageId([
        message({ id: 'm1' }),
        createOptimisticMessage({
          conversationId: 'c1',
          senderId: 'cust',
          body: 'pending',
          clientMessageId: 'uuid-2',
        }),
      ]),
    ).toBe('m1');
    expect(
      lastPersistedMessageId(
        [
          message({ id: 'other', conversationId: 'c2' }),
          message({ id: 'm1', conversationId: 'c1' }),
        ],
        'c2',
      ),
    ).toBe('other');
  });

  it('lets only the latest thread request write state', () => {
    const gate = createRequestGate();
    const first = gate.next();
    const second = gate.next();
    expect(gate.isCurrent(first)).toBe(false);
    expect(gate.isCurrent(second)).toBe(true);
  });

  it('shows the draft area only while the latest message is from the customer', () => {
    const customerTurn = [message({ id: 'm1', senderId: 'cust' })];
    expect(
      inboxDraftArea({
        messages: customerTurn,
        drafts: [draft({ status: 'PENDING', triggerMessageId: 'm1' })],
        customerId: 'cust',
      }),
    ).toEqual({
      visible: true,
      draft: draft({ status: 'PENDING', triggerMessageId: 'm1' }),
    });

    expect(
      inboxDraftArea({
        messages: [
          ...customerTurn,
          message({
            id: 'm2',
            senderId: 'agent',
            createdAt: '2026-12-27T10:06:00.000Z',
          }),
        ],
        drafts: [draft({ status: 'APPROVED', triggerMessageId: 'm1' })],
        customerId: 'cust',
      }).visible,
    ).toBe(false);
  });

  it('hides the draft area after a manual agent reply', () => {
    const customerTurn = [message({ id: 'm1', senderId: 'cust' })];
    expect(
      inboxDraftArea({
        messages: [
          ...customerTurn,
          createOptimisticMessage({
            conversationId: 'c1',
            senderId: 'agent',
            body: 'Manual reply',
            clientMessageId: 'uuid-agent',
          }),
        ],
        drafts: [draft({ status: 'PENDING', triggerMessageId: 'm1' })],
        customerId: 'cust',
      }).visible,
    ).toBe(false);
  });

  it('keeps Generate available while the customer is still waiting after a reviewed draft', () => {
    const customerTurn = [message({ id: 'm1', senderId: 'cust' })];
    expect(
      inboxDraftArea({
        messages: customerTurn,
        drafts: [draft({ status: 'EDITED', triggerMessageId: 'm1' })],
        customerId: 'cust',
      }),
    ).toEqual({ visible: true, draft: null });
    expect(
      inboxDraftArea({
        messages: customerTurn,
        drafts: [draft({ status: 'REJECTED', triggerMessageId: 'm1' })],
        customerId: 'cust',
      }),
    ).toEqual({ visible: true, draft: null });
    expect(
      inboxDraftArea({
        messages: customerTurn,
        drafts: [draft({ status: 'APPROVED', triggerMessageId: 'm1' })],
        customerId: 'cust',
      }),
    ).toEqual({ visible: true, draft: null });
  });

  it('shows the generate area again when a newer customer message arrives', () => {
    const next = inboxDraftArea({
      messages: [
        message({ id: 'm1', senderId: 'cust' }),
        message({
          id: 'm2',
          senderId: 'agent',
          createdAt: '2026-12-27T10:06:00.000Z',
        }),
        message({
          id: 'm3',
          senderId: 'cust',
          createdAt: '2026-12-27T10:07:00.000Z',
        }),
      ],
      drafts: [
        draft({
          id: 'stale',
          status: 'STALE',
          triggerMessageId: 'm1',
        }),
      ],
      customerId: 'cust',
    });
    expect(next).toEqual({ visible: true, draft: null });
  });

  it('models an unavailable draft after a provider failure', () => {
    const area = inboxDraftArea({
      messages: [message({ id: 'm1', senderId: 'cust' })],
      drafts: [],
      customerId: 'cust',
    });
    expect(
      inboxDraftView({
        area,
        generation: {
          status: 'unavailable',
          message: 'AI draft unavailable. Reply manually or retry.',
        },
      }),
    ).toEqual({
      status: 'unavailable',
      draft: null,
      message: 'AI draft unavailable. Reply manually or retry.',
    });
    expect(isAiDraftFailure({ status: 504, code: 'AI_TIMEOUT' })).toBe(true);
    expect(isAiDraftFailure({ status: 429, code: 'RATE_LIMITED' })).toBe(false);
  });

  it('allows review actions only on PENDING drafts', () => {
    expect(canReviewDraft(draft())).toBe(true);
    expect(canReviewDraft(draft({ status: 'STALE' }))).toBe(false);
    expect(canReviewDraft(draft({ status: 'APPROVED' }))).toBe(false);
    expect(latestDraft([draft({ id: 'newer' }), draft({ id: 'older' })])?.id).toBe(
      'newer',
    );
  });

  it('marks pending drafts stale from a socket event', () => {
    const next = applyDraftStale([draft()], {
      conversationId: 'c1',
      draftIds: ['d1'],
      drafts: [draft({ status: 'STALE' })],
    });
    expect(next[0]?.status).toBe('STALE');
    expect(canReviewDraft(next[0])).toBe(false);
  });

  it('upserts drafts newest-first and filters the inbox queue', () => {
    const drafts = upsertDraft(
      [draft({ id: 'old', createdAt: '2026-12-27T09:00:00.000Z' })],
      draft({ id: 'new', createdAt: '2026-12-27T11:00:00.000Z' }),
    );
    expect(drafts.map((item) => item.id)).toEqual(['new', 'old']);

    const queue = [
      conversation({ id: 'open', status: 'OPEN' }),
      conversation({
        id: 'resolved',
        status: 'RESOLVED',
        createdAt: '2026-12-27T09:00:00.000Z',
      }),
    ];
    expect(filterConversations(queue, 'OPEN').map((item) => item.id)).toEqual(['open']);
    expect(
      upsertConversation(
        queue,
        conversation({ id: 'fresh', createdAt: '2026-12-27T12:00:00.000Z' }),
      )[0]?.id,
    ).toBe('fresh');
  });

  it('drops the matching optimistic bubble when the persisted echo arrives first', () => {
    const optimistic = createOptimisticMessage({
      conversationId: 'c1',
      senderId: 'cust',
      body: 'Need help',
      clientMessageId: 'uuid-1',
    });
    const persisted = message({
      id: 'm9',
      body: 'Need help',
      clientMessageId: 'uuid-1',
    });
    const next = applyIncomingMessage([optimistic], persisted);
    expect(next).toEqual([persisted]);
  });

  it('appends a live message into chronological order', () => {
    const next = applyIncomingMessage(
      [message()],
      message({
        id: 'm2',
        createdAt: '2026-12-27T10:03:00.000Z',
        clientMessageId: 'client-2',
      }),
    );
    expect(next.map((item) => item.id)).toEqual(['m1', 'm2']);
  });
});
