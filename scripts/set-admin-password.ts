import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

/**
 * Set the Super Admin password directly in the database.
 *
 * Use this when the operator cannot use POST /auth/change-password because the
 * current password is unknown. It does not touch content or sessions: only the
 * password hash and the login lockout counters change.
 *
 *   set NEW_ADMIN_PASSWORD=...
 *   pnpm db:password
 */
async function main() {
  const password = process.env.NEW_ADMIN_PASSWORD ?? process.argv[2];

  if (!password) {
    throw new Error('Set NEW_ADMIN_PASSWORD (or pass the password as an argument).');
  }
  if (password.length < 8 || password.length > 200) {
    throw new Error('Password must be between 8 and 200 characters (login schema).');
  }

  const superAdmin = await prisma.adminUser.findFirst({
    where: { role: 'SUPER_ADMIN' },
    orderBy: { createdAt: 'asc' },
  });

  if (!superAdmin) {
    throw new Error('No SUPER_ADMIN account exists. Run `pnpm db:seed` first.');
  }

  await prisma.adminUser.update({
    where: { id: superAdmin.id },
    data: {
      passwordHash: await hash(password, 12),
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });

  console.log(`Password updated for ${superAdmin.email} (${superAdmin.role}).`);
  console.log('Existing sessions stay valid until they expire; sign in again with the new password.');
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
