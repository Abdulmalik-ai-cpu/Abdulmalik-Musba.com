import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

// `pnpm db:seed -- --reset` wipes every table first, giving a deterministic
// rebuild of the system configuration plus a freshly generated admin password.
const RESET = process.argv.includes('--reset');

const DEFAULT_NAV_ITEMS = [
  { label: 'Home', href: '/', order: 0 },
  { label: 'About', href: '/about', order: 1 },
  { label: 'Education', href: '/education', order: 2 },
  { label: 'Experience', href: '/experience', order: 3 },
  { label: 'Research', href: '/research', order: 4 },
  { label: 'Projects', href: '/projects', order: 5 },
  { label: 'Publications', href: '/publications', order: 6 },
  { label: 'Skills', href: '/skills', order: 7 },
  { label: 'Achievements', href: '/achievements', order: 8 },
  { label: 'Articles', href: '/articles', order: 9 },
  { label: 'Contact', href: '/contact', order: 10 },
];

/**
 * Generate a strong random password that satisfies the login schema
 * (min 8 chars) and common password policies.
 */
function generatePassword(length = 24): string {
  const alphabet =
    'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+?';
  let password = '';
  const bytes = randomBytes(length);
  for (let i = 0; i < length; i++) {
    password += alphabet[bytes[i] % alphabet.length];
  }
  return password;
}

/**
 * Empty every table in the public schema except Prisma's migration history.
 * TRUNCATE ... CASCADE resolves the foreign-key graph in one statement, so the
 * table order does not matter.
 */
async function truncateAll(): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  `;
  if (tables.length === 0) {
    return;
  }
  const list = tables
    .map(({ tablename }) => `"public"."${tablename.replace(/"/g, '""')}"`)
    .join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
  console.log(`Reset: truncated ${tables.length} tables.`);
}

/**
 * Seed script — only system configuration and taxonomy defaults.
 * Per the master prompt (§140.39), never seed fake professional history into production.
 * The Super Admin must populate real identity/portfolio content through the Admin Portal.
 *
 * Re-runnable by design: every step inserts only what is missing, so running it
 * any number of times converges on the same state and never duplicates rows.
 */
async function main() {
  if (RESET) {
    await truncateAll();
  }

  // Bootstrap default site settings.
  const existing = await prisma.siteSetting.findUnique({ where: { id: 'default' } });
  if (!existing) {
    await prisma.siteSetting.create({
      data: {
        id: 'default',
        siteName: 'Abdulmalik Musba',
        tagline: 'Personal Portfolio & Digital Legacy Platform',
        footerText: '© {year} Abdulmalik Musba. Built for a lifetime of work.',
        theme: 'dark',
      },
    });
    console.log('Seeded default SiteSetting');
  }

  // Bootstrap default SEO configuration.
  const seo = await prisma.seoConfig.findUnique({ where: { id: 'default' } });
  if (!seo) {
    await prisma.seoConfig.create({
      data: {
        id: 'default',
        siteTitle: 'Abdulmalik Musba — Personal Portfolio',
        description: 'Personal portfolio, research, projects, publications, and writing by Abdulmalik Musba.',
        keywords: ['portfolio', 'research', 'engineering', 'writing'],
      },
    });
    console.log('Seeded default SeoConfig');
  }

  // Bootstrap default navigation (mirrors the public-site information architecture).
  // Only missing hrefs are added; existing rows keep the label/order/visibility
  // the Super Admin set, so re-running never duplicates or rewrites navigation.
  const existingHrefs = new Set(
    (await prisma.navItem.findMany({ select: { href: true } })).map((item) => item.href),
  );
  const missingNavItems = DEFAULT_NAV_ITEMS.filter((item) => !existingHrefs.has(item.href));
  if (missingNavItems.length > 0) {
    await prisma.navItem.createMany({ data: missingNavItems });
    console.log(`Seeded ${missingNavItems.length} default navigation item(s)`);
  }

  // Social links are deliberately NOT seeded: §80 and §81 forbid inventing the
  // owner's profiles. They are added through the Super Admin portal.

  // Bootstrap the super admin account with genuine login credentials.
  //
  // Recommended practice: the password is hashed with bcrypt and stored only as
  // a hash — never in plaintext. Credentials are configurable via ADMIN_EMAIL /
  // ADMIN_PASSWORD so a real deployment can provision its own secret without
  // editing source, and a strong random password is generated as a safe default.
  // The seed prints the generated credentials once; set ADMIN_EMAIL / ADMIN_PASSWORD
  // explicitly (or rotate the password after first login) in production.
  const adminEmail = (process.env.ADMIN_EMAIL ?? 'admin@abdulmalik-musba.com').toLowerCase().trim();
  const generatedPassword = process.env.ADMIN_PASSWORD ?? generatePassword();
  const passwordHash = await hash(generatedPassword, 12);

  // §6 — exactly one Super Admin, ever. The lookup is by role, not by email, so
  // changing ADMIN_EMAIL reconciles the existing account instead of creating a
  // second one.
  const existingSuperAdmin = await prisma.adminUser.findFirst({
    where: { role: 'SUPER_ADMIN' },
    orderBy: { createdAt: 'asc' },
  });

  if (!existingSuperAdmin) {
    await prisma.adminUser.create({
      data: {
        email: adminEmail,
        name: 'Admin',
        role: 'SUPER_ADMIN',
        passwordHash,
      },
    });
    console.log(`Seeded super admin (${adminEmail}).`);
    console.log(`  Password: ${process.env.ADMIN_PASSWORD ? '(set via ADMIN_PASSWORD)' : generatedPassword}`);
    console.log('  Change it after first login via the change-password endpoint.');
  } else if (existingSuperAdmin.email !== adminEmail) {
    // Reconcile the single account's email rather than creating a duplicate —
    // unless another admin account already owns that address.
    const emailTaken = await prisma.adminUser.findUnique({ where: { email: adminEmail } });
    if (emailTaken) {
      console.warn(
        `Skipped the super admin email update: ${adminEmail} belongs to another admin account (${emailTaken.role}).`,
      );
    } else {
      await prisma.adminUser.update({
        where: { id: existingSuperAdmin.id },
        data: { email: adminEmail },
      });
      console.log(`Updated the super admin email to ${adminEmail} (a single Super Admin is enforced).`);
    }
  } else if (!existingSuperAdmin.passwordHash) {
    // Upgrade path: previous bootstrap accounts had no hash and relied on the
    // JWT-secret fallback. Ensure a real bcrypt hash is set.
    await prisma.adminUser.update({
      where: { id: existingSuperAdmin.id },
      data: { passwordHash },
    });
    console.log(`Set a genuine password hash for existing admin (${adminEmail}).`);
    console.log(`  Password: ${process.env.ADMIN_PASSWORD ? '(set via ADMIN_PASSWORD)' : generatedPassword}`);
    console.log('  Change it after first login via the change-password endpoint.');
  } else {
    console.log('Super admin already present — left unchanged.');
  }

  // Fail loudly rather than silently leaving an ambiguous authority model.
  const superAdminCount = await prisma.adminUser.count({ where: { role: 'SUPER_ADMIN' } });
  if (superAdminCount > 1) {
    throw new Error(
      `Invariant violated: ${superAdminCount} SUPER_ADMIN accounts exist. Exactly one is permitted (§6).`,
    );
  }

  console.log('Seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
