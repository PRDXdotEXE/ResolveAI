'use client';

import { useEffect, useMemo, useState } from 'react';
import type { AiDraft, Conversation, KbDocument, Message } from '@resolveai/shared';
import { api } from '@/lib/api';
import { confidencePercent, formatDateTime, previewText } from '@/lib/format';
import { formatLatency } from '@/lib/eval-view';
import { ConversationStatusBadge } from './StatusBadge';
import { DocumentPreview } from './DocumentPreview';
import { GroundingBadge } from './AIDraftCard';

type PanelTab = 'sources' | 'evaluation' | 'customer';

const tabs: Array<{ id: PanelTab; label: string }> = [
  { id: 'sources', label: 'Sources' },
  { id: 'evaluation', label: 'Evaluation' },
  { id: 'customer', label: 'Customer' },
];

export function IntelligencePanel({
  token,
  draft,
  conversation,
  messages,
  conversations,
  onClose,
}: {
  token: string;
  draft: AiDraft | null;
  conversation: Conversation | null;
  messages: Message[];
  conversations: Conversation[];
  onClose?: () => void;
}) {
  const [tab, setTab] = useState<PanelTab>('sources');
  const [documents, setDocuments] = useState<KbDocument[]>([]);
  const [preview, setPreview] = useState<{
    title: string;
    body: string;
    meta?: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const result = await api.kb.list(token);
        if (!cancelled) {
          setDocuments(result.documents);
        }
      } catch {
        if (!cancelled) {
          setDocuments([]);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const relatedCount = useMemo(() => {
    if (!conversation) {
      return 0;
    }
    return conversations.filter((item) => item.customerId === conversation.customerId)
      .length;
  }, [conversation, conversations]);

  function openCitation(title: string, excerpt: string, chunkId: string) {
    const match = documents.find((document) => document.title === title);
    setPreview({
      title,
      body: match?.content ?? excerpt,
      meta: match
        ? `${match.chunkCount} chunks · source ${match.sourceType ?? 'text'}`
        : `Cited excerpt · chunk ${chunkId}`,
    });
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2">
        <div
          className="grid flex-1 grid-cols-3 gap-1"
          role="tablist"
          aria-label="Intelligence"
        >
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`h-9 rounded-md text-xs font-semibold ${
                tab === item.id
                  ? 'bg-[var(--primary-light)] text-[var(--primary-hover)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-md px-2 text-xs font-semibold text-[var(--text-secondary)] xl:hidden"
          >
            Close
          </button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4" role="tabpanel">
        {tab === 'sources' ? (
          <SourcesTab
            draft={draft}
            onOpen={(title, excerpt, chunkId) => openCitation(title, excerpt, chunkId)}
          />
        ) : null}
        {tab === 'evaluation' ? <EvaluationTab draft={draft} /> : null}
        {tab === 'customer' ? (
          <CustomerTab
            conversation={conversation}
            messages={messages}
            relatedCount={relatedCount}
          />
        ) : null}
      </div>

      <DocumentPreview
        open={preview !== null}
        title={preview?.title ?? ''}
        body={preview?.body ?? ''}
        meta={preview?.meta}
        onClose={() => setPreview(null)}
      />
    </div>
  );
}

function SourcesTab({
  draft,
  onOpen,
}: {
  draft: AiDraft | null;
  onOpen: (title: string, excerpt: string, chunkId: string) => void;
}) {
  if (!draft) {
    return (
      <EmptyCopy>
        Generate a draft to see the knowledge-base passages it used. Sources appear only
        after retrieval.
      </EmptyCopy>
    );
  }

  return (
    <div className="space-y-3">
      <GroundingBadge draft={draft} groundedLabel="Grounded Answer" />
      {draft.citations.length === 0 ? (
        <EmptyCopy>This draft has no citations.</EmptyCopy>
      ) : (
        <ul className="space-y-2">
          {draft.citations.map((citation) => (
            <li key={`${citation.chunkId}-${citation.documentTitle}`}>
              <button
                type="button"
                onClick={() =>
                  onOpen(citation.documentTitle, citation.excerpt, citation.chunkId)
                }
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-tertiary)] p-3 text-left hover:border-[var(--ai-border)] hover:bg-[var(--primary-subtle)]"
              >
                <p className="text-sm font-semibold">{citation.documentTitle}</p>
                <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
                  {previewText(citation.excerpt, 180)}
                </p>
                <p className="mt-2 font-mono text-[10px] text-[var(--text-muted)]">
                  {citation.chunkId}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EvaluationTab({ draft }: { draft: AiDraft | null }) {
  if (!draft) {
    return (
      <EmptyCopy>
        Confidence, latency, and token use show up here after a draft is generated. No
        estimate is shown before that.
      </EmptyCopy>
    );
  }

  const percent = confidencePercent(draft.confidence);
  const rows = [
    { label: 'Confidence', value: percent === null ? '—' : `${percent}%` },
    { label: 'Groundedness', value: draft.grounded ? 'Grounded' : 'Ungrounded' },
    {
      label: 'Citation coverage',
      value: `${draft.citations.length} citation${draft.citations.length === 1 ? '' : 's'}`,
    },
    { label: 'Latency', value: formatLatency(draft.latencyMs) },
    {
      label: 'Tokens',
      value: draft.tokenCost === null ? '—' : `${draft.tokenCost}`,
    },
    { label: 'Needs human', value: draft.needsHuman ? 'Yes' : 'No' },
    {
      label: 'Route',
      value: draft.route?.summary ?? '—',
    },
  ];

  return (
    <div className="space-y-3">
      <p className="text-xs leading-5 text-[var(--text-secondary)]">
        Token count is the draft&apos;s recorded prompt plus completion tokens. Dollar
        cost is reported on evaluation runs, not on individual drafts.
      </p>
      <dl className="grid grid-cols-2 gap-2">
        {rows.map((row) => (
          <div
            key={row.label}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-tertiary)] px-3 py-2"
          >
            <dt className="text-[11px] font-medium tracking-wide text-[var(--text-secondary)] uppercase">
              {row.label}
            </dt>
            <dd className="mt-1 font-mono text-sm font-semibold">{row.value}</dd>
          </div>
        ))}
      </dl>
      {draft.learnedFrom && draft.learnedFrom.length > 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-tertiary)] px-3 py-2">
          <p className="text-[11px] font-medium tracking-wide text-[var(--text-secondary)] uppercase">
            Learned from {draft.learnedFrom.length} past{' '}
            {draft.learnedFrom.length === 1 ? 'reply' : 'replies'}
          </p>
          <ul className="mt-1.5 space-y-1">
            {draft.learnedFrom.map((example) => (
              <li key={example.id} className="text-xs leading-5 text-[var(--text)]">
                {example.outcome === 'EDITED' ? 'Edited' : 'Approved'}:{' '}
                {example.questionSnippet}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function CustomerTab({
  conversation,
  messages,
  relatedCount,
}: {
  conversation: Conversation | null;
  messages: Message[];
  relatedCount: number;
}) {
  if (!conversation) {
    return (
      <EmptyCopy>
        Select a conversation to see the customer record on this thread.
      </EmptyCopy>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-semibold">{conversation.subject}</p>
        <div className="mt-2">
          <ConversationStatusBadge status={conversation.status} />
        </div>
      </div>
      <dl className="space-y-2 text-sm">
        <Fact label="Email" value="Not included in the conversation API" />
        <Fact label="Customer id" value={conversation.customerId} mono />
        <Fact
          label="Assigned agent"
          value={conversation.assignedAgentId ?? 'Unassigned'}
          mono={Boolean(conversation.assignedAgentId)}
        />
        <Fact label="Conversations for this customer" value={String(relatedCount)} />
        <Fact label="Messages in thread" value={String(messages.length)} />
        <Fact label="Opened" value={formatDateTime(conversation.createdAt)} />
        <Fact label="Updated" value={formatDateTime(conversation.updatedAt)} />
      </dl>
      <div>
        <h3 className="text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
          Thread history
        </h3>
        {messages.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--text-secondary)]">No messages yet.</p>
        ) : (
          <ol className="mt-2 space-y-2">
            {messages.map((message) => (
              <li
                key={message.id}
                className="rounded-lg border border-[var(--border)] px-3 py-2"
              >
                <p className="font-mono text-[10px] text-[var(--text-muted)]">
                  {formatDateTime(message.createdAt)}
                </p>
                <p className="mt-1 text-xs leading-5 text-[var(--text)]">
                  {previewText(message.body, 140)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function Fact({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-[var(--text-secondary)]">{label}</dt>
      <dd
        className={`max-w-[60%] text-right break-all ${mono ? 'font-mono text-xs' : ''}`}
      >
        {value}
      </dd>
    </div>
  );
}

function EmptyCopy({ children }: { children: string }) {
  return <p className="text-sm leading-6 text-[var(--text-secondary)]">{children}</p>;
}
