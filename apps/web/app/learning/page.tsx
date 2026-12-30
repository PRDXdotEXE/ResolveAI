'use client';

import { LearningDashboard } from '@/components/LearningDashboard';
import { RequireAgent } from '@/components/RequireAgent';
import { useAuth } from '@/components/AuthProvider';

export default function LearningPage() {
  const { user } = useAuth();
  return (
    <RequireAgent
      title="Learning"
      subtitle="Sign in as the demo agent to see what agents approve, edit, and reject."
    >
      {(token) => <LearningDashboard token={token} role={user?.role ?? 'AGENT'} />}
    </RequireAgent>
  );
}
