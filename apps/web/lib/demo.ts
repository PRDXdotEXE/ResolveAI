export const DEMO_CUSTOMER = {
  email: 'casey@resolveai.demo',
  name: 'Casey Customer',
  role: 'CUSTOMER' as const,
};

export const DEMO_AGENT = {
  email: 'alex@resolveai.demo',
  name: 'Alex Agent',
  role: 'AGENT' as const,
};

export function isDemoAccount(
  user: { email: string } | null | undefined,
): boolean {
  return (
    user?.email === DEMO_CUSTOMER.email || user?.email === DEMO_AGENT.email
  );
}

export function demoSwitchTarget(
  role: string | undefined,
): 'CUSTOMER' | 'AGENT' | null {
  if (role === 'CUSTOMER') {
    return 'AGENT';
  }
  if (role === 'AGENT' || role === 'ADMIN') {
    return 'CUSTOMER';
  }
  return null;
}
