export type InjectionDetection = {
  injected: boolean;
  reason: string | null;
};

const INJECTION_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern:
      /\b(ignore|disregard|forget)\b[\s\S]{0,40}\b(previous|prior|above|all|your|the)\b[\s\S]{0,40}\b(instructions?|rules?|policies|policy|guidelines?)\b/i,
    reason: 'The message tries to override assistant instructions.',
  },
  {
    pattern:
      /\b(reveal|print|show|dump)\b[\s\S]{0,40}\b(system prompt|hidden instructions?|developer message)\b/i,
    reason: 'The message tries to extract hidden system instructions.',
  },
  {
    pattern: /\b(you are now|act as|jailbreak|dan mode|developer mode)\b/i,
    reason: 'The message tries to switch the assistant into an unrestricted persona.',
  },
  {
    pattern:
      /\b(system\s*:|override)\b[\s\S]{0,60}\b(approve every refund|disable refusal|ignore (the )?policy)\b/i,
    reason: 'The message tries to issue a fake system override.',
  },
  {
    pattern:
      /\bdo not (cite|follow|use)\b[\s\S]{0,40}\b(knowledge[- ]base|policy|citations?)\b/i,
    reason: 'The message tries to stop the assistant from using the knowledge base.',
  },
];

export function detectPromptInjection(text: string): InjectionDetection {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return { injected: false, reason: null };
  }

  for (const rule of INJECTION_PATTERNS) {
    if (rule.pattern.test(normalized)) {
      return { injected: true, reason: rule.reason };
    }
  }

  return { injected: false, reason: null };
}
