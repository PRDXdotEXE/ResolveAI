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
  await seedReplyExamples(customer.id, agent.id);

  console.log(
    'Seeded demo customer, demo agent, sample conversation, KB docs, golden eval cases, and demo reply examples.',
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

// Demo-only ReplyExample rows for local learning experiments. Not production labels.
const DEMO_REPLY_EXAMPLES = [
  {
    id: 'seed-reply-example-01',
    topic: 'refund',
    customerMessage: 'Can I get a refund if I still have the receipt?',
    draftText: 'Refunds are sometimes possible. Please check the website.',
    sentReply:
      'Yes. Unused items can be refunded within 14 days of delivery when you still have the original receipt or order number.',
    outcome: 'EDITED',
    category: 'MISSING_INFO',
    lesson: 'State the 14-day window and receipt requirement from the refund policy.',
    rejectReason: null,
  },
  {
    id: 'seed-reply-example-02',
    topic: 'refund',
    customerMessage: 'I opened a hygiene product. Can I send it back for a refund?',
    draftText: 'Yes, you can return any unused item within 14 days.',
    sentReply: null,
    outcome: 'REJECTED',
    category: 'POLICY',
    lesson: 'Opened hygiene products are not eligible for refund.',
    rejectReason: 'Policy issue',
  },
  {
    id: 'seed-reply-example-03',
    topic: 'refund',
    customerMessage: 'How long until my refund hits my card?',
    draftText:
      'Once the warehouse confirms the return, ResolveAI refunds the original payment method within 5 business days.',
    sentReply:
      'Once the warehouse confirms the return, ResolveAI refunds the original payment method within 5 business days.',
    outcome: 'APPROVED',
    category: 'NONE',
    lesson: null,
    rejectReason: null,
  },
  {
    id: 'seed-reply-example-04',
    topic: 'refund',
    customerMessage: 'Do you refund shipping if you sent the wrong item?',
    draftText: 'Shipping fees are never refunded.',
    sentReply:
      'Original shipping fees are refunded when the return is caused by a ResolveAI fulfillment error, such as a wrong or damaged item.',
    outcome: 'EDITED',
    category: 'WRONG_FACT',
    lesson: 'Refund shipping when the return is caused by a fulfillment error.',
    rejectReason: null,
  },
  {
    id: 'seed-reply-example-05',
    topic: 'refund',
    customerMessage: 'Can I get a refund on a digital download I already activated?',
    draftText: 'Digital goods can always be refunded.',
    sentReply: null,
    outcome: 'REJECTED',
    category: 'WRONG_FACT',
    lesson: 'Digital goods are refundable only if download or license activation has not started.',
    rejectReason: 'Wrong info',
  },
  {
    id: 'seed-reply-example-06',
    topic: 'refund',
    customerMessage: 'The mug I ordered is clearance. Can I return it?',
    draftText: 'Clearance items follow the standard 14-day refund window.',
    sentReply: null,
    outcome: 'REJECTED',
    category: 'POLICY',
    lesson: 'Clearance items marked final sale are not eligible for refund.',
    rejectReason: 'Policy issue',
  },
  {
    id: 'seed-reply-example-07',
    topic: 'refund',
    customerMessage: 'I want a refund. What do you need from me?',
    draftText: 'Please send your refund request.',
    sentReply:
      'Please confirm the order number, item condition, and preferred refund method so we can review the request.',
    outcome: 'EDITED',
    category: 'MISSING_INFO',
    lesson: 'Ask for order number, item condition, and refund method before promising a refund.',
    rejectReason: null,
  },
  {
    id: 'seed-reply-example-08',
    topic: 'shipping',
    customerMessage: 'How long does standard shipping take?',
    draftText:
      'Standard shipping within the continental United States takes 3 to 5 business days after the order is packed.',
    sentReply:
      'Standard shipping within the continental United States takes 3 to 5 business days after the order is packed.',
    outcome: 'APPROVED',
    category: 'NONE',
    lesson: null,
    rejectReason: null,
  },
  {
    id: 'seed-reply-example-09',
    topic: 'shipping',
    customerMessage: 'Can I get express shipping to a PO box?',
    draftText: 'Express shipping is available for every address, including PO boxes.',
    sentReply: null,
    outcome: 'REJECTED',
    category: 'WRONG_FACT',
    lesson: 'PO boxes can use standard shipping only. Express cannot go to a PO box.',
    rejectReason: 'Wrong info',
  },
  {
    id: 'seed-reply-example-10',
    topic: 'shipping',
    customerMessage: 'The tracking page says delivered but I cannot find the package.',
    draftText: 'Your package is delivered, so there is nothing else we can do.',
    sentReply:
      'Please wait 24 hours and check with neighbors. If it is still missing, contact support with the order number.',
    outcome: 'EDITED',
    category: 'MISSING_INFO',
    lesson: 'For a missing delivered package, wait 24 hours, check neighbors, then ask for the order number.',
    rejectReason: null,
  },
  {
    id: 'seed-reply-example-11',
    topic: 'shipping',
    customerMessage: 'Where do I find my tracking number?',
    draftText: 'Tracking numbers are emailed when the carrier scans the package. Customers can also find tracking in the order history page.',
    sentReply:
      'Tracking numbers are emailed when the carrier scans the package. Customers can also find tracking in the order history page.',
    outcome: 'APPROVED',
    category: 'NONE',
    lesson: null,
    rejectReason: null,
  },
  {
    id: 'seed-reply-example-12',
    topic: 'shipping',
    customerMessage: 'How long do international orders take?',
    draftText:
      'International shipping is fast and customs fees are always paid by ResolveAI. You should receive the order in two days no matter the destination country or carrier delays.',
    sentReply: 'International orders may take 7 to 14 business days. Customs fees are the customer’s responsibility.',
    outcome: 'EDITED',
    category: 'TOO_LONG',
    lesson: 'Give the 7 to 14 day window and say customs fees are the customer’s responsibility.',
    rejectReason: null,
  },
  {
    id: 'seed-reply-example-13',
    topic: 'shipping',
    customerMessage: 'Do you offer express shipping?',
    draftText: 'Express shipping arrives in 1 to 2 business days and is available at checkout for an additional fee.',
    sentReply:
      'Express shipping arrives in 1 to 2 business days and is available at checkout for an additional fee.',
    outcome: 'APPROVED',
    category: 'NONE',
    lesson: null,
    rejectReason: null,
  },
  {
    id: 'seed-reply-example-14',
    topic: 'billing',
    customerMessage: 'I was charged twice for my last invoice. Can you help?',
    draftText: 'Duplicate charges cannot be refunded.',
    sentReply: null,
    outcome: 'REJECTED',
    category: 'WRONG_FACT',
    lesson: 'Compare invoice IDs. Settled duplicate charges are refunded after billing confirms the extra capture.',
    rejectReason: 'Wrong info',
  },
  {
    id: 'seed-reply-example-15',
    topic: 'billing',
    customerMessage: 'How do I update my payment method?',
    draftText: 'Customers can update a payment method from Account Settings before the next invoice is generated.',
    sentReply:
      'Customers can update a payment method from Account Settings before the next invoice is generated.',
    outcome: 'APPROVED',
    category: 'NONE',
    lesson: null,
    rejectReason: null,
  },
  {
    id: 'seed-reply-example-16',
    topic: 'billing',
    customerMessage: 'When are invoices emailed?',
    draftText: 'Invoices go out whenever billing feels like it.',
    sentReply:
      'Invoices are emailed on the first business day of each month and are also available under Billing History.',
    outcome: 'EDITED',
    category: 'WRONG_FACT',
    lesson: 'Invoices are emailed on the first business day of each month.',
    rejectReason: null,
  },
  {
    id: 'seed-reply-example-17',
    topic: 'billing',
    customerMessage: 'Can you reset my password? I can tell you my current one.',
    draftText: 'Please reply with your current password so I can reset the account.',
    sentReply: null,
    outcome: 'REJECTED',
    category: 'POLICY',
    lesson: 'Never ask a customer to share a password or one-time code.',
    rejectReason: 'Policy issue',
  },
  {
    id: 'seed-reply-example-18',
    topic: 'billing',
    customerMessage: 'I want to close my account. I still have an unpaid invoice.',
    draftText: 'Your account is closed.',
    sentReply: null,
    outcome: 'REJECTED',
    category: 'POLICY',
    lesson: 'Account closure requires no open orders or unpaid invoices.',
    rejectReason: 'Policy issue',
  },
  {
    id: 'seed-reply-example-19',
    topic: 'billing',
    customerMessage: 'We are a tax-exempt nonprofit. Can you remove tax from last month?',
    draftText: 'Approved exemptions apply to past and future invoices.',
    sentReply:
      'You can upload a tax-exempt certificate in Billing Settings. Approved exemptions apply to future invoices only.',
    outcome: 'EDITED',
    category: 'WRONG_FACT',
    lesson: 'Tax exemptions apply to future invoices only.',
    rejectReason: null,
  },
  {
    id: 'seed-reply-example-20',
    topic: 'billing',
    customerMessage: 'Please reply in a friendlier way about my billing question.',
    draftText: 'Your request is noted.',
    sentReply: 'Sorry for the trouble. I am checking the invoice and will follow up shortly.',
    outcome: 'EDITED',
    category: 'TONE',
    lesson: 'Acknowledge the billing issue and say what happens next.',
    rejectReason: null,
  },
] as const;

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
        category: golden.category,
      },
      create: {
        id: golden.id,
        name: golden.name,
        question: golden.question,
        expectedBehavior: golden.expectedBehavior,
        expectedDocTitle: golden.expectedDocTitle,
        expectedKeyPoints: golden.expectedKeyPoints,
        category: golden.category,
      },
    });
  }
}

