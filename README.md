# 9router-aktif

CLI untuk mengetes semua model provider di 9router lalu menyinkronkan model yang lolos ke combo `Aktif` di SQLite 9router.

## Syarat

- Node.js `>=22.5.0` (menggunakan `node:sqlite` dan `fetch` bawaan)
- 9router sedang berjalan dan database SQLite-nya dapat diakses

## Instalasi & Pemakaian

Install global:

```bash
npm install -g 9router-aktif
aktif
```

Atau jalankan langsung tanpa install global:

```bash
npx -p 9router-aktif aktif
```

## Cara Kerja

1. Membaca API key aktif dari tabel `apiKeys` di SQLite 9router (kecuali `NINE_ROUTER_KEY` diisi).
2. Mengambil daftar model dari `/v1/models`, melewati model dengan `owned_by === "combo"`.
3. Mengetes tiap model dengan request `POST /v1/chat/completions` (`ping`, `max_tokens: 16`).
4. Mengulang satu kali model yang gagal sementara (status `0`, `429`, atau `>= 500`).
5. Menyimpan daftar model yang membalas HTTP `2xx` ke combo bernama `Aktif` di tabel `combos` (buat baru jika belum ada). Jika tidak ada model yang lolos, combo tidak diubah.

## Variabel Environment

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `NINE_ROUTER_DB` | `%APPDATA%/9router/db/data.sqlite` (Windows) atau `~/.9router/db/data.sqlite` | Lokasi file SQLite 9router |
| `NINE_ROUTER_URL` | `http://127.0.0.1:20130/v1/models` | Endpoint daftar model 9router |
| `NINE_ROUTER_CHAT_URL` | Mengganti `/models` di `NINE_ROUTER_URL` menjadi `/chat/completions` | Endpoint tes chat completion |
| `NINE_ROUTER_KEY` | Diambil dari tabel `apiKeys` (`isActive = 1`) | Bearer token otorisasi |
| `NINE_ROUTER_TIMEOUT_MS` | `15000` | Timeout per request (ms) |
| `NINE_ROUTER_CONCURRENCY` | `8` | Jumlah tes model paralel |
| `NINE_ROUTER_MAX` | `0` | Batas jumlah model yang dites (`0` = semua) |

Contoh pemakaian dengan env:

```bash
NINE_ROUTER_URL=http://127.0.0.1:20130/v1/models NINE_ROUTER_CONCURRENCY=4 aktif
```

## Pengembangan

```bash
npm test
npm run aktif
```
