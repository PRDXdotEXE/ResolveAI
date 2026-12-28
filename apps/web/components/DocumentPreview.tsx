'use client';

import { X } from 'lucide-react';
import { useEffect } from 'react';

export function DocumentPreview({
  open,
  title,
  body,
  meta,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  meta?: string | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) {
      return;
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-slate-900/40 px-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="document-preview-title"
        className="flex max-h-[min(80vh,720px)] w-full max-w-xl flex-col rounded-2xl border border-[var(--border)] bg-white shadow-[var(--shadow-card)]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
              Document preview
            </p>
            <h2 id="document-preview-title" className="mt-1 text-base font-semibold">
              {title}
            </h2>
            {meta ? (
              <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                {meta}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]"
            aria-label="Close preview"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </header>
        <div className="overflow-y-auto px-5 py-4">
          <p className="text-sm leading-6 whitespace-pre-wrap text-[var(--text)]">
            {body}
          </p>
        </div>
      </section>
    </div>
  );
}
