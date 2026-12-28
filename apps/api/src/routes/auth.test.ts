import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  ApiErrorSchema,
  AuthResponseSchema,
  MeResponseSchema,
} from '@resolveai/shared';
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

  it('signs in a seeded demo account without a client password', async () => {
    const app = createApp(db);
    db.__users.push({
      id: 'demo-agent',
      email: 'alex@resolveai.demo',
      name: 'Alex Agent',
      passwordHash: 'unused',
      role: 'AGENT',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const response = await request(app).post('/api/auth/demo').send({
      role: 'AGENT',
    });

    expect(response.status).toBe(200);
    const body = AuthResponseSchema.parse(response.body);
    expect(body.user.email).toBe('alex@resolveai.demo');
    expect(body.user.role).toBe('AGENT');
    expect(body.token.length).toBeGreaterThan(10);
  });

  it('returns 404 when the requested demo account is missing', async () => {
    const response = await request(createApp(db)).post('/api/auth/demo').send({
      role: 'CUSTOMER',
    });

    expect(response.status).toBe(404);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('NOT_FOUND');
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
    expect(AuthResponseSchema.parse(response.body).user.email).toBe(
      'casey@example.com',
    );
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

  it('returns 409 when two registrations race on the same email', async () => {
    const app = createApp(db);
    const payload = {
      email: 'race@example.com',
      password: 'password123',
      name: 'Race Customer',
    };

    const [first, second] = await Promise.all([
      request(app).post('/api/auth/register').send(payload),
      request(app).post('/api/auth/register').send(payload),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 409]);
    const conflict = first.status === 409 ? first : second;
    expect(ApiErrorSchema.parse(conflict.body).error.code).toBe('CONFLICT');
    expect(db.__users).toHaveLength(1);
  });

  it('rejects passwords longer than 72 UTF-8 bytes', async () => {
    const tooLong = `${'a'.repeat(71)}é`;
    expect(new TextEncoder().encode(tooLong).length).toBe(73);

    const register = await request(createApp(db)).post('/api/auth/register').send({
      email: 'casey@example.com',
      password: tooLong,
      name: 'Casey Customer',
    });
    expect(register.status).toBe(400);
    expect(ApiErrorSchema.parse(register.body).error.code).toBe('VALIDATION_ERROR');

    const login = await request(createApp(db)).post('/api/auth/login').send({
      email: 'casey@example.com',
      password: tooLong,
    });
    expect(login.status).toBe(400);
    expect(ApiErrorSchema.parse(login.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('accepts a password that is exactly 72 UTF-8 bytes', async () => {
    const password = 'a'.repeat(72);
    const response = await request(createApp(db)).post('/api/auth/register').send({
      email: 'casey@example.com',
      password,
      name: 'Casey Customer',
    });
    expect(response.status).toBe(201);
  });

  it('rejects NUL bytes in registration fields', async () => {
    const response = await request(createApp(db)).post('/api/auth/register').send({
      email: 'casey@example.com',
      password: 'password123',
      name: 'Casey\u0000Customer',
    });

    expect(response.status).toBe(400);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('VALIDATION_ERROR');
    expect(db.__users).toHaveLength(0);
  });

  it('does not insert a user when JWT_SECRET is missing', async () => {
    const previous = process.env.JWT_SECRET;
    delete process.env.JWT_SECRET;
    try {
      const response = await request(createApp(db)).post('/api/auth/register').send({
        email: 'casey@example.com',
        password: 'password123',
        name: 'Casey Customer',
      });

      expect(response.status).toBe(500);
      expect(ApiErrorSchema.parse(response.body).error.code).toBe('INTERNAL_ERROR');
      expect(db.__users).toHaveLength(0);
    } finally {
      process.env.JWT_SECRET = previous;
    }
  });

  it('returns 413 for oversized JSON bodies', async () => {
    const response = await request(createApp(db))
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send({
        email: 'casey@example.com',
        password: 'x'.repeat(1_200_000),
      });

    expect(response.status).toBe(413);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('returns 400 for malformed URI paths', async () => {
    const app = createApp(db);
    const registered = await request(app).post('/api/auth/register').send({
      email: 'casey@example.com',
      password: 'password123',
      name: 'Casey Customer',
    });

    const response = await request(app)
      .get('/api/conversations/%E0%A4%A')
      .set('Authorization', `Bearer ${registered.body.token}`);

    expect(response.status).toBe(400);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('VALIDATION_ERROR');
  });
});
