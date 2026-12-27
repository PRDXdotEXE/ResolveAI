import type { AiDraft } from '@resolveai/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { emitDraftStale, type InboxServer } from '../realtime/emit.js';
import { serializeDraft } from './serialize.js';

export async function markPendingDraftsStale(
  db: PrismaClient,
  conversationId: string,
  io?: InboxServer,
): Promise<AiDraft[]> {
  const pending = await db.aiDraft.findMany({
    where: { conversationId, status: 'PENDING' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });

  if (pending.length === 0) {
    return [];
  }

  await db.aiDraft.updateMany({
    where: { conversationId, status: 'PENDING' },
    data: { status: 'STALE' },
  });

  const stale = pending.map((draft) => serializeDraft({ ...draft, status: 'STALE' }));
  emitDraftStale(io, conversationId, stale);
  return stale;
}
