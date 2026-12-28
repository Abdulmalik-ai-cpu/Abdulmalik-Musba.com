'use client';

import type { FieldDescriptor } from '@/lib/admin/registry';
import { humanizeEnum } from '@/lib/admin/registry';

interface Option {
  id: string;
  label: string;
}

interface FieldProps {
  field: FieldDescriptor;
  value: unknown;
  error?: string;
  options: Option[];
  onChange: (value: unknown) => void;
  onBlur?: () => void;
}

const controlId = (name: string) => `field-${name}`;
const helpId = (name: string) => `field-${name}-help`;
const errorId = (name: string) => `field-${name}-error`;

/** One labelled control per field type, with visible help and an inline error (§25, §77). */
export function Field({ field, value, error, options, onChange, onBlur }: FieldProps) {
  const describedBy = [field.help ? helpId(field.name) : null, error ? errorId(field.name) : null]
    .filter(Boolean)
    .join(' ');

  const shared = {
    id: controlId(field.name),
    name: field.name,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy || undefined,
    onBlur,
  } as const;

  const help = field.help ? <small id={helpId(field.name)}>{field.help}</small> : null;
  const message = error ? (
    <small id={errorId(field.name)} className="status-bad" role="alert">
      {error}
    </small>
  ) : null;

  if (field.type === 'boolean') {
    return (
      <label className="field field--check" htmlFor={controlId(field.name)}>
        <input
          {...shared}
          type="checkbox"
          checked={Boolean(value)}
          onChange={(event) => onChange(event.target.checked)}
        />
        {field.label}
        {help}
        {message}
      </label>
    );
  }

  if (field.type === 'select') {
    return (
      <label className="field" htmlFor={controlId(field.name)}>
        {field.label}
        <select
          {...shared}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">—</option>
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {humanizeEnum(option)}
            </option>
          ))}
        </select>
        {help}
        {message}
      </label>
    );
  }

  if (field.type === 'ref') {
    return (
      <label className="field" htmlFor={controlId(field.name)}>
        {field.label}
        <select
          {...shared}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">—</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
        {help}
        {message}
      </label>
    );
  }

  if (field.type === 'multi-ref') {
    const selected = Array.isArray(value) ? value.map(String) : [];
    return (
      <label className="field" htmlFor={controlId(field.name)}>
        {field.label}
        <select
          {...shared}
          multiple
          size={Math.min(Math.max(options.length, 3), 8)}
          value={selected}
          onChange={(event) =>
            onChange(Array.from(event.target.selectedOptions, (option) => option.value))
          }
        >
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
        <small>Hold Ctrl or Cmd to select more than one.</small>
        {help}
        {message}
      </label>
    );
  }

  if (field.type === 'textarea' || field.type === 'markdown') {
    return (
      <label className="field" htmlFor={controlId(field.name)}>
        {field.label}
        <textarea
          {...shared}
          value={typeof value === 'string' ? value : ''}
          maxLength={field.maxLength}
          onChange={(event) => onChange(event.target.value)}
        />
        {help}
        {message}
      </label>
    );
  }

  if (field.type === 'tags') {
    const text = Array.isArray(value) ? value.join(', ') : String(value ?? '');
    return (
      <label className="field" htmlFor={controlId(field.name)}>
        {field.label}
        <input {...shared} value={text} onChange={(event) => onChange(event.target.value)} />
        <small>Separate values with commas.</small>
        {help}
        {message}
      </label>
    );
  }

  const inputType = field.type === 'date' ? 'date' : field.type === 'number' ? 'number' : 'text';

  return (
    <label className="field" htmlFor={controlId(field.name)}>
      {field.label}
      <input
        {...shared}
        type={inputType}
        value={typeof value === 'string' || typeof value === 'number' ? value : ''}
        maxLength={field.maxLength}
        onChange={(event) => onChange(event.target.value)}
      />
      {help}
      {message}
    </label>
  );
}
