# 0012 — Vercel single container service

Status: accepted. This record supersedes only the Vercel hosting conclusion in ADR 0010; the
operational decisions in 0010 remain.

## Context

The application is one Next.js monolith. It has 89 route entries and the Vercel Hobby plan allows
twelve serverless functions per deployment; the previous deployment was refused with
`exceeded_serverless_functions_per_deployment`.

Vercel Services can build multiple frontends and backends in one project, but this repository has
no independent services to split. A `web` Next.js service plus an `app` container service would
build the same application twice, and a catch-all aimed at either one would leave the other
without a request source. There are also no service-to-service HTTP calls to express as bindings:
the application uses PostgreSQL directly and browser requests use relative `/api/v1/*` paths.

## Decision

The root `vercel.json` defines one service:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "services": {
    "app": {
      "root": ".",
      "runtime": "container",
      "entrypoint": "Dockerfile"
    }
  },
  "rewrites": [{ "source": "/(.*)", "destination": { "service": "app" } }]
}
```

`app` builds the existing single-process `Dockerfile` and receives every public path. Vercel
creates one container function instead of one function per App Router route, so the Hobby limit
no longer blocks the deployment. The project sets `PORT=12000`, matching the container listener.

No service bindings are declared because no service calls another service. If the application is
split later, that split gets its own decision and its own bindings.

## Consequences

- The deployment keeps the same paths, one database and one cookie domain. No route or base-path
  changes are needed.
- Vercel Services and the container runtime are beta. The build is a Docker image rather than the
  native Next.js build, so deploys are slower and cold starts are container cold starts.
- The container filesystem is ephemeral. The current local storage driver is not durable on
  Vercel; media uploads must not be treated as production-ready until an object-store driver is
  implemented.
- Having one service is deliberate. It is not a starting point for a fake multi-service split.
  The project remains a modular monolith until a real service boundary exists.
- Production deployment is still unverified. The config is committed, but the former Vercel
  project was deleted and no replacement deployment has answered `/api/health` at a public
  hostname.
