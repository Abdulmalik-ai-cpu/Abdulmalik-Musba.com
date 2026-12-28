'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

/** Signs the administrator out (§34) by revoking the session server-side and clearing the cookie. */
export function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setPending(true);
    try {
      await fetch('/api/v1/admin/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/admin/login');
      router.refresh();
    }
  };

  return (
    <form onSubmit={submit}>
      <button className="button button--quiet" type="submit" disabled={pending}>
        {pending ? 'Signing out…' : 'Sign out'}
      </button>
    </form>
  );
}
