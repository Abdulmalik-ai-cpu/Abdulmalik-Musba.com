'use client';

import { publicCopy } from '@/lib/public-copy';
import { useEffect, useRef, useState } from 'react';

interface FormStatus {
  kind: 'success' | 'error';
  text: string;
}

/**
 * The public contact form (§43). It uses a hidden honeypot and a fill-time value; the server
 * enforces both, so bypassing the client does not bypass spam protection. The optional Turnstile
 * widget is loaded only when the owner configured a site key.
 */
export function ContactForm({ turnstileSiteKey }: { turnstileSiteKey?: string | null }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<FormStatus | null>(null);

  useEffect(() => {
    if (!turnstileSiteKey) return;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
    return () => {
      script.remove();
    };
  }, [turnstileSiteKey]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = {
      name: String(data.get('name') ?? ''),
      email: String(data.get('email') ?? ''),
      subject: String(data.get('subject') ?? ''),
      message: String(data.get('message') ?? ''),
      website: String(data.get('website') ?? ''),
      startedAt,
      sourcePath: window.location.pathname,
      turnstileToken: data.get('cf-turnstile-response')
        ? String(data.get('cf-turnstile-response'))
        : undefined,
    };

    setPending(true);
    setStatus(null);

    try {
      const response = await fetch('/api/v1/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'same-origin',
      });

      if (response.ok) {
        form.reset();
        setStartedAt(Date.now());
        const turnstile = (window as unknown as { turnstile?: { reset: () => void } }).turnstile;
        turnstile?.reset();
        setStatus({ kind: 'success', text: publicCopy.contactForm.success });
        return;
      }

      if (response.status === 429) {
        setStatus({ kind: 'error', text: publicCopy.contactForm.rateLimited });
        return;
      }

      if (response.status === 400) {
        setStatus({ kind: 'error', text: publicCopy.contactForm.invalid });
        return;
      }

      setStatus({ kind: 'error', text: publicCopy.contactForm.unavailable });
    } catch {
      setStatus({ kind: 'error', text: publicCopy.contactForm.unavailable });
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="contact-form" aria-labelledby="contact-form-heading">
      <h2 id="contact-form-heading" className="contact-panel__heading">
        {publicCopy.contactForm.heading}
      </h2>
      <p className="muted">{publicCopy.contactForm.intro}</p>

      <form ref={formRef} className="form" onSubmit={submit} noValidate>
        <label className="field">
          {publicCopy.contactForm.name}
          <input name="name" autoComplete="name" maxLength={100} required />
        </label>
        <label className="field">
          {publicCopy.contactForm.email}
          <input name="email" type="email" autoComplete="email" maxLength={320} required />
        </label>
        <label className="field">
          {publicCopy.contactForm.subject}
          <input name="subject" maxLength={200} required />
        </label>
        <label className="field">
          {publicCopy.contactForm.message}
          <textarea name="message" rows={8} minLength={20} maxLength={5000} required />
        </label>

        <div className="contact-form__trap" aria-hidden="true">
          <label>
            Website
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        {turnstileSiteKey ? (
          <div className="cf-turnstile" data-sitekey={turnstileSiteKey} />
        ) : null}

        <p className="small muted">{publicCopy.contactForm.privacy}</p>

        {status ? (
          <p
            className={`notice ${status.kind === 'success' ? 'notice--ok' : 'notice--bad'}`}
            role={status.kind === 'success' ? 'status' : 'alert'}
          >
            {status.text}
          </p>
        ) : null}

        <div className="form-actions">
          <button className="button" type="submit" disabled={pending}>
            {pending ? publicCopy.contactForm.sending : publicCopy.contactForm.submit}
          </button>
        </div>
      </form>
    </section>
  );
}
