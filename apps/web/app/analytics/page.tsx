'use client';

import { AnalyticsDashboard } from '@/components/AnalyticsDashboard';
import { RequireAgent } from '@/components/RequireAgent';

export default function AnalyticsPage() {
  return (
    <RequireAgent
      title="Analytics"
      subtitle="Sign in as the demo agent to see conversation and evaluation metrics from the API."
    >
      {(token) => <AnalyticsDashboard token={token} />}
    </RequireAgent>
  );
}
