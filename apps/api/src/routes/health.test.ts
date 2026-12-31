import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { HealthResponseSchema } from '@resolveai/shared';
import { createApp } from '../app.js';
import type { PrismaClient } from '../generated/prisma/client.js';

function createUnreachableDb(): PrismaClient {
  return {
    $queryRaw: async () => {
      throw new Error('health must not query the database');
    },
  } as unknown as PrismaClient;
}

describe('GET /health', () => {
  it('returns 200 and { status: "ok" } without touching the database', async () => {
    const response = await request(createApp(createUnreachableDb())).get('/health');

    expect(response.status).toBe(200);
    expect(HealthResponseSchema.parse(response.body)).toEqual({ status: 'ok' });
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('stays public and does not require auth or a JSON body', async () => {
    const response = await request(createApp(createUnreachableDb()))
      .get('/health')
      .set('Authorization', 'Bearer not-a-real-token');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});
