import { z } from 'zod';

/** Request payloads for the admin API. Every field is bounded before it reaches the service. */
export const loginSchema = z.object({
  email: z.string().trim().min(3).max(320),
  password: z.string().min(1).max(200),
});

export const mfaChallengeSchema = z.object({
  challengeToken: z.string().min(20).max(200),
  code: z.string().regex(/^\d{6}$/),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(12).max(200),
});

export const mfaConfirmSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
});

export const mfaDisableSchema = z.object({
  password: z.string().min(1).max(200),
});

export const recoverySchema = z.object({
  token: z.string().min(20).max(200),
  newPassword: z.string().min(12).max(200),
});

export const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export async function parseJson<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; problems: string[] }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { ok: false, problems: ['The request body must be JSON.'] };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      problems: parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`,
      ),
    };
  }

  return { ok: true, data: parsed.data };
}
