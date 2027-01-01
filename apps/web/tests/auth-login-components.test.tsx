import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  AuthenticatorCodeInput,
  CODE_LENGTH,
  isCompleteCode,
  mergeDigits,
  sanitizeCode,
  withDigit,
} from '@/components/admin/authenticator-code-input';
import { PasswordField } from '@/components/admin/password-field';

const html = (node: React.ReactElement): string => renderToStaticMarkup(node);
// React writes camelCase props through as given; HTML attribute names are case-insensitive.
const lower = (markup: string): string => markup.toLowerCase();

describe('PasswordField (§34)', () => {
  it('masks the password and offers a labelled visibility toggle', () => {
    const markup = html(<PasswordField name="password" />);

    expect(markup).toContain('type="password"');
    expect(lower(markup)).toContain('autocomplete="current-password"');
    expect(markup).toContain('aria-label="Show password"');
    expect(markup).toContain('aria-pressed="false"');
    expect(markup).toContain('class="field__toggle"');
    // The toggle must never submit the form it sits in.
    expect(markup).toMatch(/<button[^>]*type="button"/);
    expect(markup).toContain('<svg');
  });

  it('keeps the label associated with the input', () => {
    const markup = html(<PasswordField name="password" label="Account password" />);

    const forId = markup.match(/<label for="([^"]+)"/)?.[1];
    expect(forId).toBeTruthy();
    expect(markup).toContain(`id="${forId}"`);
    expect(markup).toContain('Account password');
  });

  it('cannot be used while the form is submitting', () => {
    const markup = html(<PasswordField name="password" disabled />);

    expect(markup.match(/disabled=""/g)).toHaveLength(2);
  });
});

describe('AuthenticatorCodeInput (§34)', () => {
  const markup = html(
    <AuthenticatorCodeInput value="12" onChange={() => undefined} describedBy="hint" />,
  );

  it('renders one box per digit with numeric keyboards and autofill', () => {
    expect(markup.match(/class="otp__box"/g)).toHaveLength(CODE_LENGTH);
    expect(lower(markup).match(/inputmode="numeric"/g)).toHaveLength(CODE_LENGTH);
    expect(markup).toContain('pattern="[0-9]*"');
    expect(lower(markup)).toContain('autocomplete="one-time-code"');
  });

  it('labels every box for screen readers and exposes the value', () => {
    expect(markup).toContain('aria-label="Digit 1 of 6"');
    expect(markup).toContain('aria-label="Digit 6 of 6"');
    expect(markup).toContain('aria-describedby="hint"');
    expect(markup).toMatch(/value="1"/);
    expect(markup).toMatch(/value="2"/);
  });

  it('marks the group invalid when verification failed', () => {
    const invalid = html(<AuthenticatorCodeInput value="" onChange={() => undefined} invalid />);
    expect(invalid.match(/aria-invalid="true"/g)).toHaveLength(CODE_LENGTH);
  });
});

describe('code entry helpers', () => {
  it('keeps digits only and never exceeds the code length', () => {
    expect(sanitizeCode('12-34 56')).toBe('123456');
    expect(sanitizeCode('abcdef')).toBe('');
    expect(sanitizeCode('1234567')).toBe('123456');
  });

  it('spreads a pasted code from the box it was pasted into', () => {
    expect(mergeDigits('', '123456', 0)).toBe('123456');
    expect(mergeDigits('12', '3456', 2)).toBe('123456');
    expect(mergeDigits('123456', '99', 1)).toBe('199456');
  });

  it('keeps the value a gap-free prefix while a box is corrected', () => {
    expect(withDigit('1234', 5, '5')).toBe('12345');
    expect(withDigit('123456', 2, '')).toBe('12456');
  });

  it('reports completion only for six digits', () => {
    expect(isCompleteCode('123456')).toBe(true);
    expect(isCompleteCode('12345')).toBe(false);
    expect(isCompleteCode('12345a')).toBe(false);
  });
});
