'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ContentEntityKey } from '@portfolio/database';
import { entityUi, type FieldDescriptor, type ReferenceKind } from '@/lib/admin/registry';
import { initialValues, slugify, toPayload, type FieldValues } from '@/lib/admin/fields';
import { describeFailure, sendJson } from '@/lib/admin/client';
import { Field } from './field-control';

interface Option {
  id: string;
  label: string;
}

interface EntityFormProps {
  /** The registry is imported here rather than passed in: a Zod schema is not serialisable. */
  entity: ContentEntityKey;
  record?: FieldValues;
  parentId?: string | null;
  recordId?: string | null;
}

/**
 * The reusable content form (§76, §77): validation before submission, per-field messages, a
 * loading state, an explicit success or failure message, and a guard against double submission.
 */
export function EntityForm({ entity, record, parentId, recordId }: EntityFormProps) {
  const ui = entityUi[entity];
  const router = useRouter();
  const isUpdate = Boolean(recordId);
  const [values, setValues] = useState<FieldValues>(() => initialValues(ui, record));
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [options, setOptions] = useState<Record<string, Option[]>>({});
  const [summary, setSummary] = useState('');

  const referenceFields = useMemo(
    () => ui.fields.filter((field) => field.type === 'ref' || field.type === 'multi-ref'),
    [ui.fields],
  );

  useEffect(() => {
    const kinds = [...new Set(referenceFields.map((field) => field.ref as ReferenceKind))];
    let cancelled = false;

    for (const kind of kinds) {
      fetch(`/api/v1/admin/references?kind=${kind}`, { credentials: 'same-origin' })
        .then((response) => (response.ok ? response.json() : null))
        .then((payload: { data?: Option[] } | null) => {
          if (!cancelled && payload?.data) {
            setOptions((current) => ({ ...current, [kind]: payload.data ?? [] }));
          }
        })
        .catch(() => null);
    }

    return () => {
      cancelled = true;
    };
  }, [referenceFields]);

  function update(field: FieldDescriptor, value: unknown) {
    setValues((current) => ({ ...current, [field.name]: value }));
    setTouched((current) => new Set(current).add(field.name));
    setErrors((current) => {
      const next = { ...current };
      delete next[field.name];
      return next;
    });
  }

  function suggestSlug(field: FieldDescriptor) {
    if (values[field.name] || !ui.slugField) return;
    const source = String(values[ui.titleField] ?? '');
    if (source) update(field, slugify(source));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const payload = toPayload(ui, values, touched, isUpdate);

    const missing = ui.fields
      .filter(
        (field) =>
          field.required &&
          (payload[field.name] === undefined ||
            payload[field.name] === null ||
            payload[field.name] === ''),
      )
      .map((field) => field.name);
    if (missing.length > 0) {
      setErrors(Object.fromEntries(missing.map((name) => [name, 'This field is required'])));
      setFailure('Some required fields are empty.');
      return;
    }

    const parsed = ui.schema.safeParse(payload);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '');
        if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      setFailure('The form has errors. Nothing was saved.');
      return;
    }

    setPending(true);
    setFailure(null);
    setSavedAt(null);

    const url = isUpdate
      ? `/api/v1/admin/content/${ui.key}/${recordId}`
      : `/api/v1/admin/content/${ui.key}`;

    const body = isUpdate
      ? { values: payload, summary: summary.trim() || undefined }
      : { values: payload, parentId: parentId ?? undefined, summary: summary.trim() || undefined };

    const result = await sendJson<FieldValues>(url, isUpdate ? 'PATCH' : 'POST', body);
    setPending(false);

    if (!result.ok) {
      setFailure(describeFailure(result));
      return;
    }

    setSavedAt(new Date().toLocaleTimeString('en-GB'));
    const id = String((result.data as FieldValues | null)?.id ?? recordId ?? '');
    if (isUpdate) {
      router.refresh();
    } else if (id) {
      router.push(`/admin/content/${ui.key}/${id}`);
    }
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      {ui.fields.map((field) => (
        <Field
          key={field.name}
          field={field}
          value={values[field.name]}
          error={errors[field.name]}
          options={options[field.ref ?? ''] ?? []}
          onChange={(value) => update(field, value)}
          onBlur={field.type === 'slug' ? () => suggestSlug(field) : undefined}
        />
      ))}

      <label className="field">
        Change summary
        <input
          value={summary}
          maxLength={2000}
          onChange={(event) => setSummary(event.target.value)}
        />
        <small>Stored with the revision so the history reads clearly.</small>
      </label>

      {failure && (
        <p className="notice notice--bad" role="alert">
          {failure}
        </p>
      )}
      {savedAt && (
        <p className="notice notice--ok" role="status">
          Saved at {savedAt}.
        </p>
      )}

      <div className="form-actions">
        <button className="button" type="submit" disabled={pending}>
          {pending ? 'Saving…' : isUpdate ? 'Save changes' : `Create ${ui.label.toLowerCase()}`}
        </button>
        {pending && <span className="small muted">Working…</span>}
      </div>
    </form>
  );
}
