# Mini Pancing — versi game sederhana

Versi ini fokus pada game memancing single-player. Tidak memakai kamera, screen sharing, Socket.IO, atau multiplayer.

## Fitur
- Login Telegram Mini App dengan validasi `initData` di Worker
- Lempar kail dan tunggu ikan menyambar
- Mini-game timing untuk menarik ikan
- Koin, umpan, pembelian umpan, level, dan leaderboard
- Data pemain tersimpan di Cloudflare D1

## Deploy di Cloudflare

1. Pastikan database D1 bernama `mini-pancing-db` sudah ada dan ID-nya cocok dengan `wrangler.jsonc`.
2. Jalankan migrasi SQL dari folder `migrations` ke database D1 (remote).
3. Hubungkan repository GitHub ini ke Cloudflare Workers & Pages, pilih branch `mini-pancing-baru`, dan build/deploy menggunakan konfigurasi `wrangler.jsonc`.
4. Tambahkan Worker secret bernama `BOT_TOKEN` berisi token bot Telegram. Jangan simpan token di file atau kode frontend.
5. Setelah Worker aktif, uji alamat `/health`. Hasil yang diharapkan adalah JSON dengan `ok: true`.
6. Di BotFather, buat/atur Main Mini App atau menu button dengan URL HTTPS Worker yang sudah aktif.

## Catatan
- Game tidak bisa login jika dibuka langsung dari browser biasa; buka dari Mini App Telegram agar Telegram mengirim `initData`.
- Jangan aktifkan autentikasi demo di produksi.
- File `wrangler.jsonc` menggunakan ID database yang sudah ada di konfigurasi proyek; periksa lagi di dashboard Cloudflare sebelum deploy.
