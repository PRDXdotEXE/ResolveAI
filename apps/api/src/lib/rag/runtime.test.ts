import { afterEach, describe, expect, it } from 'vitest';
import { createDefaultAiRuntime } from './runtime.js';

const originalEnv = { ...process.env };

afterEach(() => {
  process.env.NODE_ENV = originalEnv.NODE_ENV;
  if (originalEnv.GEMINI_API_KEY === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = originalEnv.GEMINI_API_KEY;
  }
});

describe('createDefaultAiRuntime', () => {
  it('uses the fake runtime in local development when GEMINI_API_KEY is absent', async () => {
    process.env.NODE_ENV = 'development';
    delete process.env.GEMINI_API_KEY;

    const runtime = createDefaultAiRuntime();
    const vectors = await runtime.embeddings.embed(['refund policy']);
    expect(vectors).toHaveLength(1);
    expect(vectors[0]).toHaveLength(768);
    await expect(runtime.llm.generateDraft('id=chunk-1\ntitle=Refund Policy')).resolves.toMatchObject({
      model: 'fake-gemini',
    });
  });

  it('keeps production drafts unavailable when GEMINI_API_KEY is absent', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.GEMINI_API_KEY;

    const runtime = createDefaultAiRuntime();
    await expect(runtime.llm.generateDraft('prompt')).rejects.toMatchObject({
      status: 503,
      code: 'AI_UNAVAILABLE',
    });
  });
});
