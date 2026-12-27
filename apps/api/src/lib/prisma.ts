import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  // The health route currently does not query the database, so the API can
  // still boot without DATABASE_URL. Prisma calls will fail until it is set.
  console.warn(
    'DATABASE_URL is not set. Copy .env.example to .env before using Prisma.',
  );
}

const adapter = new PrismaPg({
  connectionString: connectionString ?? '',
});

export const prisma = new PrismaClient({ adapter });
