import { createSupabaseAdminUser, generateAdminPassword } from '@portfolio/security';
import { createSupabaseAuthContext, parseArgs, readStdin, requireFlag } from './auth-cli';

const args = parseArgs(process.argv.slice(2));
const email = requireFlag(args, 'email');
const suppliedPassword = args.switches.has('password-stdin');
const password = suppliedPassword ? await readStdin() : generateAdminPassword();

const provider = createSupabaseAuthContext();

try {
  const created = await createSupabaseAdminUser(provider, { email, password });

  console.log(`Created Supabase Auth user ${created.email}.`);
  console.log(`Auth user UUID: ${created.authUserId}`);

  if (!suppliedPassword) {
    console.log('');
    console.log('Password (shown once, store it in your password manager):');
    console.log(`  ${password}`);
  } else {
    console.log('Password accepted from standard input.');
  }

  console.log('');
  console.log('Role provisioning is NOT complete yet.');
  console.log('Run the following statement in the Supabase SQL Editor:');
  console.log('');
  console.log(created.sql);
  console.log('After it succeeds, verify that the result row shows role SUPER_ADMIN.');
  console.log('Keep the UUID above: it is the recovery handle if provisioning fails.');
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
