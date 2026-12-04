/**
 * Mini Pancing Cloudflare Worker.
 * Game APIs are backed by D1. Realtime WebRTC signaling and Telegram bot
 * webhook are intentionally not enabled until their separate migration phase.
 */
const FISH_TYPES = [
  { name: "Ikan Kecil", emoji: "🐟", reward: 5, weight: 55 },
  { name: "Ikan Tropis", emoji: "🐠", reward: 12, weight: 28 },
  { name: "Ikan Buntal", emoji: "🐡", reward: 22, weight: 12 },
  { name: "Hiu Mini", emoji: "🦈", reward: 50, weight: 5 }
];

function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function bytesToHex(bytes) {
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    "raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

async function verifyTelegramInitData(initData, botToken) {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const suppliedHash = params.get("hash") || "";
  if (!/^[a-f0-9]{64}$/i.test(suppliedHash)) return null;
  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => key + "=" + value)
    .join("\n");

  const secretKey = await hmac(new TextEncoder().encode("WebAppData"), botToken);
  const calculated = bytesToHex(await hmac(secretKey, dataCheckString));
  let diff = 0;
  for (let i = 0; i < calculated.length; i++) {
    diff |= calculated.charCodeAt(i) ^ suppliedHash.toLowerCase().charCodeAt(i);
  }
  if (diff !== 0) return null;

  const authDate = Number(params.get("auth_date") || 0);
  const now = Math.floor(Date.now() / 1000);
  if (!authDate || authDate > now + 60 || now - authDate > 86400) return null;

  try {
    const user = JSON.parse(params.get("user") || "{}");
    if (!user.id) return null;
    return { ...user, id: String(user.id) };
  } catch {
    return null;
  }
}

async function authenticate(request, env) {
  const initData = request.headers.get("X-Telegram-Init-Data") || "";
  const user = await verifyTelegramInitData(initData, env.BOT_TOKEN || "");
  if (user) return user;
  if (env.ALLOW_DEV_AUTH === "true" && env.ENVIRONMENT !== "production") {
    return { id: "dev-10001", username: "PemancingDemo", first_name: "Pemancing" };
  }
  return null;
}

async function ensurePlayer(db, user) {
  const username = user.username || user.first_name || "Pemancing";
  await db.prepare(`
    INSERT INTO players (telegram_id, username) VALUES (?, ?)
    ON CONFLICT(telegram_id) DO UPDATE SET username=excluded.username
  `).bind(user.id, username).run();
  return db.prepare("SELECT * FROM players WHERE telegram_id = ?").bind(user.id).first();
}

async function publicState(db, player) {
  const session = await db.prepare(
    "SELECT cast_at, bite_at, expires_at FROM sessions WHERE telegram_id = ?"
  ).bind(player.telegram_id).first();
  let fishing = "idle";
  if (session?.cast_at) fishing = session.bite_at ? "bite" : "waiting";
  return {
    username: player.username,
    coins: player.coins,
    caught: player.caught,
    bait: player.bait,
    bestFish: player.best_fish,
    level: 1 + Math.floor(player.caught / 10),
    fishing
  };
}

function chooseFish() {
  let n = Math.random() * 100;
  for (const fish of FISH_TYPES) {
    n -= fish.weight;
    if (n <= 0) return fish;
  }
  return FISH_TYPES[0];
}

