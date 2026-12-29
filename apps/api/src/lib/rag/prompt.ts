export type PromptMessage = {
  role: 'CUSTOMER' | 'AGENT' | 'ADMIN' | string;
  body: string;
};

export type PromptChunk = {
  id: string;
  documentTitle: string;
  content: string;
};

export function buildDraftPrompt(input: {
  subject: string;
  messages: PromptMessage[];
  latestCustomerMessage: string;
  chunks: PromptChunk[];
  promptVersion?: string;
}): string {
  const history = input.messages
    .map((message) => `${message.role}: ${message.body}`)
    .join('\n');

  const context = input.chunks
    .map(
      (chunk, index) =>
        `[chunk ${index + 1}] id=${chunk.id} title=${chunk.documentTitle}\n${chunk.content}`,
    )
    .join('\n\n');

  return [
    'You are ResolveAI, a customer-support drafting assistant.',
    'Write a helpful reply for a human agent to review. Do not invent policies.',
    'Use only the knowledge-base chunks below. Cite every chunk you rely on.',
    'Put chunk ids only in the citations array. Do not write chunk ids in draftReply.',
    'If the chunks do not contain enough information, refuse instead of guessing.',
    'Return a single JSON object with keys:',
    'draftReply (string), citations (array of {chunkId, documentTitle, excerpt}),',
    'confidence (number 0..1), needsHuman (boolean), refusalReason (string|null).',
    'citation.chunkId MUST be one of the provided chunk ids.',
    '',
    ...(input.promptVersion ? [`Prompt version: ${input.promptVersion}`] : []),
    `Conversation subject: ${input.subject}`,
    'Recent messages:',
    history || '(none)',
    '',
    `Latest customer message: ${input.latestCustomerMessage}`,
    '',
    'Knowledge-base chunks:',
    context || '(none)',
  ].join('\n');
}
