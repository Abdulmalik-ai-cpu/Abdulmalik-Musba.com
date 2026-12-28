/**
 * Upload policy (§37). An upload is untrusted input: the name, the declared type, the extension,
 * the size and the actual bytes must all agree before anything is written.
 */
export const uploadKindValues = ['IMAGE', 'DOCUMENT'] as const;
export type UploadKind = (typeof uploadKindValues)[number];

export interface UploadPolicy {
  kind: UploadKind;
  maxBytes: number;
  mimeTypes: readonly string[];
}

export const UPLOAD_POLICIES: Record<UploadKind, UploadPolicy> = {
  IMAGE: {
    kind: 'IMAGE',
    maxBytes: 10 * 1024 * 1024,
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
  },
  DOCUMENT: {
    kind: 'DOCUMENT',
    maxBytes: 25 * 1024 * 1024,
    mimeTypes: ['application/pdf'],
  },
};

const MIME_EXTENSIONS: Record<string, readonly string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'image/avif': ['.avif'],
  'application/pdf': ['.pdf'],
};

export type UploadRejectionCode =
  | 'empty_file'
  | 'size_exceeded'
  | 'unsupported_type'
  | 'invalid_filename'
  | 'extension_mismatch'
  | 'content_mismatch'
  | 'content_missing';

export interface UploadCandidate {
  fileName: string;
  declaredMimeType: string;
  byteSize: number;
  /** The first bytes of the file. Validation refuses to run without them. */
  content?: Uint8Array;
}

export type UploadValidation =
  | { ok: true; kind: UploadKind; mimeType: string; fileName: string; byteSize: number }
  | { ok: false; code: UploadRejectionCode; reason: string };

const MAX_FILE_NAME_LENGTH = 120;
const RESERVED_NAMES = new Set(['', '.', '..']);

const isControlCharacter = (character: string): boolean => {
  const code = character.codePointAt(0) ?? 0;
  return code < 32 || code === 127;
};

/** Reduces an untrusted name to safe characters, keeping the extension. */
export function sanitizeFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? '';
  const printable = Array.from(base.normalize('NFKC'))
    .filter((character) => !isControlCharacter(character))
    .join('');
  const cleaned = printable
    .replace(/[^A-Za-z0-9._ -]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .replace(/^[.\-\s]+/, '');

  if (cleaned.length === 0 || RESERVED_NAMES.has(cleaned)) return '';
  return cleaned.length > MAX_FILE_NAME_LENGTH ? cleaned.slice(-MAX_FILE_NAME_LENGTH) : cleaned;
}

function extensionOf(fileName: string): string {
  const index = fileName.lastIndexOf('.');
  return index === -1 ? '' : fileName.slice(index).toLowerCase();
}

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  if (bytes.length < signature.length) return false;
  return signature.every((value, index) => bytes[index] === value);
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  return Buffer.from(bytes.subarray(offset, offset + length)).toString('latin1');
}

/** Detects the real type from magic bytes. Returns null for anything not deliberately allowed. */
export function detectFileSignature(bytes: Uint8Array): string | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WEBP') return 'image/webp';
  if (asciiAt(bytes, 4, 4) === 'ftyp' && ['avif', 'avis'].includes(asciiAt(bytes, 8, 4))) {
    return 'image/avif';
  }
  if (asciiAt(bytes, 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

export function validateUpload(
  candidate: UploadCandidate,
  kind: UploadKind = 'IMAGE',
): UploadValidation {
  const policy = UPLOAD_POLICIES[kind];
  const mimeType = candidate.declaredMimeType.trim().toLowerCase();

  if (!Number.isFinite(candidate.byteSize) || candidate.byteSize <= 0) {
    return { ok: false, code: 'empty_file', reason: 'The file is empty.' };
  }
  if (candidate.byteSize > policy.maxBytes) {
    return {
      ok: false,
      code: 'size_exceeded',
      reason: `The file exceeds the ${Math.round(policy.maxBytes / (1024 * 1024))} MB limit.`,
    };
  }

  const fileName = sanitizeFileName(candidate.fileName);
  if (!fileName) {
    return { ok: false, code: 'invalid_filename', reason: 'The file name is not usable.' };
  }

  if (!policy.mimeTypes.includes(mimeType)) {
    return {
      ok: false,
      code: 'unsupported_type',
      reason: `${mimeType || 'Unknown type'} is not accepted for ${kind.toLowerCase()} uploads.`,
    };
  }

  const allowedExtensions = MIME_EXTENSIONS[mimeType] ?? [];
  if (!allowedExtensions.includes(extensionOf(fileName))) {
    return {
      ok: false,
      code: 'extension_mismatch',
      reason: `The extension does not match ${mimeType}.`,
    };
  }

  if (!candidate.content || candidate.content.length === 0) {
    return { ok: false, code: 'content_missing', reason: 'The file content was not supplied.' };
  }

  const detected = detectFileSignature(candidate.content);
  if (detected !== mimeType) {
    return {
      ok: false,
      code: 'content_mismatch',
      reason: 'The file content does not match its declared type.',
    };
  }

  return { ok: true, kind, mimeType, fileName, byteSize: candidate.byteSize };
}
