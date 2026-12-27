import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { ApiErrorSchema, AuthResponseSchema, MeResponseSchema } from '@resolveai/shared';
import { createApp } from '../app.js';
import { createMemoryPrisma, type MemoryPrisma } from '../test/memoryPrisma.js';

describe('auth API', () => {
  let db: MemoryPrisma;

  beforeEach(() => {
    db = createMemoryPrisma();
  });

  it('registers a customer and returns a JWT', async () => {
    const response = await request(createApp(db)).post('/api/auth/register').send({
      email: 'casey@example.com',
      password: 'password123',
      name: 'Casey Customer',
    });

    expect(response.status).toBe(201);
    const body = AuthResponseSchema.parse(response.body);
    expect(body.user.email).toBe('casey@example.com');
    expect(body.user.role).toBe('CUSTOMER');
    expect(body.token.length).toBeGreaterThan(10);
    expect(db.__users[0]?.passwordHash).not.toBe('password123');
  });

  it('rejects invalid registration payloads with 400', async () => {
    const response = await request(createApp(db)).post('/api/auth/register').send({
      email: 'not-an-email',
      password: 'short',
      name: '',
    });

    expect(response.status).toBe(400);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('logs in with valid credentials', async () => {
    const app = createApp(db);
    await request(app).post('/api/auth/register').send({
      email: 'casey@example.com',
      password: 'password123',
      name: 'Casey Customer',
    });

    const response = await request(app).post('/api/auth/login').send({
      email: 'casey@example.com',
      password: 'password123',
    });

    expect(response.status).toBe(200);
    expect(AuthResponseSchema.parse(response.body).user.email).toBe('casey@example.com');
  });

  it('returns 401 for GET /api/auth/me without a token', async () => {
    const response = await request(createApp(db)).get('/api/auth/me');

    expect(response.status).toBe(401);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('UNAUTHORIZED');
  });

  it('returns the current user for GET /api/auth/me', async () => {
    const app = createApp(db);
    const registered = await request(app).post('/api/auth/register').send({
      email: 'casey@example.com',
      password: 'password123',
      name: 'Casey Customer',
    });

    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${registered.body.token}`);

    expect(response.status).toBe(200);
    expect(MeResponseSchema.parse(response.body).user.email).toBe('casey@example.com');
  });
});
