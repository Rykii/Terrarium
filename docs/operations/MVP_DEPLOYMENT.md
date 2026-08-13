# Terrarium MVP deployment baseline

Terrarium MVP runs one Node 24 server process and one TLS reverse proxy. The server holds live rooms, invite lookup, and reconnect state only in memory. A server stop ends every active experiment; there is no database, Redis, durable save/resume, public authentication, multi-region routing, autoscaling, or WebTransport.

## Build and run

Use Node 24 and the pnpm version pinned by the root `packageManager` field.

```bash
pnpm install --frozen-lockfile
pnpm exec vite build --config deployment/vite.config.mts
pnpm --dir apps/web exec vite build
HOST=0.0.0.0 PORT=2567 INVITE_WEB_ORIGIN=https://terrarium.example node deployment/dist/server/server.mjs
```

The production server artifact is `deployment/dist/server/server.mjs`; the static artifact is `apps/web/dist`. Do not commit either output.

For the supplied two-service baseline, put a real certificate pair named `fullchain.pem` and `privkey.pem` in a local certificate directory, then run:

```bash
export INVITE_WEB_ORIGIN=https://terrarium.example
export TLS_CERT_DIR=/absolute/path/to/tls
docker compose -f deployment/compose.yaml up --build
```

The proxy owns public `80`/`443`; the Node process is internal only. The server image runs its single Node process as the unprivileged `terrarium` user. In an existing edge setup, serve `apps/web/dist` as static files and apply the routing rules in [`deployment/nginx.conf`](../../deployment/nginx.conf).

## Environment matrix

| Setting                       | Applies to     | Default                                    | Production value                                                   |
| ----------------------------- | -------------- | ------------------------------------------ | ------------------------------------------------------------------ |
| `HOST`                        | server runtime | `127.0.0.1`                                | `0.0.0.0` inside the server container                              |
| `PORT`                        | server runtime | `2567`                                     | internal server port, normally `2567`                              |
| `INVITE_WEB_ORIGIN`           | server runtime | `http://localhost:5173`                    | public `https://` origin, no path or credentials                   |
| `VITE_TERRARIUM_API_BASE_URL` | web build      | empty (same origin)                        | usually leave empty; only set an explicit API origin when required |
| `VITE_TERRARIUM_WS_ENDPOINT`  | web build      | same-origin `/colyseus`, `https:` → `wss:` | usually leave empty; explicit production values must be `wss://`   |

The web build imports only `study01ContentHash` from the public `@terrarium/game-content` export at build time. It embeds that exact hash as a scalar, not the compiled bundle or source science/gameplay records. Browser boot calls `mountTerrariumWeb` with that hash, the same-origin API default, and a same-origin WSS endpoint.

`VITE_*` values are baked into a public static artifact, so the two web build variables may contain public URLs only and never a secret or token.

Never put credentials, invite codes, seat reservations, or reconnect tokens in environment files, CLI arguments, client logs, proxy access logs, or error details. The application-generated invite URL is the sole user-facing capability URL; do not copy it into deployment configuration. This baseline needs no application secret. If the deployment platform provides unrelated credentials (for certificate or registry access), keep them in its secret store and do not copy them into this repository.

## Routing, health, and shutdown

TLS terminates at the proxy. The SPA fallback applies only to static application routes; `/api/`, `/healthz`, `/readyz`, and `/colyseus/` are proxied to the Node server. `/colyseus/` uses HTTP/1.1 Upgrade and removes its public prefix before forwarding both the SDK reconnect HTTP request and room WebSocket traffic. Production default browser connections are HTTPS and WSS from the same public origin.

- `GET /healthz` means the process can respond.
- `GET /readyz` means the validated content bundle and room service can accept reservations.
- On `SIGTERM`/`SIGINT`, the server first stops accepting reservations, ends active sessions with a consented leave, then calls Colyseus graceful shutdown. Give it the Compose `stop_grace_period` (or equivalent platform grace period) before force-killing it.

Use structured, token-redacted operational logging only. The server's startup log prints endpoint metadata and a content hash, never invite or reconnect credentials. The supplied Nginx configuration disables access logs because invite capabilities occur in request paths; if an edge must emit request logs, use a redacting format that omits both paths and query strings for capability routes.

## Release and rollback

Server and web are a single exact-version release: build both from the same commit and frozen lockfile. The protocol and content hash are intentionally exact-match contracts; do not use a rolling mixed protocol deployment.

1. Build and validate both artifacts from the candidate commit.
2. Mark the old server out of service, wait for `/readyz` to stop passing, and let it drain/terminate live rooms. Warn operators that any active MVP experiments end because state is in memory.
3. Atomically switch the static web artifact and Node server artifact from that same commit, then check `/healthz` and `/readyz` through the proxy.
4. Smoke-test one create/join WebSocket flow through WSS.
5. Roll back by draining the newly deployed server and atomically restoring the prior matched server/web pair. Do not restore only one artifact.

## Required checks and current validation limits

CI requires frozen install, typecheck, content validation, workspace-cycle checking, tests, and both production builds. Deployment smoke should also exercise the production server's health/readiness endpoints, a real Colyseus WebSocket reservation/join, and SIGTERM drain.

Docker must be available to run the container smoke. If the local Docker daemon is unavailable, statically inspect `deployment/Dockerfile`, `deployment/compose.yaml`, and the proxy configuration, then run the equivalent local Node production-artifact smoke and record the Docker limitation rather than claiming a container test passed.
