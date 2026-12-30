import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

const connectionString = process.env.DATABASE_URL;

if (!connectionString && process.env.NODE_ENV !== 'test') {
  console.warn(
    'DATABASE_URL is not set. Copy .env.example to .env before using Prisma.',
  );
}

const adapter = new PrismaPg({
  connectionString: connectionString ?? '',
  // Fail fast if Neon is still waking instead of hanging the auth request.
  connectionTimeoutMillis: 15_000,
  idleTimeoutMillis: 30_000,
  max: 5,
});

export const prisma = new PrismaClient({ adapter });
