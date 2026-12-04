# Mini Pancing — Cloudflare Workers migration

This is a staged migration. The existing Node.js application on `main` is
kept intact while the Cloudflare version is developed on
`cloudflare-workers-migration`.

## Phase 1: Worker shell and tracing

- `wrangler.jsonc` enables Workers Observability logs and traces.
- Trace sampling is currently 100% (`head_sampling_rate: 1`) for early testing.
- `cloudflare/worker.js` serves the existing `public/` frontend as static
  assets and exposes `GET /health`.
- This phase does **not** yet implement the game APIs.

Cloudflare automatically traces Worker request handling and supported
outbound fetches/binding operations. Mini Pancing is a game, not an AI agent,
so it does not emit `invoke_agent`, `chat`, or `execute_tool` agent spans.

## Remaining migration work

1. Replace Express routes with Worker-compatible request handlers.
2. Move SQLite player/session/catch data to Cloudflare D1 and bind it in
   Wrangler. Apply schema migrations before deployment.
3. Replace Socket.IO signaling with a Worker-compatible WebSocket endpoint.
   For durable lobby coordination, use a Durable Object.
4. Move Telegram bot updates from long polling to a Telegram webhook endpoint;
   store `BOT_TOKEN` as a Worker secret and set the webhook only after the
   HTTPS Worker URL is deployed.
5. Add Telegram `initData` verification to every protected HTTP and WebSocket
   path. Never enable development authentication in production.
6. Test fishing, bait purchases, leaderboard, reconnects, camera/screen
   signaling, and Telegram Mini App launch before switching the bot URL.

## Deploy the phase-1 shell

Install dependencies and deploy from the repository root:

```sh
npm install
npx wrangler login
npx wrangler deploy
```

Do not switch the Telegram bot or remove the existing Node server until the
remaining API, database, and realtime migration phases have passed testing.
