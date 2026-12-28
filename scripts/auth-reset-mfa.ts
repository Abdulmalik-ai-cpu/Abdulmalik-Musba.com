import { resetMfaForUser } from '@portfolio/security';
import { createCliContext, parseArgs, requireFlag } from './auth-cli';

const args = parseArgs(process.argv.slice(2));
const email = requireFlag(args, 'email');
const { pool, options } = createCliContext();

try {
  const cleared = await resetMfaForUser(options, { email });

  if (!cleared) {
    console.error(`No administrator account exists for ${email}.`);
    process.exitCode = 1;
  } else {
    console.log(`Second factor cleared for ${email}. Every session was revoked; sign in again.`);
    console.log('Enrol a new authenticator at /admin/security once you are signed in.');
  }
} finally {
  await pool.end();
}
