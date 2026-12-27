import { describe, expect, it } from 'vitest';
import { DEMO_AGENT, DEMO_CUSTOMER, DEMO_PASSWORD } from './demo';

describe('demo credentials', () => {
  it('matches the seeded prisma accounts', () => {
    expect(DEMO_PASSWORD).toBe('ResolveAI-demo-1');
    expect(DEMO_CUSTOMER.email).toBe('casey@resolveai.demo');
    expect(DEMO_AGENT.email).toBe('alex@resolveai.demo');
    expect(DEMO_CUSTOMER.password).toBe(DEMO_PASSWORD);
    expect(DEMO_AGENT.password).toBe(DEMO_PASSWORD);
  });
});
