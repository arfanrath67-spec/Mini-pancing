# Migrasi Mini Pancing ke Cloudflare Workers

Migrasi dilakukan bertahap pada branch `cloudflare-workers-migration`. Branch `main` tetap berisi server Node.js lama dan tidak diubah.

## Tahap 1 — kerangka Worker dan observability

- Worker entry point: `cloudflare/worker.js`.
- Static assets dilayani dari folder `public`.
- Tracing dan logs Workers diaktifkan di `wrangler.jsonc`.
- Endpoint `/health` tersedia.

## Tahap 2 — API game dan autentikasi Telegram

Sudah dipindahkan ke Worker + D1:

- Verifikasi Telegram Mini App `initData` menggunakan Web Crypto API.
- `GET /api/state`
- `POST /api/cast`
- `POST /api/reel`
- `POST /api/buy-bait`
- `GET /api/leaderboard`
- Skema D1 awal: `migrations/0001_initial_schema.sql` (players, catches, sessions).

Prepared statements dipakai untuk query yang menerima input. Klaim hasil tangkapan menghapus sesi sekali-pakai sebelum memberikan hadiah agar satu sesi tidak bisa diklaim berulang.

### Siapkan database D1

Belum ada database Cloudflare yang dibuat atau dihubungkan dari sini. Setelah login Cloudflare dari komputer yang memiliki Node.js:

1. Jalankan `npx wrangler login`.
2. Buat database dan binding yang sesuai konfigurasi:

   ```sh
   npx wrangler d1 create mini-pancing-db --binding DB --update-config
   ```

   Perintah ini membuat database D1 dan menambahkan binding `DB` beserta ID ke `wrangler.jsonc`.
3. Terapkan skema ke database lokal untuk pengujian:

   ```sh
   npx wrangler d1 migrations apply mini-pancing-db --local
   ```

4. Untuk database Cloudflare (remote), setelah memeriksa target database:

   ```sh
   npx wrangler d1 migrations apply mini-pancing-db --remote
   ```

5. Simpan token bot sebagai secret Worker, jangan masukkan token ke file Git:

   ```sh
   npx wrangler secret put BOT_TOKEN
   ```

6. Jalankan lokal dengan `npx wrangler dev`; setelah pengujian, deploy dengan `npx wrangler deploy`.

Referensi resmi: [D1 binding](https://developers.cloudflare.com/d1/worker-api/), [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/), [Wrangler D1 commands](https://developers.cloudflare.com/workers/wrangler/commands/d1/).

## Yang belum selesai

- Socket.IO lobby dan WebRTC signaling belum dipindahkan. Endpoint `/socket.io/` sementara mengembalikan HTTP 503. Tahap berikutnya perlu Durable Objects/WebSockets dan penyesuaian klien.
- Integrasi bot Telegram masih menggunakan polling di server Node lama. Perlu webhook Worker dan konfigurasi URL HTTPS sebelum diaktifkan.
- UI lama masih memuat klien Socket.IO; fitur kamera/lobi tidak berfungsi pada Worker sampai migrasi realtime selesai.
- Belum dilakukan deploy atau pengujian end-to-end di akun Cloudflare. Database ID, token bot, dan URL aplikasi harus dikonfigurasi oleh pemilik akun.

## Catatan keamanan

- Jangan pernah commit `BOT_TOKEN`; gunakan `wrangler secret put BOT_TOKEN`.
- Telegram `initData` diperiksa di server dan memiliki batas usia 24 jam.
- Jangan mengalihkan bot atau URL produksi sebelum API, D1, realtime, dan alur Telegram selesai diuji.
- Fitur AI-agent tracing tidak ditambahkan karena Mini Pancing adalah game, bukan AI agent. Workers tracing biasa sudah aktif.
