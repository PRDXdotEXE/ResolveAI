const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const CARD = /\b(?:\d[ .-]*?){13,19}\b/g;
const NP_MOBILE = /(?:\+?977[\s.-]*)?9[6-8](?:[\s.-]*\d){8}\b/g;
const PHONE = /(?:\+?\(?\d[\d\s().-]{7,}\d\)?)/g;
const ORDER_ID =
  /\b(?:order|invoice|ticket)(?:\s*(?:id|number|#))?\s*[:#-]?\s*[A-Z0-9-]{4,}\b/gi;
const HASH_ID = /#[A-Z0-9-]{4,}\b/gi;

export function redactPersonalDetails(value: string): string {
  return value
    .replace(EMAIL, '[redacted email]')
    .replace(NP_MOBILE, '[redacted phone]')
    .replace(CARD, '[redacted card]')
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
