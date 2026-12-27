import type { AiDraftStatus, ConversationStatus, UserRole } from '@resolveai/shared';

const conversationStyles: Record<ConversationStatus, string> = {
  OPEN: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  RESOLVED: 'bg-stone-100 text-stone-600 ring-stone-200',
};

const draftStyles: Record<AiDraftStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-800 ring-amber-200',
  STALE: 'bg-orange-50 text-orange-800 ring-orange-200',
  APPROVED: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  EDITED: 'bg-sky-50 text-sky-800 ring-sky-200',
  REJECTED: 'bg-rose-50 text-rose-800 ring-rose-200',
};

const roleStyles: Record<UserRole, string> = {
  CUSTOMER: 'bg-sky-50 text-sky-800 ring-sky-200',
  AGENT: 'bg-teal-50 text-teal-800 ring-teal-200',
  ADMIN: 'bg-violet-50 text-violet-800 ring-violet-200',
};

export function ConversationStatusBadge({ status }: { status: ConversationStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase ring-1 ${conversationStyles[status]}`}
    >
      {status}
    </span>
  );
}

export function DraftStatusBadge({ status }: { status: AiDraftStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase ring-1 ${draftStyles[status]}`}
    >
      {status}
    </span>
  );
}

export function RoleBadge({ role }: { role: UserRole }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase ring-1 ${roleStyles[role]}`}
    >
      {role}
    </span>
  );
}
