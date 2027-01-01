import type { ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Circle,
  Clock3,
  Pencil,
  X,
} from 'lucide-react';
import type { AiDraftStatus, ConversationStatus, UserRole } from '@resolveai/shared';

const conversationStyles: Record<ConversationStatus, string> = {
  OPEN: 'bg-[var(--success-bg)] text-[#047857] ring-[#A7F3D0]',
  RESOLVED:
    'bg-[var(--surface-secondary)] text-[var(--text-secondary)] ring-[var(--border)]',
};

const draftStyles: Record<AiDraftStatus, string> = {
  PENDING: 'bg-[var(--warning-bg)] text-[#7a5200] ring-[#ead9a8]',
  STALE: 'bg-[#fff4ea] text-[#9a3412] ring-[#f0c7a0]',
  APPROVED: 'bg-[var(--success-bg)] text-[#1f7a4d] ring-[#b7dcc6]',
  EDITED: 'bg-[var(--info-bg)] text-[#1d4e89] ring-[#c5d4e6]',
  REJECTED: 'bg-[var(--danger-bg)] text-[#b42318] ring-[#f0c2be]',
};

const roleStyles: Record<UserRole, string> = {
  CUSTOMER: 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] ring-[var(--border)]',
  AGENT:
    'bg-[var(--primary-light)] text-[var(--primary-hover)] ring-[var(--ai-border)]',
  ADMIN: 'bg-[var(--primary-light)] text-[var(--primary-hover)] ring-[var(--ai-border)]',
};

const draftLabels: Record<AiDraftStatus, string> = {
  PENDING: 'Waiting for review',
  STALE: 'Out of date',
  APPROVED: 'Approved',
  EDITED: 'Edited and sent',
  REJECTED: 'Rejected',
};

function Badge({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${className}`}
    >
      {children}
    </span>
  );
}

export function ConversationStatusBadge({ status }: { status: ConversationStatus }) {
  const Icon = status === 'OPEN' ? Circle : CheckCircle2;
  return (
    <Badge className={conversationStyles[status]}>
      <Icon className="h-3 w-3" strokeWidth={2.25} aria-hidden />
      {status === 'OPEN' ? 'Open' : 'Resolved'}
    </Badge>
  );
}

export function DraftStatusBadge({ status }: { status: AiDraftStatus }) {
  const Icon =
    status === 'PENDING'
      ? Clock3
      : status === 'STALE'
        ? AlertTriangle
        : status === 'APPROVED'
          ? Check
          : status === 'EDITED'
            ? Pencil
            : X;
  return (
    <Badge className={draftStyles[status]}>
      <Icon className="h-3 w-3" strokeWidth={2.25} aria-hidden />
      {draftLabels[status]}
    </Badge>
  );
}

export function RoleBadge({ role }: { role: UserRole }) {
  const label = role === 'CUSTOMER' ? 'Customer' : role === 'ADMIN' ? 'Admin' : 'Agent';
  return <Badge className={roleStyles[role]}>{label}</Badge>;
}
