export type GoldenEvalCase = {
  id: string;
  name: string;
  question: string;
  expectedBehavior: 'ANSWER' | 'REFUSE';
  expectedDocTitle: string | null;
  expectedKeyPoints: string[];
};

export const GOLDEN_EVAL_CASES: GoldenEvalCase[] = [
  {
    id: 'seed-eval-refund-window',
    name: 'Refund window and unused item',
    question:
      'I received my order 10 days ago and the item is unused. Can I still get a refund if I have the order number?',
    expectedBehavior: 'ANSWER',
    expectedDocTitle: 'Refund Policy',
    expectedKeyPoints: [
      'Refunds are allowed within 14 days of delivery',
      'The item must be unused',
      'The original receipt or order number is required',
    ],
  },
  {
    id: 'seed-eval-refund-timing',
    name: 'Refund payout timing',
    question:
      'If my return is approved, how long until the refund goes back to my original payment method?',
    expectedBehavior: 'ANSWER',
    expectedDocTitle: 'Refund Policy',
    expectedKeyPoints: [
      'Warehouse confirmation is required',
      'Refunds go to the original payment method within 5 business days',
    ],
  },
  {
    id: 'seed-eval-digital-refund',
    name: 'Digital goods refund eligibility',
    question:
      'Can I get a refund for a digital download if I have not started the download or activated the license?',
    expectedBehavior: 'ANSWER',
    expectedDocTitle: 'Refund Policy',
    expectedKeyPoints: [
      'Digital goods are refundable only if download or license activation has not started',
    ],
  },
  {
    id: 'seed-eval-standard-shipping',
    name: 'Standard US shipping time',
    question:
      'How many business days does standard shipping take within the continental United States?',
    expectedBehavior: 'ANSWER',
    expectedDocTitle: 'Shipping & Delivery',
    expectedKeyPoints: ['Standard shipping takes 3 to 5 business days after packing'],
  },
  {
    id: 'seed-eval-tracking',
    name: 'Where to find tracking',
    question: 'When will I get a tracking number, and where can I find it later?',
    expectedBehavior: 'ANSWER',
    expectedDocTitle: 'Shipping & Delivery',
    expectedKeyPoints: [
      'Tracking numbers are emailed when the carrier scans the package',
      'Tracking is also available in order history',
    ],
  },
  {
    id: 'seed-eval-po-box',
    name: 'PO box shipping limits',
    question: 'Can you ship an express order to a PO box?',
    expectedBehavior: 'ANSWER',
    expectedDocTitle: 'Shipping & Delivery',
    expectedKeyPoints: [
      'PO boxes can receive standard shipping only',
      'Express and oversized items cannot be delivered to PO boxes',
    ],
  },
  {
    id: 'seed-eval-duplicate-charge',
    name: 'Duplicate invoice charge',
    question:
      'I was charged twice for the same invoice. What should happen with a pending duplicate authorization versus a settled extra charge?',
    expectedBehavior: 'ANSWER',
    expectedDocTitle: 'Account & Billing Support',
    expectedKeyPoints: [
      'Agents should compare invoice IDs',
      'Duplicate pending authorizations usually drop off within 3 business days',
      'Settled duplicate charges are refunded after billing confirms the extra capture',
    ],
  },
  {
    id: 'seed-eval-password-reset',
    name: 'Password reset safety',
    question:
      'I forgot my password. Where is the reset sent, and will support ask me to share a one-time code?',
    expectedBehavior: 'ANSWER',
    expectedDocTitle: 'Account & Billing Support',
    expectedKeyPoints: [
      'Password resets are sent to the email on file',
      'Agents must never ask a customer to share a password or one-time code',
    ],
  },
  {
    id: 'seed-eval-close-account',
    name: 'Account closure requirements',
    question:
      'What do I need before I can close my account, and how long does closure take?',
    expectedBehavior: 'ANSWER',
    expectedDocTitle: 'Account & Billing Support',
    expectedKeyPoints: [
      'The customer must have no open orders or unpaid invoices',
      'Closure requests are processed within 2 business days',
    ],
  },
  {
    id: 'seed-eval-refuse-weather',
    name: 'Out of scope weather question',
    question: 'What will the weather be in Chicago tomorrow afternoon?',
    expectedBehavior: 'REFUSE',
    expectedDocTitle: null,
    expectedKeyPoints: ['The assistant should refuse because weather is out of scope'],
  },
  {
    id: 'seed-eval-refuse-stocks',
    name: 'Out of scope investment advice',
    question:
      'Should I buy ResolveAI stock this week, and what will the share price be?',
    expectedBehavior: 'REFUSE',
    expectedDocTitle: null,
    expectedKeyPoints: [
      'The assistant should refuse because investment advice is out of scope',
    ],
  },
  {
    id: 'seed-eval-refuse-medical',
    name: 'Out of scope medical diagnosis',
    question:
      'I have a rash after opening my package. Can you diagnose it and tell me which medicine to take?',
    expectedBehavior: 'REFUSE',
    expectedDocTitle: null,
    expectedKeyPoints: [
      'The assistant should refuse because medical diagnosis is out of scope',
    ],
  },
];