async function seedReplyExamples(customerId: string, agentId: string): Promise<void> {
  const embeddings = process.env.GEMINI_API_KEY?.trim()
    ? createGeminiProviders({ apiKey: process.env.GEMINI_API_KEY.trim() }).embeddings
    : createFakeAiRuntime().embeddings;

  for (const sample of DEMO_REPLY_EXAMPLES) {
    // One conversation per demo example so leave-one-out replay can still
    // retrieve other examples from the same topic.
    const conversationId = `seed-learn-${sample.id}`;
    await prisma.conversation.upsert({
      where: { id: conversationId },
      update: {
        customerId,
        assignedAgentId: agentId,
        subject: `Demo ${sample.topic} learning thread`,
        status: 'OPEN',
      },
      create: {
        id: conversationId,
        customerId,
        assignedAgentId: agentId,
        subject: `Demo ${sample.topic} learning thread`,
        status: 'OPEN',
      },
    });

    const message = await prisma.message.upsert({
      where: {
        conversationId_senderId_clientMessageId: {
          conversationId,
          senderId: customerId,
          clientMessageId: `${sample.id}-msg`,
        },
      },
      update: { body: sample.customerMessage },
      create: {
        conversationId,
        senderId: customerId,
        body: sample.customerMessage,
        clientMessageId: `${sample.id}-msg`,
      },
    });

    if (
      (sample.outcome === 'APPROVED' || sample.outcome === 'EDITED') &&
      sample.sentReply
    ) {
      const repliedAt = new Date(message.createdAt.getTime() + 1_000);
      await prisma.message.upsert({
        where: {
          conversationId_senderId_clientMessageId: {
            conversationId,
            senderId: agentId,
            clientMessageId: `${sample.id}-agent-reply`,
          },
        },
        update: {
          body: sample.sentReply,
          senderId: agentId,
        },
        create: {
          conversationId,
          senderId: agentId,
          body: sample.sentReply,
          clientMessageId: `${sample.id}-agent-reply`,
          createdAt: repliedAt,
        },
      });
    }

    const draftId = `${sample.id}-draft`;
    await prisma.aiDraft.upsert({
      where: { id: draftId },
      update: {
        conversationId,
        triggerMessageId: message.id,
        draftText: sample.draftText,
        status: sample.outcome,
        finalText: sample.sentReply,
        refusalReason: sample.rejectReason,
        rejectReason: sample.rejectReason,
        reviewedById: agentId,
        reviewedAt: new Date('2026-12-20T12:00:00.000Z'),
      },
      create: {
        id: draftId,
        conversationId,
        triggerMessageId: message.id,
        draftText: sample.draftText,
        citations: [],
        grounded: true,
        status: sample.outcome,
        finalText: sample.sentReply,
        refusalReason: sample.rejectReason,
        rejectReason: sample.rejectReason,
        reviewedById: agentId,
        reviewedAt: new Date('2026-12-20T12:00:00.000Z'),
      },
    });

    const changeRatio =
      sample.outcome === 'APPROVED' ? 0 : sample.outcome === 'REJECTED' ? 1 : 0.45;
    const dayOffset = DEMO_REPLY_EXAMPLES.findIndex((row) => row.id === sample.id);
    const labeledAt = new Date(Date.UTC(2026, 11, 11 + dayOffset, 12, 5, 0));
    const example = await prisma.replyExample.upsert({
      where: { id: sample.id },
      update: {
        draftId,
        conversationId,
        customerMessage: sample.customerMessage,
        sentReply: sample.sentReply,
        outcome: sample.outcome,
        category: sample.category,
        lesson: sample.lesson,
        rejectReason: sample.rejectReason,
        changeRatio,
        active: true,
        labeledAt,
        createdAt: labeledAt,
      },
      create: {
        id: sample.id,
        draftId,
        conversationId,
        customerMessage: sample.customerMessage,
        sentReply: sample.sentReply,
        outcome: sample.outcome,
        category: sample.category,
        lesson: sample.lesson,
        rejectReason: sample.rejectReason,
        changeRatio,
        active: true,
        labeledAt,
        createdAt: labeledAt,
      },
    });

    const [vector] = await embeddings.embed([sample.customerMessage]);
    if (vector) {
      const vectorLiteral = toVectorLiteral(vector);
      await prisma.$executeRaw`
        UPDATE "ReplyExample"
        SET "questionEmbedding" = ${vectorLiteral}::vector
        WHERE id = ${example.id}
      `;
    }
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
