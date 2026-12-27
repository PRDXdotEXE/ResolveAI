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
});

export const prisma = new PrismaClient({ adapter });
