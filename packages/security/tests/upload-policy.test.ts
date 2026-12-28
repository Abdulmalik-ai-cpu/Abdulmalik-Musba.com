import { describe, expect, it } from 'vitest';
import { DEFAULT_THROTTLE_POLICY } from '../src/constants';
import { evaluateThrottle } from '../src/auth/throttle';
import { detectFileSignature, sanitizeFileName, validateUpload } from '../src/uploads';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);

describe('upload policy', () => {
  it('accepts a real PNG with a matching name and size', () => {
    expect(
      validateUpload({
        fileName: 'portrait.png',
        declaredMimeType: 'image/png',
        byteSize: PNG.length,
        content: PNG,
      }),
    ).toEqual({
      ok: true,
      kind: 'IMAGE',
      mimeType: 'image/png',
      fileName: 'portrait.png',
      byteSize: PNG.length,
    });
  });

  it('accepts a PDF as a document and a WebP as an image', () => {
    expect(
      validateUpload(
        {
          fileName: 'cv.pdf',
          declaredMimeType: 'application/pdf',
          byteSize: PDF.length,
          content: PDF,
        },
        'DOCUMENT',
      ).ok,
    ).toBe(true);
    expect(
      validateUpload({
        fileName: 'cover.webp',
        declaredMimeType: 'image/webp',
        byteSize: WEBP.length,
        content: WEBP,
      }).ok,
    ).toBe(true);
  });

  it('rejects a file whose bytes contradict its declared type', () => {
    const result = validateUpload({
      fileName: 'payload.png',
      declaredMimeType: 'image/png',
      byteSize: JPEG.length,
      content: JPEG,
    });
    expect(result).toMatchObject({ ok: false, code: 'content_mismatch' });
  });

  it('rejects active content disguised as an image', () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
    expect(
      validateUpload({
        fileName: 'logo.svg',
        declaredMimeType: 'image/svg+xml',
        byteSize: svg.length,
        content: svg,
      }),
    ).toMatchObject({ ok: false, code: 'unsupported_type' });
    expect(
      validateUpload({
        fileName: 'logo.png',
        declaredMimeType: 'image/png',
        byteSize: svg.length,
        content: svg,
      }),
    ).toMatchObject({ ok: false, code: 'content_mismatch' });
  });

  it('rejects an extension that does not match the declared type', () => {
    expect(
      validateUpload({
        fileName: 'photo.png',
        declaredMimeType: 'image/jpeg',
        byteSize: JPEG.length,
        content: JPEG,
      }),
    ).toMatchObject({ ok: false, code: 'extension_mismatch' });
  });

  it('rejects oversize, empty and contentless uploads', () => {
    expect(
      validateUpload({
        fileName: 'big.png',
        declaredMimeType: 'image/png',
        byteSize: 11 * 1024 * 1024,
        content: PNG,
      }),
    ).toMatchObject({ ok: false, code: 'size_exceeded' });
    expect(
      validateUpload({
        fileName: 'empty.png',
        declaredMimeType: 'image/png',
        byteSize: 0,
        content: PNG,
      }),
    ).toMatchObject({ ok: false, code: 'empty_file' });
    expect(
      validateUpload({ fileName: 'nope.png', declaredMimeType: 'image/png', byteSize: PNG.length }),
    ).toMatchObject({ ok: false, code: 'content_missing' });
  });

  it('sanitizes traversal and control characters in names', () => {
    expect(sanitizeFileName('../../etc/passwd.png')).toBe('passwd.png');
    expect(sanitizeFileName('..\\..\\windows\\evil.png')).toBe('evil.png');
    expect(sanitizeFileName('a\u0000b\n.png')).toBe('ab.png');
    expect(sanitizeFileName('...')).toBe('');
    expect(
      validateUpload({
        fileName: '..',
        declaredMimeType: 'image/png',
        byteSize: PNG.length,
        content: PNG,
      }),
    ).toMatchObject({ ok: false, code: 'invalid_filename' });
  });

  it('detects only the allowed signatures', () => {
    expect(detectFileSignature(PNG)).toBe('image/png');
    expect(detectFileSignature(JPEG)).toBe('image/jpeg');
    expect(detectFileSignature(PDF)).toBe('application/pdf');
    expect(detectFileSignature(WEBP)).toBe('image/webp');
    expect(detectFileSignature(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});

describe('login throttle', () => {
  const now = new Date('2026-12-27T10:00:00Z');

  it('allows a fresh attempt', () => {
    expect(
      evaluateThrottle({ emailFailures: 0, ipFailures: 0 }, DEFAULT_THROTTLE_POLICY, now),
    ).toEqual({
      allowed: true,
    });
  });

  it('blocks an address after the configured failures', () => {
    expect(
      evaluateThrottle(
        { emailFailures: DEFAULT_THROTTLE_POLICY.maxFailuresPerEmail, ipFailures: 1 },
        DEFAULT_THROTTLE_POLICY,
        now,
      ),
    ).toEqual({
      allowed: false,
      reason: 'email',
      retryAfterSeconds: DEFAULT_THROTTLE_POLICY.windowMinutes * 60,
    });
  });

  it('blocks a noisy source address', () => {
    expect(
      evaluateThrottle(
        { emailFailures: 0, ipFailures: DEFAULT_THROTTLE_POLICY.maxFailuresPerIp },
        DEFAULT_THROTTLE_POLICY,
        now,
      ),
    ).toMatchObject({ allowed: false, reason: 'ip' });
  });

  it('reports the remaining lock time', () => {
    const decision = evaluateThrottle(
      { emailFailures: 0, ipFailures: 0, lockedUntil: new Date('2026-12-27T10:05:00Z') },
      DEFAULT_THROTTLE_POLICY,
      now,
    );
    expect(decision).toEqual({ allowed: false, reason: 'locked', retryAfterSeconds: 300 });
  });
});
