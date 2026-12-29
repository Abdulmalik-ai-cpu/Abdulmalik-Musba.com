import { describe, expect, it } from 'vitest';
import {
  analyticsEventSchema,
  contactListQuerySchema,
  contactStatusUpdateSchema,
  contactSubmissionSchema,
  integrationKindSchema,
  integrationToggleSchema,
} from '../src';

const submission = {
  name: 'Ada Lovelace',
  email: 'Ada@Example.COM',
  subject: 'A question',
  message: 'This message is long enough to pass the minimum length rule.',
};

describe('contactSubmissionSchema (§43)', () => {
  it('normalises the email address and accepts a bounded message', () => {
    const parsed = contactSubmissionSchema.parse(submission);
    expect(parsed.email).toBe('ada@example.com');
    expect(parsed.name).toBe('Ada Lovelace');
  });

  it('rejects a message shorter than the minimum', () => {
    expect(contactSubmissionSchema.safeParse({ ...submission, message: 'Too short' }).success).toBe(
      false,
    );
  });

  it('rejects a malformed email address', () => {
    expect(
      contactSubmissionSchema.safeParse({ ...submission, email: 'not-an-address' }).success,
    ).toBe(false);
  });

  it('rejects a protocol-relative source path', () => {
    expect(
      contactSubmissionSchema.safeParse({ ...submission, sourcePath: '//evil.example' }).success,
    ).toBe(false);
  });
});

describe('contact inbox schemas', () => {
  it('accepts only known statuses', () => {
    expect(contactStatusUpdateSchema.safeParse({ status: 'RESPONDED' }).success).toBe(true);
    expect(contactStatusUpdateSchema.safeParse({ status: 'DONE' }).success).toBe(false);
  });

  it('defaults the list page to one', () => {
    expect(contactListQuerySchema.parse({}).page).toBe(1);
  });
});

describe('analyticsEventSchema (§42)', () => {
  it('accepts a pathname', () => {
    expect(analyticsEventSchema.safeParse({ path: '/projects/example' }).success).toBe(true);
  });

  it('rejects query strings, fragments and absolute URLs', () => {
    for (const path of ['/search?q=secret', '/#top', 'https://example.com/x', '//example.com']) {
      expect(analyticsEventSchema.safeParse({ path }).success, path).toBe(false);
    }
  });
});

describe('integration schemas', () => {
  it('accepts only built adapter kinds', () => {
    expect(integrationKindSchema.safeParse('EMAIL').success).toBe(true);
    expect(integrationKindSchema.safeParse('AI').success).toBe(false);
  });

  it('requires an explicit enabled flag', () => {
    expect(integrationToggleSchema.safeParse({ isEnabled: true }).success).toBe(true);
    expect(integrationToggleSchema.safeParse({ isEnabled: 'yes' }).success).toBe(false);
  });
});
