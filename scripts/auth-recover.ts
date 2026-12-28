import { issueRecoveryToken } from '@portfolio/security';
import { createCliContext, parseArgs, requireFlag } from './auth-cli';

const args = parseArgs(process.argv.slice(2));
const email = requireFlag(args, 'email');
const { pool, options } = createCliContext();

try {
  const issued = await issueRecoveryToken(options, { email });

  if (!issued) {
    console.error(`No administrator account exists for ${email}.`);
    process.exitCode = 1;
  } else {
    console.log(
      `Recovery token for ${issued.email}, valid until ${issued.expiresAt.toISOString()}:`,
    );
    console.log('');
    console.log(`  ${issued.token}`);
    console.log('');
    console.log('Enter it at /admin/recover. It works once and is recorded in the audit log.');
  }
} finally {
  await pool.end();
}
