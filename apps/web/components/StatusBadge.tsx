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
  PENDING: 'bg-[var(--warning-bg)] text-[#B45309] ring-[#FDE68A]',
  STALE: 'bg-[#FFF7ED] text-[#C2410C] ring-[#FDBA74]',
  APPROVED: 'bg-[var(--success-bg)] text-[#047857] ring-[#A7F3D0]',
  EDITED: 'bg-[var(--info-bg)] text-[#0369A1] ring-[#BAE6FD]',
  REJECTED: 'bg-[var(--danger-bg)] text-[#B91C1C] ring-[#FECACA]',
};

const roleStyles: Record<UserRole, string> = {
  CUSTOMER: 'bg-[var(--info-bg)] text-[#0369A1] ring-[#BAE6FD]',
  AGENT:
    'bg-[var(--primary-light)] text-[var(--primary-hover)] ring-[var(--ai-border)]',
  ADMIN: 'bg-[var(--primary-subtle)] text-[#6D28D9] ring-[#DDD6FE]',
};

function Badge({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide ring-1 ${className}`}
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
      {status}
    </Badge>
  );
}

export function RoleBadge({ role }: { role: UserRole }) {
  return <Badge className={roleStyles[role]}>{role}</Badge>;
}
