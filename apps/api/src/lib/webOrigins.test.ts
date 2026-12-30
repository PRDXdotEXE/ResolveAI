import { afterEach, describe, expect, it } from 'vitest';
import { readWebOrigins } from './webOrigins.js';

const originalEnv = { ...process.env };

afterEach(() => {
  process.env.NODE_ENV = originalEnv.NODE_ENV;
  if (originalEnv.WEB_ORIGIN === undefined) {
    delete process.env.WEB_ORIGIN;
  } else {
    process.env.WEB_ORIGIN = originalEnv.WEB_ORIGIN;
  }
});

describe('readWebOrigins', () => {
  it('allows both loopback web origins outside production', () => {
    process.env.NODE_ENV = 'development';
    process.env.WEB_ORIGIN = 'http://localhost:3000';
    expect(readWebOrigins()).toEqual([
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]);
  });

  it('keeps the configured production origin list unchanged', () => {
    process.env.NODE_ENV = 'production';
    process.env.WEB_ORIGIN = 'https://resolveai.example';
    expect(readWebOrigins()).toEqual(['https://resolveai.example']);
  });
});
