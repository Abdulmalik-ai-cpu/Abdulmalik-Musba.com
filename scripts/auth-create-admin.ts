import { createSuperAdmin } from '@portfolio/security';
import { createCliContext, generatePassword, parseArgs, readStdin, requireFlag } from './auth-cli';

const args = parseArgs(process.argv.slice(2));
const email = requireFlag(args, 'email');
const password = args.switches.has('password-stdin') ? await readStdin() : generatePassword();
const generated = !args.switches.has('password-stdin');

const { pool, options } = createCliContext();

try {
  const user = await createSuperAdmin(options, { email, password });
  console.log(`Created administrator ${user.email} (${user.id}).`);

  if (generated) {
    console.log('');
    console.log('Password (shown once, store it in your password manager):');
    console.log(`  ${password}`);
    console.log('');
    console.log('Change it after the first sign-in and enrol a second factor at /admin/security.');
  } else {
    console.log('Password accepted from standard input.');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await pool.end();
}
