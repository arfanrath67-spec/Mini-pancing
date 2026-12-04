require("dotenv").config();
const express = require("express");
const crypto = require("crypto");
const Database = require("better-sqlite3");
const path = require("path");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer);
const db = new Database(process.env.DB_PATH || "game.sqlite");
const PORT = Number(process.env.PORT || 3000);
const BOT_TOKEN = process.env.BOT_TOKEN || "";
app.use(express.json({ limit: "32kb" }));
app.use(express.static(path.join(__dirname, "public")));

db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS players (
  telegram_id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  coins INTEGER NOT NULL DEFAULT 0,
  caught INTEGER NOT NULL DEFAULT 0,
  bait INTEGER NOT NULL DEFAULT 5,
  best_fish TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS catches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  fish_name TEXT NOT NULL,
  fish_emoji TEXT NOT NULL,
  reward INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  telegram_id TEXT PRIMARY KEY,
  cast_at INTEGER,
  bite_at INTEGER,
  expires_at INTEGER
);
`);

function verifyTelegramInitData(initData) {
  if (!BOT_TOKEN || !initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const pairs = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
  const calculated = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  const a = Buffer.from(calculated, "hex");
  const b = Buffer.from(hash, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate || Date.now() / 1000 - authDate > 86400) return null;
  try {
    const user = JSON.parse(params.get("user") || "{}");
    if (!user.id) return null;
    return user;
  } catch { return null; }
}

function auth(req, res, next) {
  const initData = req.get("X-Telegram-Init-Data") || "";
  const user = verifyTelegramInitData(initData);
  if (!user) {
    if (process.env.ALLOW_DEV_AUTH === "true" && process.env.NODE_ENV !== "production") {
      req.player = { id: "dev-10001", username: "PemancingDemo", first_name: "Pemancing" };
      return next();
    }
    return res.status(401).json({ error: "Autentikasi Telegram tidak valid. Buka game dari bot Telegram." });
  }
  req.player = { ...user, id: String(user.id) };
  next();
}

const getPlayer = db.prepare("SELECT * FROM players WHERE telegram_id = ?");
const upsertPlayer = db.prepare(`
INSERT INTO players (telegram_id, username) VALUES (?, ?)
ON CONFLICT(telegram_id) DO UPDATE SET username=excluded.username
`);
function ensurePlayer(user) {
  const username = user.username || user.first_name || "Pemancing";
  upsertPlayer.run(user.id, username);
  return getPlayer.get(user.id);
}
function publicState(p) {
  const session = db.prepare("SELECT * FROM sessions WHERE telegram_id=?").get(p.telegram_id);
  let fishing = "idle";
  if (session?.cast_at) fishing = session.bite_at ? "bite" : "waiting";
  return {
    username: p.username, coins: p.coins, caught: p.caught, bait: p.bait,
    bestFish: p.best_fish, level: 1 + Math.floor(p.caught / 10), fishing
  };
}
const fishTypes = [
  { name: "Ikan Kecil", emoji: "🐟", reward: 5, weight: 55 },
  { name: "Ikan Tropis", emoji: "🐠", reward: 12, weight: 28 },
  { name: "Ikan Buntal", emoji: "🐡", reward: 22, weight: 12 },
  { name: "Hiu Mini", emoji: "🦈", reward: 50, weight: 5 }
];
function chooseFish() {
  let n = Math.random() * 100;
  for (const f of fishTypes) { n -= f.weight; if (n <= 0) return f; }
  return fishTypes[0];
}
app.get("/api/state", auth, (req, res) => {
  const p = ensurePlayer(req.player);
  res.json({ player: publicState(p) });
});
app.post("/api/cast", auth, (req, res) => {
  const p = ensurePlayer(req.player);
  const now = Date.now();
  const active = db.prepare("SELECT * FROM sessions WHERE telegram_id=?").get(req.player.id);
  if (active?.cast_at && now < active.expires_at) return res.status(409).json({ error: "Kail masih di air. Tunggu atau tarik dulu." });
  if (p.bait < 1) return res.status(400).json({ error: "Umpan habis. Beli 5 umpan dengan 10 koin." });
  db.prepare("UPDATE players SET bait=bait-1 WHERE telegram_id=?").run(req.player.id);
  const delay = 1800 + Math.floor(Math.random() * 2600);
  db.prepare(`INSERT INTO sessions (telegram_id, cast_at, bite_at, expires_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(telegram_id) DO UPDATE SET cast_at=excluded.cast_at,bite_at=excluded.bite_at,expires_at=excluded.expires_at`)
    .run(req.player.id, now, now + delay, now + delay + 12000);
  res.json({ ok: true, biteInMs: delay, player: publicState(getPlayer.get(req.player.id)) });
});
app.post("/api/reel", auth, (req, res) => {
  const p = ensurePlayer(req.player);
  const s = db.prepare("SELECT * FROM sessions WHERE telegram_id=?").get(req.player.id);
  const now = Date.now();
  if (!s?.cast_at) return res.status(400).json({ error: "Lempar kail terlebih dahulu." });
  if (now < s.bite_at) return res.status(400).json({ error: "Belum ada ikan menyambar. Tunggu sebentar." });
  if (now > s.expires_at) {
    db.prepare("DELETE FROM sessions WHERE telegram_id=?").run(req.player.id);
    return res.json({ caught: false, message: "Ikan keburu kabur!", player: publicState(getPlayer.get(req.player.id)) });
  }
  const timing = Number(req.body?.timing);
  if (!Number.isFinite(timing) || timing < 0 || timing > 100) return res.status(400).json({ error: "Timing tidak valid." });
  db.prepare("DELETE FROM sessions WHERE telegram_id=?").run(req.player.id);
  // Zona tangkap berada pada 40–60. Validasi dilakukan di server.
  if (timing < 40 || timing > 60) {
    return res.json({ caught: false, message: "Ikan lepas! Timing belum pas.", player: publicState(getPlayer.get(req.player.id)) });
  }
  const fish = chooseFish();
  db.prepare("UPDATE players SET coins=coins+?, caught=caught+1, best_fish=? WHERE telegram_id=?")
    .run(fish.reward, fish.name, req.player.id);
  db.prepare("INSERT INTO catches (telegram_id,fish_name,fish_emoji,reward) VALUES (?,?,?,?)")
    .run(req.player.id, fish.name, fish.emoji, fish.reward);
  res.json({ caught: true, fish, player: publicState(getPlayer.get(req.player.id)) });
});
app.post("/api/buy-bait", auth, (req, res) => {
  ensurePlayer(req.player);
  const result = db.prepare("UPDATE players SET coins=coins-10,bait=bait+5 WHERE telegram_id=? AND coins>=10").run(req.player.id);
  if (!result.changes) return res.status(400).json({ error: "Koin belum cukup. Butuh 10 koin." });
  res.json({ ok: true, player: publicState(getPlayer.get(req.player.id)) });
});
app.get("/api/leaderboard", auth, (req, res) => {
  const rows = db.prepare("SELECT username, coins, caught, best_fish FROM players ORDER BY coins DESC, caught DESC LIMIT 20").all();
  res.json({ leaderboard: rows });
});
app.get("/health", (_req, res) => res.json({ ok: true }));

// WebRTC signaling: media tetap dikirim langsung antarperangkat (peer-to-peer).
// Server hanya meneruskan pesan signaling; server tidak merekam atau menyimpan video.
io.use((socket, next) => {
  const initData = socket.handshake.auth?.initData || "";
  const user = verifyTelegramInitData(initData);
  if (user) {
    socket.player = { id: String(user.id), username: user.username || user.first_name || "Pemancing" };
    return next();
  }
  if (process.env.ALLOW_DEV_AUTH === "true" && process.env.NODE_ENV !== "production") {
    socket.player = { id: "dev-10001", username: "PemancingDemo" };
    return next();
  }
  next(new Error("Autentikasi Telegram tidak valid"));
});
io.on("connection", (socket) => {
  socket.join("fishing-lobby");
  const peers = [...(io.sockets.adapter.rooms.get("fishing-lobby") || [])]
    .filter(id => id !== socket.id)
    .map(id => {
      const s = io.sockets.sockets.get(id);
      return { socketId: id, username: s?.player?.username || "Pemancing" };
    });
  socket.emit("lobby-peers", peers);
  socket.to("fishing-lobby").emit("peer-joined", {
    socketId: socket.id, username: socket.player.username
  });
  socket.on("rtc-signal", ({ to, data }) => {
    if (typeof to === "string" && data && typeof data === "object") {
      io.to(to).emit("rtc-signal", {
        from: socket.id, username: socket.player.username, data
      });
    }
  });
  socket.on("disconnect", () => {
    socket.to("fishing-lobby").emit("peer-left", { socketId: socket.id });
  });
});
// Integrasi bot Telegram: /start mengirim tombol Web App, dan menu bot
// diarahkan langsung ke URL game. Token hanya dibaca dari environment server.
async function telegramApi(method, payload = {}) {
  const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!result.ok) throw new Error(result.description || `Telegram API ${method} gagal`);
  return result.result;
}

async function startTelegramBot() {
  if (!BOT_TOKEN || !process.env.APP_URL || !/^https:\/\//i.test(process.env.APP_URL)) {
    console.log("Bot Telegram belum aktif: isi BOT_TOKEN dan APP_URL HTTPS di environment.");
    return;
  }

  try {
    await telegramApi("setMyCommands", { commands: [
      { command: "start", description: "Mulai dan buka game Mini Pancing" },
      { command: "help", description: "Bantuan bermain Mini Pancing" }
    ] });
    await telegramApi("setChatMenuButton", { menu_button: {
      type: "web_app", text: "🎣 Mainkan", web_app: { url: process.env.APP_URL }
    } });
    console.log("Bot Telegram aktif; tombol menu diarahkan ke Mini Pancing.");
  } catch (error) {
    console.error("Gagal menyiapkan menu bot Telegram:", error.message);
    return;
  }

  let offset = 0;
  while (true) {
    try {
      const updates = await telegramApi("getUpdates", {
        offset, timeout: 25, allowed_updates: ["message"]
      });
      for (const update of updates) {
        offset = update.update_id + 1;
        const message = update.message;
        const text = message?.text || "";
        if (!message?.chat?.id || !/^\/(start|help)(?:@\w+)?(?:\s|$)/i.test(text)) continue;
        const help = "🎣 Selamat datang di Mini Pancing!\\n\\nLempar kail, tunggu ikan menyambar, lalu tarik pada timing yang tepat untuk mendapat koin. Tekan tombol di bawah untuk mulai bermain.";
        await telegramApi("sendMessage", {
          chat_id: message.chat.id,
          text: help,
          reply_markup: { inline_keyboard: [[{
            text: "🎣 Mainkan Game", web_app: { url: process.env.APP_URL }
          }]] }
        });
      }
    } catch (error) {
      console.error("Polling bot Telegram:", error.message);
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }
}

httpServer.listen(PORT, () => {
  console.log(`Mini Pancing berjalan di port ${PORT}`);
  startTelegramBot();
});

