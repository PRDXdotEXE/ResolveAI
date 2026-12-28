'use client';

import { KnowledgeBasePanel } from '@/components/KnowledgeBasePanel';
import { RequireAgent } from '@/components/RequireAgent';

export default function KnowledgePage() {
  return (
    <RequireAgent
      title="Knowledge Base"
      subtitle="Sign in as the demo agent to add, preview, and remove the documents drafts can cite."
    >
      {(token) => <KnowledgeBasePanel token={token} />}
    </RequireAgent>
  );
}
