export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatRelativeTime(iso: string, now = Date.now()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const deltaSec = Math.round((now - date.getTime()) / 1000);
  if (deltaSec < 45) {
    return 'just now';
  }
  if (deltaSec < 3600) {
    return `${Math.max(1, Math.round(deltaSec / 60))}m ago`;
  }
  if (deltaSec < 86_400) {
    return `${Math.max(1, Math.round(deltaSec / 3600))}h ago`;
  }
  return formatDateTime(iso);
}

export function confidencePercent(confidence: number | null | undefined): number | null {
  if (confidence === null || confidence === undefined || Number.isNaN(confidence)) {
    return null;
  }
  return Math.round(Math.min(1, Math.max(0, confidence)) * 100);
}

export function previewText(body: string, max = 88): string {
  const compact = body.replace(/\s+/g, ' ').trim();
  if (compact.length <= max) {
    return compact;
  }
  return `${compact.slice(0, max - 1).trimEnd()}…`;
}
