import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { ApiErrorSchema } from '@resolveai/shared';
import { createApp } from '../app.js';
import { createMemoryPrisma } from '../test/memoryPrisma.js';
import {
  createMemoryRateLimiter,
  isTrustedProxyAddress,
  rateLimitKey,
} from './rateLimit.js';

describe('in-memory rate limiter', () => {
  it('allows N requests and rejects the next one in the same window', () => {
    const limiter = createMemoryRateLimiter({ limit: 2, windowMs: 60_000 });
    expect(limiter.take('ip:1.1.1.1', 1_000).ok).toBe(true);
    expect(limiter.take('ip:1.1.1.1', 1_100).ok).toBe(true);
    const blocked = limiter.take('ip:1.1.1.1', 1_200);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.retryAfterSec).toBeGreaterThan(0);
    }
  });

  it('keys authenticated traffic by user and anonymous traffic by IP', () => {
    expect(rateLimitKey('user-1', '9.9.9.9')).toBe('user:user-1');
    expect(rateLimitKey(undefined, '9.9.9.9')).toBe('ip:9.9.9.9');
  });

  it('trusts only loopback and private proxy addresses', () => {
    expect(isTrustedProxyAddress('127.0.0.1')).toBe(true);
    expect(isTrustedProxyAddress('10.0.0.8')).toBe(true);
    expect(isTrustedProxyAddress('8.8.8.8')).toBe(false);
  });
});

describe('HTTP rate limits', () => {
  it('returns 429 and Retry-After on the N+1th demo login from one IP', async () => {
    const db = createMemoryPrisma();
    db.__users.push({
      id: 'demo-customer',
      email: 'casey@resolveai.demo',
      name: 'Casey Customer',
      passwordHash: 'unused',
      role: 'CUSTOMER',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const app = createApp(db, undefined, undefined, {
      rateLimits: { auth: { limit: 2, windowMs: 60_000 } },
    });

    const first = await request(app).post('/api/auth/demo').send({ role: 'CUSTOMER' });
    const second = await request(app).post('/api/auth/demo').send({ role: 'CUSTOMER' });
    const third = await request(app).post('/api/auth/demo').send({ role: 'CUSTOMER' });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(429);
    expect(ApiErrorSchema.parse(third.body).error.code).toBe('RATE_LIMITED');
    expect(third.headers['retry-after']).toBeTruthy();
  });

  it('keeps separate auth buckets for different forwarded client IPs', async () => {
    const db = createMemoryPrisma();
    db.__users.push({
      id: 'demo-customer',
      email: 'casey@resolveai.demo',
      name: 'Casey Customer',
      passwordHash: 'unused',
      role: 'CUSTOMER',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const app = createApp(db, undefined, undefined, {
      rateLimits: { auth: { limit: 1, windowMs: 60_000 } },
    });

    const first = await request(app)
      .post('/api/auth/demo')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ role: 'CUSTOMER' });
    const otherIp = await request(app)
      .post('/api/auth/demo')
      .set('X-Forwarded-For', '203.0.113.11')
      .send({ role: 'CUSTOMER' });
    const sameIp = await request(app)
      .post('/api/auth/demo')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ role: 'CUSTOMER' });

    expect(first.status).toBe(200);
    expect(otherIp.status).toBe(200);
    expect(sameIp.status).toBe(429);
  });

  it('rate limits customer message sends per user', async () => {
    const db = createMemoryPrisma();
    const app = createApp(db, undefined, undefined, {
      rateLimits: { message: { limit: 1, windowMs: 60_000 } },
    });
    const customer = await registerCustomer(app, 'casey@example.com');
    const conversation = await request(app)
      .post('/api/conversations')
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ subject: 'Billing' });

    const first = await request(app)
      .post(`/api/conversations/${conversation.body.conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Hello', clientMessageId: 'm1' });
    const second = await request(app)
      .post(`/api/conversations/${conversation.body.conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Again', clientMessageId: 'm2' });

    expect(first.status).toBe(201);
    expect(second.status).toBe(429);
    expect(ApiErrorSchema.parse(second.body).error.code).toBe('RATE_LIMITED');
    expect(second.headers['retry-after']).toBeTruthy();
  });

  it('counts a conversation initial message against the same send limit', async () => {
    const db = createMemoryPrisma();
    const app = createApp(db, undefined, undefined, {
      rateLimits: { message: { limit: 1, windowMs: 60_000 } },
    });
    const customer = await registerCustomer(app, 'casey@example.com');
    const first = await request(app)
      .post('/api/conversations')
      .set('Authorization', `Bearer ${customer.token}`)
      .send({
        subject: 'Billing',
        initialMessage: { body: 'Hello', clientMessageId: 'c1' },
      });
    const second = await request(app)
      .post('/api/conversations')
      .set('Authorization', `Bearer ${customer.token}`)
      .send({
        subject: 'Shipping',
        initialMessage: { body: 'Again', clientMessageId: 'c2' },
      });

    expect(first.status).toBe(201);
    expect(second.status).toBe(429);
  });

  it('does not rate limit the keep-alive health check', async () => {
    const db = createMemoryPrisma();
    const app = createApp(db, undefined, undefined, {
      rateLimits: {
        auth: { limit: 1, windowMs: 60_000 },
        message: { limit: 1, windowMs: 60_000 },
      },
    });

    const statuses = [];
    for (let index = 0; index < 20; index += 1) {
      const response = await request(app).get('/health');
      statuses.push(response.status);
    }
    expect(statuses.every((status) => status === 200 || status === 503)).toBe(true);
    expect(statuses).not.toContain(429);
  });
});

async function registerCustomer(
  app: ReturnType<typeof createApp>,
  email: string,
): Promise<{ token: string }> {
  const response = await request(app).post('/api/auth/register').send({
    email,
    password: 'password123',
    name: 'Customer',
  });
  return { token: response.body.token as string };
}
