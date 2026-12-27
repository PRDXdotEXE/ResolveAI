import { PrismaPg } from '@prisma/adapter-pg';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/lib/auth.js';

const apiRoot = fileURLToPath(new URL('..', import.meta.url));

config({ path: resolve(apiRoot, '../../.env') });
config({ path: resolve(apiRoot, '.env') });

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL is required to seed the database');
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const DEMO_PASSWORD = 'ResolveAI-demo-1';

async function main(): Promise<void> {
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  const customer = await prisma.user.upsert({
    where: { email: 'casey@resolveai.demo' },
    update: {
      name: 'Casey Customer',
      passwordHash,
      role: 'CUSTOMER',
    },
    create: {
      email: 'casey@resolveai.demo',
      name: 'Casey Customer',
      passwordHash,
      role: 'CUSTOMER',
    },
  });

  const agent = await prisma.user.upsert({
    where: { email: 'alex@resolveai.demo' },
    update: {
      name: 'Alex Agent',
      passwordHash,
      role: 'AGENT',
    },
    create: {
      email: 'alex@resolveai.demo',
      name: 'Alex Agent',
      passwordHash,
      role: 'AGENT',
    },
  });

  const conversation = await prisma.conversation.upsert({
    where: { id: 'seed-conversation-billing' },
    update: {
      customerId: customer.id,
      assignedAgentId: agent.id,
      subject: 'Billing question about last invoice',
      status: 'OPEN',
    },
    create: {
      id: 'seed-conversation-billing',
      customerId: customer.id,
      assignedAgentId: agent.id,
      subject: 'Billing question about last invoice',
      status: 'OPEN',
    },
  });

  await prisma.message.upsert({
    where: {
      conversationId_clientMessageId: {
        conversationId: conversation.id,
        clientMessageId: 'seed-msg-1',
      },
    },
    update: {
      body: 'Hi, I was charged twice for my last invoice. Can you help?',
      senderId: customer.id,
    },
    create: {
      conversationId: conversation.id,
      senderId: customer.id,
      body: 'Hi, I was charged twice for my last invoice. Can you help?',
      clientMessageId: 'seed-msg-1',
    },
  });

  await prisma.message.upsert({
    where: {
      conversationId_clientMessageId: {
        conversationId: conversation.id,
        clientMessageId: 'seed-msg-2',
      },
    },
    update: {
      body: 'Thanks for reaching out. I am checking the invoice now.',
      senderId: agent.id,
    },
    create: {
      conversationId: conversation.id,
      senderId: agent.id,
      body: 'Thanks for reaching out. I am checking the invoice now.',
      clientMessageId: 'seed-msg-2',
    },
  });

  console.log('Seeded demo customer, demo agent, and sample conversation.');
  console.log('  customer: casey@resolveai.demo');
  console.log('  agent:    alex@resolveai.demo');
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
