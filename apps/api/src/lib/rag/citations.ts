import {
  GeminiDraftOutputSchema,
  type DraftCitation,
  type GeminiDraftOutput,
} from '@resolveai/shared';

export type RetrievedChunkRef = {
  id: string;
  documentTitle: string;
  content: string;
};

export type GroundedDraft = GeminiDraftOutput & {
  refusalReason: string | null;
  grounded: boolean;
};

export function parseGeminiDraftOutput(raw: unknown): GeminiDraftOutput {
  const candidate = typeof raw === 'string' ? parseJson(raw) : raw;
  return GeminiDraftOutputSchema.parse(candidate);
}

export function groundDraftCitations(
  output: GeminiDraftOutput,
  retrieved: RetrievedChunkRef[],
): GroundedDraft {
  const allowed = new Map(retrieved.map((chunk) => [chunk.id, chunk]));
  const citations: DraftCitation[] = [];

  for (const citation of output.citations) {
    const chunk = allowed.get(citation.chunkId);
    if (!chunk) {
      continue;
    }
    citations.push({
      chunkId: chunk.id,
      documentTitle: chunk.documentTitle,
      excerpt: citation.excerpt.trim() || excerptFrom(chunk.content),
    });
  }

  const fabricated = output.citations.some((citation) => !allowed.has(citation.chunkId));
  if (fabricated && citations.length === 0) {
    return refusalDraft(
      'The model cited knowledge-base chunks that were not retrieved.',
    );
  }

  if (output.needsHuman || output.refusalReason) {
    return {
      draftReply: output.draftReply,
      citations,
      confidence: output.confidence,
      needsHuman: true,
      refusalReason:
        output.refusalReason ??
        'The assistant asked for a human to review this reply.',
      grounded: citations.length > 0,
    };
  }

  if (citations.length === 0) {
    return refusalDraft(
      'The draft was not grounded in any retrieved knowledge-base chunk.',
    );
  }

  return {
    draftReply: output.draftReply,
    citations,
    confidence: output.confidence,
    needsHuman: false,
    refusalReason: null,
    grounded: true,
  };
}

export function refusalDraft(reason: string, draftReply?: string): GroundedDraft {
  return {
    draftReply:
      draftReply ??
      'I do not have enough verified knowledge-base context to answer this safely. A teammate will follow up.',
    citations: [],
    confidence: 0.1,
    needsHuman: true,
    refusalReason: reason,
    grounded: false,
  };
}

function parseJson(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return JSON.parse(fenced?.[1] ?? trimmed);
}

function excerptFrom(content: string): string {
  return content.length <= 180 ? content : `${content.slice(0, 177).trim()}...`;
}
