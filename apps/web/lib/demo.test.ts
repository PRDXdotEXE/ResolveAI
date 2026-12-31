import { describe, expect, it } from 'vitest';
import {
  DEMO_AGENT,
  DEMO_CUSTOMER,
  demoSwitchTarget,
  isDemoAccount,
} from './demo';
import {
  demoSwitchHref,
  readConversationParam,
  withConversationParam,
} from './conversation-route';

describe('demo accounts', () => {
  it('matches the seeded prisma emails and roles', () => {
    expect(DEMO_CUSTOMER.email).toBe('casey@resolveai.demo');
    expect(DEMO_AGENT.email).toBe('alex@resolveai.demo');
    expect(DEMO_CUSTOMER.role).toBe('CUSTOMER');
    expect(DEMO_AGENT.role).toBe('AGENT');
  });

  it('shows the role switch only for the seeded demo accounts', () => {
    expect(isDemoAccount({ email: DEMO_CUSTOMER.email })).toBe(true);
    expect(isDemoAccount({ email: DEMO_AGENT.email })).toBe(true);
    expect(isDemoAccount({ email: 'casey@example.com' })).toBe(false);
    expect(demoSwitchTarget('CUSTOMER')).toBe('AGENT');
    expect(demoSwitchTarget('AGENT')).toBe('CUSTOMER');
  });

  it('keeps the current conversation on the destination demo route', () => {
    expect(readConversationParam('?conversation=c1&queue=all')).toBe('c1');
    expect(withConversationParam('/inbox', 'c1', 'queue=all')).toBe(
      '/inbox?queue=all&conversation=c1',
    );
    expect(demoSwitchHref('CUSTOMER', 'c1')).toBe('/chat?conversation=c1');
    expect(demoSwitchHref('AGENT', null)).toBe('/inbox');
  });
});
