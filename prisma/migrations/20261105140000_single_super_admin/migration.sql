-- §6 Single Super Admin Principle.
-- Exactly one SUPER_ADMIN may exist at any time. A partial unique index on the
-- role column enforces this in the database itself, so no application code path
-- can create a second one even by mistake.
-- IF NOT EXISTS keeps the migration safe to re-apply; the index itself still
-- fails loudly if a second SUPER_ADMIN row already exists.
CREATE UNIQUE INDEX IF NOT EXISTS "AdminUser_single_super_admin_key"
  ON "AdminUser" ("role")
  WHERE "role" = 'SUPER_ADMIN';
