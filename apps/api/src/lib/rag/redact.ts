const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const ORDER_ID =
  /\b(?:order|invoice|ticket)(?:\s*(?:id|number|#))?\s*[:#-]?\s*[A-Z0-9-]{4,}\b/gi;
const HASH_ID = /#[A-Z0-9-]{4,}\b/gi;

export function redactPersonalDetails(value: string): string {
  return value
    .replace(EMAIL, '[redacted email]')
    .replace(PHONE, '[redacted phone]')
    .replace(ORDER_ID, '[redacted order]')
    .replace(HASH_ID, '[redacted id]');
}

export function snippet(value: string, max = 80): string {
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length <= max) {
    return trimmed;
  }
  return `${trimmed.slice(0, max - 1).trim()}…`;
}
