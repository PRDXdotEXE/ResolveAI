import { describe, expect, it } from 'vitest';
import type { Conversation } from '@resolveai/shared';
import {
  inboxCounts,
  matchesConversationQuery,
  matchesInboxQueue,
  parseInboxQueue,
} from './inbox-filters';

const openAssigned: Conversation = {
  id: 'c1',
  customerId: 'cust',
  assignedAgentId: 'agent',
  subject: 'Billing question',
  status: 'OPEN',
  createdAt: '2026-12-28T10:00:00.000Z',
  updatedAt: '2026-12-28T10:00:00.000Z',
};

const resolvedUnassigned: Conversation = {
  ...openAssigned,
  id: 'c2',
  assignedAgentId: null,
  subject: 'Shipping follow-up',
  status: 'RESOLVED',
};

describe('inbox filters', () => {
  it('parses queue params and ignores unknown values', () => {
    expect(parseInboxQueue(null)).toBe('inbox');
    expect(parseInboxQueue('assigned')).toBe('assigned');
    expect(parseInboxQueue('nope')).toBe('inbox');
  });

  it('filters assignment, search text, and counts from real rows', () => {
    const rows = [openAssigned, resolvedUnassigned];
    expect(matchesInboxQueue(openAssigned, 'assigned', 'agent')).toBe(true);
    expect(matchesInboxQueue(resolvedUnassigned, 'unassigned', 'agent')).toBe(true);
    expect(matchesInboxQueue(openAssigned, 'unassigned', 'agent')).toBe(false);
    expect(
      matchesConversationQuery(openAssigned, 'Where is my refund?', 'refund'),
    ).toBe(true);
    expect(inboxCounts(rows, 'agent')).toEqual({
      inbox: 1,
      assigned: 1,
      unassigned: 1,
      all: 2,
    });
  });
});
