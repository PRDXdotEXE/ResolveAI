import { PrismaPg } from '@prisma/adapter-pg';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/lib/auth.js';
import { GOLDEN_EVAL_CASES } from '../src/lib/evals/goldenCases.js';
import { chunkText } from '../src/lib/rag/chunk.js';
import { createFakeAiRuntime } from '../src/lib/rag/fake.js';
import { createGeminiProviders } from '../src/lib/rag/gemini.js';
import { toVectorLiteral } from '../src/lib/rag/similarity.js';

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

const SAMPLE_DOCUMENTS = [
  {
    id: 'seed-kb-refund-policy',
    title: 'Refund Policy',
    content: [
      'ResolveAI Refund Policy.',
      'Customers may request a refund within 14 days of delivery when the item is unused and the original receipt or order number is provided.',
      'Once the warehouse confirms the return, ResolveAI refunds the original payment method within 5 business days.',
      'Digital goods are refundable only if the download or license activation has not started.',
      'Original shipping fees are refunded when the return is caused by a ResolveAI fulfillment error, such as a wrong or damaged item.',
      'Opened hygiene products, personalized goods, and clearance items marked final sale are not eligible for refund.',
      'If a refund is approved, agents should confirm the order number, item condition, and preferred refund method before sending the reply.',
    ].join('\n\n'),
  },
  {
    id: 'seed-kb-shipping-delivery',
    title: 'Shipping & Delivery',
    content: [
      'ResolveAI Shipping and Delivery Guide.',
      'Standard shipping within the continental United States takes 3 to 5 business days after the order is packed.',
      'Express shipping arrives in 1 to 2 business days and is available at checkout for an additional fee.',
      'Tracking numbers are emailed when the carrier scans the package. Customers can also find tracking in the order history page.',
      'If a package is marked delivered but the customer cannot find it, wait 24 hours, check with neighbors, and then contact support with the order number.',
      'ResolveAI ships to PO boxes with standard shipping only. Express and oversized items cannot be delivered to PO boxes.',
      'International orders may take 7 to 14 business days and can incur customs fees that are the customer’s responsibility.',
    ].join('\n\n'),
  },
  {
    id: 'seed-kb-account-billing',
    title: 'Account & Billing Support',
    content: [
      'ResolveAI Account and Billing Support.',
      'Customers can update a payment method from Account Settings before the next invoice is generated.',
      'If a customer was charged twice, agents should compare the invoice IDs. Duplicate pending authorizations usually drop off within 3 business days, while settled duplicate charges are refunded after billing confirms the extra capture.',
      'Invoices are emailed on the first business day of each month and are also available under Billing History.',
      'Password resets are sent to the email on file. Agents must never ask a customer to share a password or one-time code.',
      'To close an account, the customer must have no open orders or unpaid invoices. Closure requests are processed within 2 business days.',
      'Tax-exempt organizations can upload a certificate in Billing Settings. Approved exemptions apply to future invoices only.',
    ].join('\n\n'),
  },
] as const;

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
      conversationId_senderId_clientMessageId: {
        conversationId: conversation.id,
        senderId: customer.id,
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
      conversationId_senderId_clientMessageId: {
        conversationId: conversation.id,
        senderId: agent.id,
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

  await seedKnowledgeBase();
  await seedEvalCases();

  console.log(
    'Seeded demo customer, demo agent, sample conversation, KB docs, and golden eval cases.',
  );
  console.log('Seed is idempotent: re-running updates the same demo rows.');
  console.log('  customer: casey@resolveai.demo');
  console.log('  agent:    alex@resolveai.demo');
}

async function seedKnowledgeBase(): Promise<void> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const embeddings = apiKey
    ? createGeminiProviders({ apiKey }).embeddings
    : process.env.NODE_ENV === 'production'
      ? undefined
      : createFakeAiRuntime().embeddings;

  for (const sample of SAMPLE_DOCUMENTS) {
    const chunks = chunkText(sample.content);
    const existing = await prisma.kbDocument.findUnique({
      where: { id: sample.id },
      include: {
        chunks: {
          select: { content: true, chunkIndex: true },
          orderBy: { chunkIndex: 'asc' },
        },
      },
    });
    const unchanged =
      existing !== null &&
      existing.title === sample.title &&
      existing.content === sample.content &&
      existing.chunks.length === chunks.length &&
      existing.chunks.every(
        (chunk, index) =>
          chunk.chunkIndex === chunks[index]?.index &&
          chunk.content === chunks[index]?.content,
      );
    const embeddedCount =
      existing === null
        ? 0
        : (
            await prisma.$queryRaw<Array<{ count: bigint }>>`
              SELECT COUNT(*)::bigint AS count
              FROM "KbChunk"
              WHERE "documentId" = ${sample.id} AND embedding IS NOT NULL
            `
          )[0]?.count ?? 0n;
    if (unchanged && Number(embeddedCount) === chunks.length) {
      continue;
    }

    const document = await prisma.kbDocument.upsert({
      where: { id: sample.id },
      update: {
        title: sample.title,
        source: 'SEED',
        content: sample.content,
      },
      create: {
        id: sample.id,
        title: sample.title,
        source: 'SEED',
        content: sample.content,
      },
    });

    const vectors = embeddings
      ? await embeddings.embed(chunks.map((chunk) => chunk.content))
      : [];
    const previous = await prisma.kbChunk.findMany({
      where: { documentId: document.id },
      select: { id: true },
    });

    for (const [index, chunk] of chunks.entries()) {
      const created = await prisma.kbChunk.create({
        data: {
          documentId: document.id,
          content: chunk.content,
          chunkIndex: chunk.index,
        },
      });
      const vector = vectors[index];
      if (vector) {
        const vectorLiteral = toVectorLiteral(vector);
        await prisma.$executeRaw`
          UPDATE "KbChunk"
          SET embedding = ${vectorLiteral}::vector
          WHERE id = ${created.id}
        `;
      }
    }

    if (previous.length > 0) {
      await prisma.kbChunk.deleteMany({
        where: { id: { in: previous.map((chunk) => chunk.id) } },
      });
    }
  }
}

async function seedEvalCases(): Promise<void> {
  for (const golden of GOLDEN_EVAL_CASES) {
    await prisma.evalCase.upsert({
      where: { id: golden.id },
      update: {
        name: golden.name,
        question: golden.question,
        expectedBehavior: golden.expectedBehavior,
        expectedDocTitle: golden.expectedDocTitle,
        expectedKeyPoints: golden.expectedKeyPoints,
      },
      create: {
        id: golden.id,
        name: golden.name,
        question: golden.question,
        expectedBehavior: golden.expectedBehavior,
        expectedDocTitle: golden.expectedDocTitle,
        expectedKeyPoints: golden.expectedKeyPoints,
      },
    });
  }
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
