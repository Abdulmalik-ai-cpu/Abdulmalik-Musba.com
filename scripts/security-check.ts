#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Repository security gate (§63). It fails on committed credentials and tracked environment
 * files; the dependency audit is a separate, explicit step because an upstream advisory may need
 * an owner decision rather than a silent rewrite of the lockfile.
 */
const SECRET_PATTERNS: { name: string; pattern: RegExp }[] = [
  { name: 'private key', pattern: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/ },
  { name: 'GitHub token', pattern: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
  { name: 'GitHub fine-grained token', pattern: /\bgithub_pat_[A-Za-z0-9_]{30,}\b/ },
  { name: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'OpenAI-style key', pattern: /\bsk-[A-Za-z0-9]{24,}\b/ },
  { name: 'Resend key', pattern: /\bre_[A-Za-z0-9]{24,}\b/ },
];

const TEXT_EXTENSIONS = new Set([
  '',
  '.css',
  '.env',
  '.example',
  '.html',
  '.js',
  '.json',
  '.md',
  '.mjs',
  '.sql',
  '.svg',
  '.ts',
  '.tsx',
  '.txt',
  '.yml',
  '.yaml',
]);

const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  {
    encoding: 'utf8',
  },
)
  .split('\0')
  .filter(Boolean)
  .filter((file) => TEXT_EXTENSIONS.has(path.extname(file)))
  .filter((file) => !file.startsWith('node_modules/'));

const findings: string[] = [];

for (const file of files) {
  if (path.basename(file).startsWith('.env') && !file.endsWith('.env.example')) {
    findings.push(`${file}: tracked environment file`);
  }

  const content = readFileSync(file, 'utf8');
  const lines = content.split('\n');
  for (const [index, line] of lines.entries()) {
    for (const rule of SECRET_PATTERNS) {
      if (rule.pattern.test(line)) {
        findings.push(`${file}:${index + 1}: possible ${rule.name}`);
      }
    }
  }
}

if (findings.length > 0) {
  console.error('Security check failed:');
  for (const finding of findings) console.error(`- ${finding}`);
  process.exit(1);
}

console.log(
  `Security check passed: ${files.length} repository text files scanned for credentials.`,
);
