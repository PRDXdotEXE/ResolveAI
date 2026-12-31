import { describe, expect, it } from 'vitest';
import {
  ApiClientError,
  friendlyApiMessage,
  parseApiErrorBody,
  userFacingError,
} from './errors';

describe('API error helpers', () => {
  it('parses the shared API error contract', () => {
    expect(
      parseApiErrorBody({
        error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' },
      }),
    ).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Invalid email or password',
    });
  });

  it('returns null for unexpected payloads', () => {
    expect(parseApiErrorBody({ message: 'nope' })).toBeNull();
  });

  it('maps rate limits and network failures to readable copy', () => {
    expect(
      friendlyApiMessage(
        new ApiClientError(429, 'RATE_LIMITED', 'Too many requests. Please try again later.'),
      ),
    ).toMatch(/wait a moment/i);
    expect(userFacingError(new TypeError('Failed to fetch'))).toMatch(
      /Could not reach the ResolveAI API/,
    );
  });

  it('maps AI provider failures to a manual-reply fallback', () => {
    expect(
      friendlyApiMessage(
        new ApiClientError(504, 'AI_TIMEOUT', 'The AI provider timed out'),
      ),
    ).toBe('AI draft unavailable. Reply manually or retry.');
    expect(
      friendlyApiMessage(
        new ApiClientError(502, 'AI_PROVIDER_ERROR', 'Failed to generate an AI draft'),
      ),
    ).toBe('AI draft unavailable. Reply manually or retry.');
  });
});
