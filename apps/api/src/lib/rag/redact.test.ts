import { describe, expect, it } from 'vitest';
import { redactPersonalDetails } from './redact.js';

describe('redactPersonalDetails', () => {
  it('redacts emails, US phones, and order ids', () => {
    expect(
      redactPersonalDetails(
        'Email casey@example.com or call 415-555-0199 about order #AB-20481.',
      ),
    ).toBe(
      'Email [redacted email] or call [redacted phone] about [redacted order].',
    );
  });

  it('redacts Nepali mobile numbers with and without +977', () => {
    expect(redactPersonalDetails('Call me at 9812345678')).toBe(
      'Call me at [redacted phone]',
    );
    expect(redactPersonalDetails('Call +977 9812345678')).toBe(
      'Call [redacted phone]',
    );
    expect(redactPersonalDetails('Call +977-98-12345678')).toBe(
      'Call [redacted phone]',
    );
    expect(redactPersonalDetails('Call 98 1234 5678')).toBe(
      'Call [redacted phone]',
    );
    expect(redactPersonalDetails('reach me on +9779812345678')).toBe(
      'reach me on [redacted phone]',
    );
  });

  it('redacts card-like numbers without leaving digits behind', () => {
    expect(redactPersonalDetails('Card 4111111111111111')).toBe(
      'Card [redacted card]',
    );
    expect(redactPersonalDetails('Card 4111 1111 1111 1111')).toBe(
      'Card [redacted card]',
    );
    expect(redactPersonalDetails('Card 4111-1111-1111-1111')).toBe(
      'Card [redacted card]',
    );
    expect(redactPersonalDetails('Amex 378282246310005')).toBe(
      'Amex [redacted card]',
    );
    expect(redactPersonalDetails('card 4111.1111.1111.1111')).toBe(
      'card [redacted card]',
    );
  });

  it('leaves ordinary policy numbers alone', () => {
    expect(redactPersonalDetails('Refunds are available within 14 days.')).toBe(
      'Refunds are available within 14 days.',
    );
  });
});
