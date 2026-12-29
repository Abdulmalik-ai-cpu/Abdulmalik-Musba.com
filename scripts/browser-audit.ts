/**
 * Browser-level smoke audit for the public site (§65, §132): a mobile viewport, one h1 per page,
 * a skip link and main landmark, labelled form controls, image alt attributes and no horizontal
 * overflow. It uses the Chromium already installed on the host; no browser automation package is
 * added to the application.
 *
 * Usage: npm run audit:browser -- --base-url http://127.0.0.1:12000
 */
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

interface AuditResult {
  path: string;
  title: string;
  h1Count: number;
  skipLink: boolean;
  main: boolean;
  unlabelledFields: number;
  imagesMissingAlt: number;
  horizontalOverflow: boolean;
  viewportWidth: number;
  scrollWidth: number;
}

interface CdpMessage {
  id?: number;
  result?: unknown;
  error?: { message?: string };
}

const BASE_URL = process.env.AUDIT_BASE_URL ?? readOption('--base-url') ?? 'http://127.0.0.1:12000';
const CHROMIUM = process.env.CHROMIUM_PATH ?? 'chromium';
const PORT = 9223;
const PAGES = [
  '/',
  '/about',
  '/projects',
  '/search?q=retrieval',
  '/contact',
  '/writing',
  '/timeline',
];

function readOption(name: string): string | null {
  const index = process.argv.indexOf(name);
  return index === -1 ? null : (process.argv[index + 1] ?? null);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  assert(response.ok, `${url} answered ${response.status}`);
  return (await response.json()) as T;
}

async function waitForTarget(): Promise<{ webSocketDebuggerUrl: string }> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    await sleep(100);
    try {
      const targets = await readJson<Array<{ type: string; webSocketDebuggerUrl: string }>>(
        `http://127.0.0.1:${PORT}/json/list`,
      );
      const page = targets.find((target) => target.type === 'page');
      if (page) return page;
    } catch {
      // Chromium is still starting.
    }
  }
  throw new Error('Chromium did not expose a page target');
}

async function audit(): Promise<number> {
  const profile = `/tmp/portfolio-browser-audit-${process.pid}`;
  const browser = spawn(
    CHROMIUM,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  let socket: WebSocket | null = null;
  try {
    const target = await waitForTarget();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => {
      socket?.addEventListener('open', () => resolve(), { once: true });
      socket?.addEventListener('error', () => reject(new Error('CDP connection failed')), {
        once: true,
      });
    });

    let nextId = 1;
    const pending = new Map<
      number,
      { resolve: (value: unknown) => void; reject: (error: Error) => void }
    >();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String((event as MessageEvent).data)) as CdpMessage;
      if (message.id === undefined) return;
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      if (message.error) waiter.reject(new Error(message.error.message ?? 'CDP error'));
      else waiter.resolve(message.result);
    });

    const send = (method: string, params: Record<string, unknown> = {}): Promise<unknown> => {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        socket?.send(JSON.stringify({ id, method, params }));
      });
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });

    const failures: string[] = [];
    for (const pagePath of PAGES) {
      await send('Page.navigate', { url: `${BASE_URL}${pagePath}` });
      for (let attempt = 0; attempt < 50; attempt += 1) {
        const ready = (await send('Runtime.evaluate', {
          expression: 'document.readyState',
          returnByValue: true,
        })) as { result?: { value?: string } };
        if (ready.result?.value === 'complete') break;
        await sleep(100);
      }

      const expression = `JSON.stringify({
        path: location.pathname + location.search,
        title: document.title,
        h1Count: document.querySelectorAll('h1').length,
        skipLink: Boolean(document.querySelector('a.skip-link')),
        main: Boolean(document.querySelector('main#main')),
        unlabelledFields: [...document.querySelectorAll('input, textarea, select')].filter((field) => {
          if (field.type === 'hidden' || field.getAttribute('aria-hidden') === 'true') return false;
          if (field.closest('label')) return false;
          const id = field.getAttribute('id');
          return !(id && document.querySelector('label[for="' + id + '"]')) && !field.getAttribute('aria-label');
        }).length,
        imagesMissingAlt: [...document.images].filter((image) => image.getAttribute('alt') === null).length,
        viewportWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      })`;
      const evaluated = (await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
      })) as { result?: { value?: string } };
      assert(evaluated.result?.value, `No audit result for ${pagePath}`);
      const result = JSON.parse(evaluated.result.value) as AuditResult;

      console.log(
        `${result.path}: h1=${result.h1Count} skip=${result.skipLink} main=${result.main} ` +
          `unlabelled=${result.unlabelledFields} missingAlt=${result.imagesMissingAlt} ` +
          `width=${result.scrollWidth}/${result.viewportWidth}`,
      );

      if (result.h1Count !== 1)
        failures.push(`${pagePath}: expected one h1, found ${result.h1Count}`);
      if (!result.skipLink) failures.push(`${pagePath}: missing skip link`);
      if (!result.main) failures.push(`${pagePath}: missing main landmark`);
      if (result.unlabelledFields > 0) {
        failures.push(`${pagePath}: ${result.unlabelledFields} unlabelled form field(s)`);
      }
      if (result.imagesMissingAlt > 0) {
        failures.push(`${pagePath}: ${result.imagesMissingAlt} image(s) without alt`);
      }
      if (result.horizontalOverflow) {
        failures.push(
          `${pagePath}: horizontal overflow ${result.scrollWidth}px at ${result.viewportWidth}px`,
        );
      }
    }

    if (failures.length > 0) {
      for (const failure of failures) console.error(`FAIL ${failure}`);
      return 1;
    }
    console.log(`Browser audit passed for ${PAGES.length} public pages at 390px.`);
    return 0;
  } finally {
    socket?.close();
    browser.kill('SIGTERM');
    await sleep(100);
    rmSync(profile, { recursive: true, force: true });
  }
}

audit()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
