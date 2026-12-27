import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { HealthResponseSchema } from '@resolveai/shared';
import { createApp } from '../app.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';

function createHealthDb(options: {
  fail?: boolean;
  pgvector?: boolean;
}): PrismaClient {
  return {
    $queryRaw: async (strings: TemplateStringsArray) => {
      if (options.fail) {
        throw new Error('database unavailable');
      }
      const sql = strings.join(' ');
      if (sql.includes('pg_extension')) {
        return options.pgvector === false ? [] : [{ extname: 'vector' }];
      }
      return [{ '?column?': 1 }];
    },
  } as unknown as PrismaClient;
}

describe('GET /health', () => {
  it('returns 200 when the database and pgvector check succeed', async () => {
    const response = await request(createApp(createHealthDb({ pgvector: true }))).get(
      '/health',
    );

    expect(response.status).toBe(200);
    expect(HealthResponseSchema.parse(response.body)).toEqual({
      status: 'ok',
      db: 'up',
      pgvector: true,
    });
  });

  it('returns 200 with pgvector false when the extension is missing', async () => {
    const response = await request(createApp(createHealthDb({ pgvector: false }))).get(
      '/health',
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'ok',
      db: 'up',
      pgvector: false,
    });
  });

  it('returns 503 when the database query fails', async () => {
    const response = await request(createApp(createHealthDb({ fail: true }))).get(
      '/health',
    );

    expect(response.status).toBe(503);
    expect(HealthResponseSchema.parse(response.body)).toEqual({
      status: 'error',
      db: 'down',
      pgvector: false,
    });
  });

  it.skipIf(process.env.RUN_DB_TESTS !== '1')(
    'reports a live database and pgvector when RUN_DB_TESTS=1',
    async () => {
      const response = await request(createApp(prisma)).get('/health');

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('ok');
      expect(response.body.db).toBe('up');
      expect(response.body.pgvector).toBe(true);
    },
  );
});
