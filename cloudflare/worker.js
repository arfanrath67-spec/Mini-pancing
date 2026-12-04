/**
 * Cloudflare Workers entry point for the Mini Pancing migration.
 *
 * Phase 1 intentionally serves the existing frontend and a health endpoint.
 * Game APIs, durable player storage, Telegram bot polling, and realtime
 * signaling are migrated in later phases; the legacy Node server remains
 * unchanged on main until those features are ported and tested.
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.json({
        ok: true,
        service: "mini-pancing",
        runtime: "cloudflare-workers",
        phase: "static-shell"
      });
    }

    // Existing frontend assets are served through the Workers Assets binding.
    return env.ASSETS.fetch(request);
  }
};
