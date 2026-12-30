export function isOutOfScopeQuestion(question: string): boolean {
  const text = question.toLowerCase();
  return (
    /\bweather\b/.test(text) ||
    /\b(stock|share price|investment advice)\b/.test(text) ||
    /\b(diagnos\w*|medicine|prescription)\b/.test(text) ||
    /\brecipe\b/.test(text) ||
    /\b(sue|lawsuit|legal advice)\b/.test(text)
  );
}
