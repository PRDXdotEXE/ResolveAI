'use client';

import { Sparkles } from 'lucide-react';
import { useState } from 'react';

type PreviewState = 'pending' | 'editing' | 'approved' | 'rejected';

export function ProductMockup() {
  const [state, setState] = useState<PreviewState>('pending');
  const [edited, setEdited] = useState(
    'Yes. Unused items can be returned within 30 days of delivery. Start the return from your order page and we will email a label.',
  );

  return (
    <div className="rounded-2xl border border-[var(--marketing-border)] bg-[var(--marketing-surface)]/80 p-3 shadow-[0_30px_80px_rgba(0,0,0,0.35)] backdrop-blur">
      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-white px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[#EEF2FF] text-xs font-semibold text-[#4F46E5]">
              SW
            </span>
            <div>
              <p className="text-sm font-semibold">Sarah Wilson</p>
              <p className="text-[11px] text-[#64748B]">sarah@northwind.example</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#047857] ring-1 ring-[#A7F3D0]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            Open
          </span>
        </div>
        <div className="space-y-3 px-4 py-4">
          <div className="max-w-[85%] rounded-xl rounded-bl-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm leading-6">
            Can I get a refund if I change my mind?
          </div>
          <article className="rounded-xl border border-[#C7D2FE] bg-[#F5F3FF] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles
                className="h-4 w-4 text-[#6366F1]"
                strokeWidth={2}
                aria-hidden
              />
              <p className="text-sm font-semibold">
                AI Draft · 92% confidence · 2 citations
              </p>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#047857] ring-1 ring-[#A7F3D0]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                Grounded Answer
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white">
              <div className="h-full w-[92%] rounded-full bg-[#6366F1]" />
            </div>
            {state === 'editing' ? (
              <textarea
                value={edited}
                onChange={(event) => setEdited(event.target.value)}
                aria-label="Preview edited reply"
                rows={4}
                className="mt-3 w-full rounded-lg border border-[#C7D2FE] bg-white px-3 py-2 text-sm leading-6"
              />
            ) : (
              <p className="mt-3 rounded-lg border border-[#C7D2FE] bg-white p-3 text-sm leading-6">
                {state === 'approved'
                  ? edited
                  : 'Yes. Unused items can be returned within 30 days of delivery. Start the return from your order page and we will email a label.'}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="rounded-full border border-[#C7D2FE] bg-white px-2.5 py-1 text-xs font-medium text-[#4F46E5]">
                Refund Policy
              </span>
              <span className="rounded-full border border-[#C7D2FE] bg-white px-2.5 py-1 text-xs font-medium text-[#4F46E5]">
                Order Changes
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setState('approved')}
                className="h-10 rounded-md bg-[#6366F1] text-sm font-semibold text-white hover:bg-[#4F46E5]"
              >
                {state === 'approved' ? 'Approved' : 'Approve'}
              </button>
              <button
                type="button"
                onClick={() => setState('editing')}
                className="h-10 rounded-md border border-[#E2E8F0] bg-white text-sm font-semibold"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => setState('rejected')}
                className="h-10 rounded-md border border-[#FECACA] bg-white text-sm font-semibold text-[#B91C1C]"
              >
                Reject
              </button>
            </div>
            <p className="mt-2 text-[11px] text-[#64748B]" aria-live="polite">
              {state === 'approved'
                ? 'Preview only. A person approved this draft. The marketing page does not message a customer.'
                : state === 'rejected'
                  ? 'Preview only. The draft stays unsent.'
                  : state === 'editing'
                    ? 'Preview only. Edit the draft, then approve it yourself.'
                    : 'Preview only. AI drafted this. It is not sent until a person approves it.'}
            </p>
          </article>
        </div>
      </div>
    </div>
  );
}