async function handleApi(request, env, url) {
  if (!env.DB) return json({ error: "Database D1 belum dikonfigurasi." }, 503);
  const user = await authenticate(request, env);
  if (!user) return json({ error: "Autentikasi Telegram tidak valid. Buka game dari bot Telegram." }, 401);
  const db = env.DB;
  const player = await ensurePlayer(db, user);

  if (request.method === "GET" && url.pathname === "/api/state") {
    return json({ player: await publicState(db, player) });
  }

  if (request.method === "POST" && url.pathname === "/api/cast") {
    const now = Date.now();
    const active = await db.prepare("SELECT * FROM sessions WHERE telegram_id = ?")
      .bind(user.id).first();
    if (active?.cast_at && now < active.expires_at) {
      return json({ error: "Kail masih di air. Tunggu atau tarik dulu." }, 409);
    }
    const debit = await db.prepare(
      "UPDATE players SET bait = bait - 1 WHERE telegram_id = ? AND bait >= 1"
    ).bind(user.id).run();
    if (!debit.meta?.changes) {
      return json({ error: "Umpan habis. Beli 5 umpan dengan 10 koin." }, 400);
    }
    const delay = 1800 + Math.floor(Math.random() * 2600);
    await db.prepare(`
      INSERT INTO sessions (telegram_id, cast_at, bite_at, expires_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(telegram_id) DO UPDATE SET
        cast_at=excluded.cast_at, bite_at=excluded.bite_at, expires_at=excluded.expires_at
    `).bind(user.id, now, now + delay, now + delay + 12000).run();
    const fresh = await db.prepare("SELECT * FROM players WHERE telegram_id = ?").bind(user.id).first();
    return json({ ok: true, biteInMs: delay, player: await publicState(db, fresh) });
  }

  if (request.method === "POST" && url.pathname === "/api/reel") {
    const session = await db.prepare("SELECT * FROM sessions WHERE telegram_id = ?")
      .bind(user.id).first();
    const now = Date.now();
    if (!session?.cast_at) return json({ error: "Lempar kail terlebih dahulu." }, 400);
    if (now < session.bite_at) return json({ error: "Belum ada ikan menyambar. Tunggu sebentar." }, 400);
    if (now > session.expires_at) {
      await db.prepare("DELETE FROM sessions WHERE telegram_id = ?").bind(user.id).run();
      const fresh = await db.prepare("SELECT * FROM players WHERE telegram_id = ?").bind(user.id).first();
      return json({ caught: false, message: "Ikan keburu kabur!", player: await publicState(db, fresh) });
    }
    let body;
    try { body = await request.json(); } catch { return json({ error: "Data timing tidak valid." }, 400); }
    const timing = Number(body?.timing);
    if (!Number.isFinite(timing) || timing < 0 || timing > 100) {
      return json({ error: "Timing tidak valid." }, 400);
    }

    // Consume the fishing session once, preventing duplicate reward claims.
    const consumed = await db.prepare(
      "DELETE FROM sessions WHERE telegram_id = ? AND cast_at = ?"
    ).bind(user.id, session.cast_at).run();
    if (!consumed.meta?.changes) return json({ error: "Sesi memancing sudah dipakai. Coba lagi." }, 409);

    if (timing < 40 || timing > 60) {
      const fresh = await db.prepare("SELECT * FROM players WHERE telegram_id = ?").bind(user.id).first();
      return json({ caught: false, message: "Ikan lepas! Timing belum pas.", player: await publicState(db, fresh) });
    }
    const fish = chooseFish();
    await db.batch([
      db.prepare("UPDATE players SET coins=coins+?, caught=caught+1, best_fish=? WHERE telegram_id=?")
        .bind(fish.reward, fish.name, user.id),
      db.prepare("INSERT INTO catches (telegram_id,fish_name,fish_emoji,reward) VALUES (?,?,?,?)")
        .bind(user.id, fish.name, fish.emoji, fish.reward)
    ]);
    const fresh = await db.prepare("SELECT * FROM players WHERE telegram_id = ?").bind(user.id).first();
    return json({ caught: true, fish, player: await publicState(db, fresh) });
  }

  if (request.method === "POST" && url.pathname === "/api/buy-bait") {
    const result = await db.prepare(
      "UPDATE players SET coins=coins-10, bait=bait+5 WHERE telegram_id=? AND coins>=10"
    ).bind(user.id).run();
    if (!result.meta?.changes) return json({ error: "Koin belum cukup. Butuh 10 koin." }, 400);
    const fresh = await db.prepare("SELECT * FROM players WHERE telegram_id = ?").bind(user.id).first();
    return json({ ok: true, player: await publicState(db, fresh) });
  }

  if (request.method === "GET" && url.pathname === "/api/leaderboard") {
    const rows = await db.prepare(
      "SELECT username, coins, caught, best_fish FROM players ORDER BY coins DESC, caught DESC LIMIT 20"
    ).all();
    return json({ leaderboard: rows.results || [] });
  }
  return json({ error: "Endpoint tidak ditemukan." }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return json({ ok: true, service: "mini-pancing", runtime: "cloudflare-workers", phase: "game-api-d1" });
    }
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env, url);
      } catch (error) {
        console.error("Mini Pancing API error:", error);
        return json({ error: "Terjadi kesalahan server. Coba lagi." }, 500);
      }
    }
    // Socket.IO has not yet been migrated to Durable Objects/WebSockets.
    if (url.pathname.startsWith("/socket.io/")) {
      return new Response("Realtime lobby belum tersedia pada versi Cloudflare ini.", {
        status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    }
    return env.ASSETS.fetch(request);
  }
};
