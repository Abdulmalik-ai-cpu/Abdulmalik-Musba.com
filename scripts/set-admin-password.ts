import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { compare, hash } from 'bcryptjs';

const prisma = new PrismaClient();

const BCRYPT_ROUNDS = 12;
// Mirrors loginSchema / changePasswordSchema in packages/validation.
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 200;

const HELP = `
Set the Super Admin password directly in the database.

Usage:
  set "NEW_ADMIN_PASSWORD=your-strong-password"    (Windows)
  export NEW_ADMIN_PASSWORD=your-strong-password   (POSIX)
  pnpm db:password [--revoke-sessions]

Options:
  --revoke-sessions   Also delete every active AuthSession, signing out all clients.

The password is hashed with bcrypt (cost ${BCRYPT_ROUNDS}) and never printed or stored in plaintext.
`.trim();

function readPassword(): string {
  const positional = process.argv.slice(2).find((arg) => !arg.startsWith('-'));
  const password = process.env.NEW_ADMIN_PASSWORD ?? positional;

  if (!password) {
    throw new Error(
      [
        'NEW_ADMIN_PASSWORD is required.',
        'Windows (Anaconda Prompt):  set "NEW_ADMIN_PASSWORD=your-strong-password"',
        'POSIX:                      export NEW_ADMIN_PASSWORD=your-strong-password',
      ].join('\n'),
    );
  }
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    throw new Error(
      `Password must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters (login schema). Nothing was changed.`,
    );
  }
  return password;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(HELP);
    return;
  }
  const revokeSessions = argv.includes('--revoke-sessions');
  const password = readPassword();

  // Verify the connection before touching anything; a bad URL should fail loudly.
  const [{ database }] = await prisma.$queryRaw<{ database: string }[]>`
    SELECT current_database() AS database
  `;

  const superAdmin = await prisma.adminUser.findFirst({
    where: { role: 'SUPER_ADMIN' },
    orderBy: { createdAt: 'asc' },
  });
  if (!superAdmin) {
    throw new Error(
      `No SUPER_ADMIN found in ${database}. Run \`ADMIN_PASSWORD=... pnpm db:seed\` first.`,
    );
  }

  const passwordHash = await hash(password, BCRYPT_ROUNDS);
  if (!(await compare(password, passwordHash))) {
    throw new Error('Password hashing self-check failed. Nothing was changed.');
  }

  await prisma.$transaction(async (tx) => {
    await tx.adminUser.update({
      where: { id: superAdmin.id },
      data: {
        passwordHash,
        isActive: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    if (revokeSessions) {
      await tx.authSession.deleteMany({ where: { adminUserId: superAdmin.id } });
    }
  });

  console.log(`[ok] Password updated for ${superAdmin.email} (${superAdmin.role}) in ${database}.`);
  console.log('[ok] Account reactivated; failed-login counter and lockout cleared.');
  if (revokeSessions) {
    console.log('[ok] All active sessions revoked.');
  } else {
    console.log(
      '[info] Existing sessions stay valid until they expire (use --revoke-sessions to end them).',
    );
  }
}

main()
  .catch((error) => {
    console.error(`\n[error] ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
