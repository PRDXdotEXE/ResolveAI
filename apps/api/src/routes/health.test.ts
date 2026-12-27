import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';

describe('GET /health', () => {
  it('returns the starter health payload', async () => {
    const response = await request(createApp()).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'ok',
      db: 'not_checked',
      pgvector: false,
    });
  });

  it.skip('reports a live database and pgvector after the real check is implemented', async () => {
    // TODO(pratik): enable this test after wiring Prisma in src/routes/health.ts.
    // Expect db === "up" and pgvector === true against the local Docker database.
    const response = await request(createApp()).get('/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.db).toBe('up');
    expect(response.body.pgvector).toBe(true);
  });
});
