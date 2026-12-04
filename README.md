# Mini Pancing — Telegram Mini App Online

Starter project ini sudah mencakup:
- Login Telegram Mini App dengan validasi `initData` di server.
- Data pemain, koin, umpan, dan tangkapan disimpan di SQLite.
- API lempar kail, tarik ikan, beli umpan, dan leaderboard.
- Frontend mobile yang dibuka dari Telegram.

## 1. Buat bot Telegram
1. Buka Telegram dan chat `@BotFather`.
2. Jalankan `/newbot`, ikuti instruksi, lalu salin token bot.
3. Simpan token di `.env` sebagai `BOT_TOKEN`. Jangan pernah taruh token di file frontend.

## 2. Jalankan lokal
Perlu Node.js 20 atau lebih baru.

```bash
cp .env.example .env
# Isi BOT_TOKEN di .env
npm install
npm start
```

Buka `http://localhost:3000/health` untuk cek server. Untuk uji browser lokal tanpa Telegram, set `ALLOW_DEV_AUTH=true` dan `NODE_ENV` jangan `production`. Mode ini hanya untuk pengembangan.

## 3. Deploy
Deploy folder project ini ke hosting Node.js yang mendukung penyimpanan disk persisten (SQLite), misalnya VPS atau platform Node yang menyediakan persistent volume.
- Set environment variable `BOT_TOKEN` dan `APP_URL`.
- Pastikan `ALLOW_DEV_AUTH=false` atau tidak diset.
- Pasang domain HTTPS.
- Pastikan file `game.sqlite` berada pada persistent volume agar data tidak hilang saat restart/deploy.

## 4. Hubungkan Mini App ke bot
Integrasi bot sudah disertakan di server:
- Saat server hidup dengan `BOT_TOKEN` dan `APP_URL` HTTPS, server otomatis mengatur perintah `/start` dan `/help`.
- Tombol menu bot akan diatur menjadi **🎣 Mainkan**.
- Saat pemain mengirim `/start`, bot mengirim tombol **🎣 Mainkan Game** yang membuka Mini App.
- Bot memakai long polling Telegram; jangan jalankan beberapa salinan server dengan token yang sama. Jika bot sebelumnya memakai webhook, hapus/nonaktifkan webhook terlebih dahulu agar polling dapat berjalan.

Setelah deploy dan mengisi environment variable, buka bot lalu kirim `/start`.

## Catatan penting sebelum publik
- Ini fondasi MVP, belum mencakup pembayaran, penarikan uang, anti-bot lanjutan, panel admin, atau moderasi.
- Gunakan HTTPS dan simpan token bot hanya sebagai environment variable.
- Untuk skala besar/multi-instance, pindahkan SQLite ke PostgreSQL dan tambahkan rate limiting, logging, backup, serta proteksi abuse.
- Leaderboard saat ini diurutkan berdasarkan jumlah koin.

## 5. Keamanan token bot
- Token bot hanya boleh disimpan sebagai environment variable `BOT_TOKEN` pada hosting.
- Jangan masukkan token ke `public/`, HTML, JavaScript frontend, Git, atau chat.
- Jika token pernah terbagi, cabut melalui `@BotFather` dengan `/revoke`, lalu gunakan token pengganti.

## 6. Kamera dan screen sharing realtime
- Pemain menekan **Aktifkan Kamera** atau **Bagikan Layar** untuk memberi izin melalui prompt resmi browser/Telegram.
- Video dikirim peer-to-peer menggunakan WebRTC; server hanya menjadi signaling server dan tidak merekam video.
- Semua pemain yang membuka Mini App masuk ke satu lobi bersama. Setiap pemain di lobi dapat melihat siaran aktif pemain lain.
- Kamera memerlukan HTTPS dan dukungan `getUserMedia`. Screen sharing memerlukan dukungan `getDisplayMedia`, yang mungkin tidak tersedia di sebagian Telegram in-app browser/mobile WebView.
- Izin kamera dapat diingat browser setelah pemain mengizinkan, tetapi aplikasi tidak dapat menjamin izin hanya diminta sekali. Screen sharing umumnya memerlukan pemain memilih layar/jendela lagi setiap sesi melalui dialog sistem.
- Untuk produksi dengan banyak pemain, mesh WebRTC ini cocok untuk demo/kelompok kecil. Skala besar memerlukan SFU (misalnya mediasoup/LiveKit) dan TURN server untuk koneksi lintas jaringan yang lebih andal.


## Persetujuan kamera otomatis
- Pemain dapat mencentang persetujuan eksplisit untuk meminta kamera aktif saat masuk pada sesi berikutnya.
- Persetujuan disimpan di `localStorage` perangkat tersebut. Pemain dapat membatalkannya dengan menghapus centang.
- Browser/Telegram WebView tetap mengendalikan izin kamera; dialog izin sistem dapat tetap muncul dan akses dapat ditolak.
- Status kamera terlihat di panel media dan pemain dapat mematikannya kapan saja.
- Screen sharing tidak diaktifkan otomatis: browser mewajibkan tindakan pemain dan pemilihan layar/jendela melalui dialog sistem setiap kali.
- Preferensi ini bukan izin untuk merekam diam-diam. Aplikasi tidak menyimpan rekaman.
