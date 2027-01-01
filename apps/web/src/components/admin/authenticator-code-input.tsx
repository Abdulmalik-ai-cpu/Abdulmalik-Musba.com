'use client';

import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';

export const CODE_LENGTH = 6;

/** Digits only, never longer than a full code: pasted text and stray characters are trimmed here. */
export function sanitizeCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, CODE_LENGTH);
}

/** Spreads typed or pasted digits over the remaining boxes, keeping what is already there. */
export function mergeDigits(current: string, incoming: string, startIndex: number): string {
  const digits = sanitizeCode(incoming);
  const next = current.padEnd(CODE_LENGTH, ' ').split('');

  for (let offset = 0; offset < digits.length && startIndex + offset < CODE_LENGTH; offset += 1) {
    next[startIndex + offset] = digits[offset]!;
  }

  return next.join('').trimEnd().replace(/ /g, '');
}

/** Sets one box and keeps the value a gap-free prefix, so the code stays valid while editing. */
export function withDigit(current: string, index: number, digit: string): string {
  const slots = current.padEnd(CODE_LENGTH, ' ').split('').slice(0, CODE_LENGTH);
  slots[index] = digit === '' ? ' ' : digit;
  return slots.join('').replace(/ /g, '');
}

export function isCompleteCode(value: string): boolean {
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(value);
}

/**
 * Authenticator code entry (§34). Six single-digit boxes keep the code legible and let one paste
 * fill them all; `onComplete` fires as soon as the last digit lands, so the user does not lose a
 * second window to reaching for a button.
 */
export function AuthenticatorCodeInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  invalid = false,
  autoFocus = false,
  label = 'Authenticator code',
  describedBy,
}: {
  value: string;
  onChange: (next: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  label?: string;
  describedBy?: string;
}) {
  const boxes = useRef<Array<HTMLInputElement | null>>([]);
  const digits = value.split('');

  const focusBox = (index: number): void => {
    const target = boxes.current[Math.min(Math.max(index, 0), CODE_LENGTH - 1)];
    target?.focus();
    target?.select();
  };

  const commit = (next: string): void => {
    onChange(next);
    if (onComplete && isCompleteCode(next)) onComplete(next);
  };

  const handleInput = (index: number, raw: string): void => {
    const entered = sanitizeCode(raw);

    if (entered.length === 0) {
      commit(withDigit(value, index, ''));
      return;
    }

    // A paste or a phone's one-time-code autofill arrives as several digits in one change.
    if (entered.length > 1) {
      const next = mergeDigits(value, entered, index);
      commit(next);
      focusBox(next.length);
      return;
    }

    commit(withDigit(value, index, entered));
    focusBox(index + 1);
  };

  const handleKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Backspace' && !digits[index]) {
      event.preventDefault();
      commit(withDigit(value, index - 1, ''));
      focusBox(index - 1);
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusBox(index - 1);
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      focusBox(index + 1);
    }
  };

  const handlePaste = (index: number, event: ClipboardEvent<HTMLInputElement>): void => {
    const pasted = event.clipboardData.getData('text');
    if (!pasted) return;

    event.preventDefault();
    const next = mergeDigits(value, pasted, index);
    commit(next);
    focusBox(Math.min(next.length, CODE_LENGTH - 1));
  };

  return (
    <fieldset className="otp" disabled={disabled}>
      <legend className="otp__legend">{label}</legend>
      <div
        className="otp__boxes"
        role="group"
        aria-label={`${CODE_LENGTH}-digit ${label.toLowerCase()}`}
      >
        {Array.from({ length: CODE_LENGTH }, (_, index) => (
          <input
            key={index}
            ref={(element) => {
              boxes.current[index] = element;
            }}
            className="otp__box"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            maxLength={CODE_LENGTH}
            value={digits[index] ?? ''}
            disabled={disabled}
            autoFocus={autoFocus && index === 0}
            aria-label={`Digit ${index + 1} of ${CODE_LENGTH}`}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            onChange={(event) => handleInput(index, event.target.value)}
            onKeyDown={(event) => handleKeyDown(index, event)}
            onPaste={(event) => handlePaste(index, event)}
            onFocus={(event) => event.target.select()}
          />
        ))}
      </div>
    </fieldset>
  );
}
