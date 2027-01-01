'use client';

import { EvalDashboard } from '@/components/EvalDashboard';
import { RequireAgent } from '@/components/RequireAgent';

export default function EvalsPage() {
  return (
    <RequireAgent
      title="Evaluations"
      subtitle="Sign in as the demo agent to score saved support questions against draft quality."
    >
      {(token) => (
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          <EvalDashboard token={token} />
        </main>
      )}
    </RequireAgent>
  );
}
