import { describe, expect, it } from 'vitest';
import { DEMO_AGENT, DEMO_CUSTOMER } from './demo';

describe('demo accounts', () => {
  it('matches the seeded prisma emails and roles', () => {
    expect(DEMO_CUSTOMER.email).toBe('casey@resolveai.demo');
    expect(DEMO_AGENT.email).toBe('alex@resolveai.demo');
    expect(DEMO_CUSTOMER.role).toBe('CUSTOMER');
    expect(DEMO_AGENT.role).toBe('AGENT');
  });
});
