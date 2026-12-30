import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GEMINI_CHAT_MODEL,
  DEFAULT_GEMINI_EMBEDDING_MODEL,
  createGeminiProviders,
} from './gemini.js';

describe('Gemini provider', () => {
  it('defaults to the current Gemini chat and embedding models', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: '{"draftReply":"Hi","citations":[],"confidence":0.2,"needsHuman":true}',
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const { llm } = createGeminiProviders({
      apiKey: 'test-key',
      fetchImpl,
      timeoutMs: 2_000,
    });
    await llm.generateDraft('prompt');
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain(DEFAULT_GEMINI_CHAT_MODEL);
    expect(DEFAULT_GEMINI_CHAT_MODEL).toBe('gemini-3.5-flash-lite');
    expect(DEFAULT_GEMINI_EMBEDDING_MODEL).toBe('gemini-embedding-001');
  });

  it('retries transient 429 responses and then returns JSON text', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        draftReply: 'Hello',
                        citations: [],
                        confidence: 0.2,
                        needsHuman: true,
                        refusalReason: 'Need a human',
                      }),
                    },
                  ],
                },
              },
            ],
            usageMetadata: { promptTokenCount: 11, candidatesTokenCount: 7 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const { llm } = createGeminiProviders({
      apiKey: 'test-key',
      fetchImpl,
      timeoutMs: 5_000,
    });

    const result = await llm.generateDraft('prompt');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(result.raw).toContain('draftReply');
    expect(result.tokenCost).toBe(18);
  });

  it('aborts a hung Gemini request when the timeout signal fires', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation((_url, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('Aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    });

    const { llm } = createGeminiProviders({
      apiKey: 'test-key',
      fetchImpl,
      timeoutMs: 20,
    });

    await expect(llm.generateDraft('prompt')).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});
