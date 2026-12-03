# CHANGELOG UPDATE 09 — Permohonan Unban: Search, Filter Status, Pagination, dan Hapus Permohonan

Tahap ini hanya mengerjakan halaman `/admin/permohonan-unban`. Baseline = hasil UPDATE 08
(`Nutss_Update_08.zip`, yang dibangun dari `Nutss_11.zip`); ZIP ini = baseline + perubahan tahap ini.
Catatan UPDATE 08 dan sebelumnya dipertahankan di bawah file ini.

## Kondisi awal (hasil membaca kode, bukan asumsi)

- `GET /unban-requests` (admin) mengembalikan **seluruh** permohonan; tidak ada search, **filter status,
  maupun pagination** di halaman ini (yang ada: tabel + tombol Setujui/Tolak untuk status "Menunggu").
  Karena keduanya belum ada, keduanya **ditambahkan** (pagination wajib agar jumlah hasil search
  konsisten; filter status ditambahkan karena diminta untuk dipertahankan dan berkaitan dengan aturan hapus).
- **Endpoint DELETE belum ada** -> dibuat di seluruh lapisan (route, validator, controller, service, repository).
- Tabel `users` tidak punya kolom `username`; yang tampil sebagai "Nama User" adalah `users.nama_lengkap`,
  jadi "nama/username" dicari lewat `nama_lengkap` (bersama `email`).
- **Soft delete bukan pola sistem ini:** tidak ada kolom `deleted_at`/`is_deleted` di tabel mana pun dan
  semua hapus yang ada (kategori, banner, dst.) adalah hard delete. Maka hapus permohonan juga hard delete,
  tanpa migrasi skema. `unban_requests` hanya dirujuk oleh kolom miliknya sendiri; tidak ada tabel lain
  yang bergantung pada barisnya (notifikasi unban merujuk `userId`, bukan id permohonan).
- Lokasi `RowActions`: `frontend/components/shared/RowActions.tsx` (path `Nutss/components/...` pada brief
  tidak ada). Dialog konfirmasi: `frontend/components/ui/ConfirmDialog.tsx` — dipakai ulang tanpa diubah.

## Yang dikerjakan

### Backend
1. **Search + filter status + pagination** pada endpoint yang ada: `GET /api/v1/unban-requests?search=&status=&page=&limit=`.
   - `search`: cocok sebagian pada `users.nama_lengkap` ATAU `users.email`, case-insensitive (`ILIKE`).
     Relasi `users` di-join `!inner` saat ada search, sehingga baris yang tidak cocok tersaring **dan**
     tidak ikut `count` -> `meta.total/totalPages` selalu konsisten dengan hasil.
   - `status`: `menunggu | disetujui | ditolak` (lainnya -> 422). `page` >= 1, `limit` 1–100 (default 10).
   - Respons memuat `meta: { page, limit, total, totalPages }`. Urutan: terbaru dulu + `id` pemutus seri.
   - Keamanan input sama seperti UPDATE 08 (maks 100 karakter; `%` `_` `\` di-escape; nilai ber-kutip
     PostgREST sehingga koma/kurung/kutip tidak menjadi sintaks filter; karakter kontrol dibuang).
     Helper dipindah ke `utils/postgrestSearch.js` dan dipakai bersama `userRepository`.
2. **`DELETE /api/v1/unban-requests/:id`** (baru):
   - Middleware: `requireAuth` -> `requireRole("admin")` -> validasi `id` UUID -> controller.
     Urutan itu berarti non-admin selalu 403 (bukan 422), tanpa token 401, ID tidak valid 422.
   - **Aturan bisnis:** hanya permohonan yang **sudah diproses** (disetujui/ditolak) yang boleh dihapus.
     Permohonan "menunggu" -> **409** dan data tidak berubah: menghapusnya diam-diam akan membuang banding
     pengguna tanpa keputusan dan tanpa notifikasi; admin harus Setujui/Tolak dulu. ID tidak ada -> 404;
     hapus ulang ID yang sama -> 404.
   - Kondisi status juga ada di query DELETE itu sendiri (`status in (disetujui, ditolak)`), bukan hanya di
     service, supaya tidak ada celah balapan.
   - **Hanya baris `unban_requests` yang dihapus.** Akun pengguna (status banned/aktif tetap), notifikasi,
     dan transaksi tidak disentuh. Penghapusan dicatat di log (adminId, requestId, userId, status).
3. Approve/Reject tidak berubah perilakunya (validasi UUID untuk keduanya sengaja tidak ditambahkan
   — di luar permintaan).

### Frontend
- Kotak "Cari permohonan" (nama/username atau email; debounce 400 ms; maks 100 karakter; tombol X/Escape)
  + dropdown **Status** + pagination; mengubah kata kunci atau status kembali ke halaman 1 dengan satu
  request; request usang dibatalkan/diabaikan; ringkasan "Menampilkan x–y dari N permohonan".
- Loading (tabel redup + spinner), hasil kosong ("Permohonan tidak ditemukan" + "Reset pencarian & filter"),
  error API (pesan + "Coba lagi" dengan query yang sama + toast).
- **Hapus:** ikon hapus (`RowActions`) hanya pada permohonan yang sudah diproses. Klik membuka
  `ConfirmDialog` berisi **nama, email, tanggal, status, dan alasan permohonan**, plus penjelasan bahwa
  hanya data permohonan yang dihapus (akun & transaksi tidak terpengaruh) dan tidak bisa dibatalkan.
  - **Batal** menutup dialog tanpa request apa pun.
  - **Ya, Hapus**: tombol "Memproses..." dan Batal dinonaktifkan; submit ganda dicegah (kunci ref + state),
    sehingga satu klik/dobel-klik = satu request DELETE.
  - **Gagal:** data tabel tidak diubah, dialog tetap terbuka dengan pesan error dari server + toast,
    bisa dicoba lagi atau dibatalkan. Khusus 404 (sudah dihapus di tempat lain) daftar disinkronkan.
  - **Sukses:** dialog tutup, toast, daftar dimuat ulang dengan search/filter/halaman aktif; bila baris
    terakhir halaman dihapus, otomatis mundur ke halaman sebelumnya.
- Setujui/Tolak tetap berfungsi; setelahnya daftar dimuat ulang dengan search/filter aktif (baris dapat
  keluar dari filter status dengan benar).

## File yang berubah

Backend: `src/routes/unbanRequestRoutes.js`, `src/controllers/unbanRequestController.js`,
`src/services/unbanRequestService.js`, `src/repositories/unbanRequestRepository.js` (`findAll` diganti
`findPage`; tambah `deleteProcessedById`), `src/validators/unbanRequestValidator.js`,
`src/repositories/userRepository.js` (memakai helper bersama; perilaku sama), **baru:**
`src/utils/postgrestSearch.js`, `tests/unbanRequests.test.js`; `tests/fakePostgrest.js` diperluas
(tabel `unban_requests`, embed `users` dengan/ tanpa `!inner`, `users.or`, DELETE).
Tidak berubah: `middlewares/authMiddleware.js` (dipakai apa adanya), skema/migrasi.

Frontend: `services/unbanRequestService.ts` (`getAll` -> `getRequests`, tambah `remove`),
`features/admin/components/UnbanRequestManagementView.tsx`, **baru:** `tests/UnbanRequestManagementView.test.tsx`.
Tidak berubah: `app/admin/permohonan-unban/page.tsx`, `ConfirmDialog.tsx`, `RowActions.tsx`, `ProfileView`.

## Hasil pengujian

Backend — `cd backend && npm test`: **33/33 lulus** (16 UPDATE 08 + 17 baru). Memakai supabase-js dan Express
asli dengan peniru PostgREST/GoTrue (lihat catatan UPDATE 08). Dicakup: search nama, email, huruf besar/kecil,
hasil kosong, filter status (sendiri & digabung search), pagination + total konsisten, wildcard & injeksi
filter, validasi query (422), otorisasi daftar (401/403), error DB; DELETE: sukses (hanya baris itu hilang,
akun tidak berubah), hapus ulang 404, "menunggu" 409 + data tetap, ID tidak ada 404, **ID tidak valid 422 tanpa
query hapus**, **otorisasi (tanpa token 401, token ngawur 401, customer 403 termasuk dengan ID invalid;
tidak ada yang terhapus)**, dan kegagalan database 500 (data tetap, lalu berhasil setelah pulih).
Mutasi dicek: tanpa `!inner` 7 tes gagal; tanpa `requireRole` pada DELETE 2 tes gagal.

Frontend — `cd frontend && npm test`: **26/26 lulus** (11 UPDATE 08 + 15 baru): muat awal, debounce satu request,
filter status + reset halaman, reset halaman saat kata kunci berubah, pagination menjaga kata kunci, hasil kosong,
error daftar + Coba lagi, Setujui memuat ulang; tombol hapus hanya untuk yang sudah diproses, dialog berisi
identitas tanpa request DELETE, **Batal**, **Konfirmasi dengan loading + submit ganda = satu DELETE**, sukses,
**gagal (500) data tetap + retry**, 409, dan 404. `tsc --noEmit` bersih; `next build` berhasil.

## Batasan yang disengaja / perlu diketahui

- **Belum diuji terhadap Supabase/PostgreSQL sungguhan.** Terutama `!inner` + filter `users.or` pada relasi
  `unban_requests -> users` hanya diuji lewat peniru PostgREST. Mohon coba sekali: cari nama/email dan pastikan
  jumlah halaman benar.
- Hapus bersifat **permanen** (hard delete, sesuai pola sistem) dan tidak punya jejak riwayat selain log server.
  Jika ingin riwayat tetap ada, perlu kolom `deleted_at` + migrasi — tidak dilakukan.
- Aturan "hanya yang sudah diproses yang boleh dihapus" adalah keputusan saya (brief hanya menyebut
  "sesuai aturan bisnis"). Mudah dilonggarkan di `unbanRequestService.deleteRequest` bila ingin menghapus
  yang masih menunggu.
- Menghapus permohonan "ditolak" milik akun yang masih banned tidak menghalangi pengguna mengajukan lagi
  (sama seperti sebelumnya: permohonan baru boleh bila tidak ada yang "menunggu").
- Tidak ada seleksi/hapus massal (tidak diminta). `Pagination` bersama menampilkan semua nomor halaman.

## Isi & pengecualian ZIP (`Nutss_Update_09.zip`)

Proyek lengkap (baseline + UPDATE 08 + UPDATE 09). Dikecualikan: `.git/` (root dan backend), `node_modules/`,
`.next/`, `*.tsbuildinfo`, cache tes/coverage, file rahasia (`.env`, `.env.*`), dan seluruh `*.zip` lama.

---

# CHANGELOG UPDATE 08 — Manajemen User: Pencarian Pelanggan (username & email)

Tahap ini hanya mengerjakan halaman `/admin/pelanggan`. Baseline = `Nutss_11.zip` (ZIP terbaru yang
diterima); ZIP ini = baseline + perubahan tahap ini. Catatan tahap lama (UPDATE 07, 05, 02) dipertahankan
di bawah file ini.

## Kondisi awal (hasil membaca kode, bukan asumsi)

- `GET /users` (admin) mengembalikan **seluruh** pelanggan sekaligus; frontend menampilkannya tanpa batas.
- **Belum ada** search, filter, sorting, maupun pagination di halaman ini. Yang ada: kolom Nama, Email,
  Tanggal Bergabung, Status Akun (Aktif/Banned), Total Pesanan, Total Review, dan tombol Banned (modal alasan).
  Urutan tetap: pelanggan terbaru dulu. Karena filter/sorting tidak pernah ada, tidak ada yang perlu
  "dipertahankan" selain urutan tetap itu; pagination **ditambahkan** karena syarat konsistensi jumlah
  hasil tidak mungkin dipenuhi tanpanya.
- Tabel `users` **tidak punya kolom `username`**. Yang tampil sebagai "Nama" di halaman ini adalah
  `nama_lengkap`, maka **"username" dicari lewat `nama_lengkap`** (bersama `email`). Kalau nanti ada
  kolom username terpisah, cukup menambah satu kondisi di `userRepository.findCustomersPage`.

## Yang dikerjakan

1. **Endpoint yang ada diperluas, tidak ada endpoint baru:** `GET /api/v1/users?search=&page=&limit=`.
   - `search`: cocok sebagian pada `nama_lengkap` ATAU `email`, **case-insensitive** (`ILIKE` PostgreSQL).
   - `page` (default 1) dan `limit` (default 10, maksimal 100); respons kini memuat
     `meta: { page, limit, total, totalPages }`. `total` dihitung database (`count: exact`) dari filter yang
     SAMA dengan baris yang dikembalikan, jadi jumlah halaman selalu konsisten dengan hasil pencarian.
   - Urutan: `created_at` terbaru dulu + `id` sebagai pemutus seri, supaya halaman tidak saling tumpang
     tindih bila ada `created_at` kembar.
   - Pencarian dilakukan di database (bukan memfilter di JavaScript/browser).
2. **Keamanan input:**
   - Validator (`customerListValidator`): `search` harus string (bukan array), maksimal **100 karakter**;
     `page` bilangan bulat >= 1; `limit` 1–100. Pelanggaran -> HTTP 422.
   - Wildcard `%`, `_`, `\` di-escape sehingga dicocokkan sebagai teks biasa (mengetik `%` tidak
     menampilkan semua pelanggan).
   - Nilai dibungkus kutip PostgREST (`"..."` dengan `\` dan `"` di-escape) di dalam `.or(...)`, sehingga
     koma, kurung, titik, dan kutip yang diketik admin tidak bisa menjadi sintaks filter (tidak ada injeksi
     filter, mis. `x",role.eq.admin`). Tidak ada SQL mentah/penyambungan string ke SQL.
   - Karakter kontrol (termasuk NUL) dibuang, spasi dirapikan, dan kata kunci dipotong 100 karakter.
3. **Otorisasi:** tetap `requireAuth` + `requireRole("admin")` (tanpa token 401, token customer 403).
   Hanya `role = customer` yang dicari; akun admin tidak pernah muncul walau namanya cocok.
4. **Frontend (`CustomerManagementView`):**
   - Kotak "Cari pelanggan" (placeholder "Cari username atau email..."), tombol hapus (X) dan tombol
     Escape, `maxLength` 100.
   - **Debounce 400 ms** (hook `useDebouncedValue` yang sudah ada); pencarian server-side.
   - **Pagination direset ke halaman 1 saat kata kunci berubah, dengan satu request saja** (kata kunci dan
     halaman diubah dalam satu pembaruan state, tidak ada request dengan halaman lama).
   - Request usang dibatalkan (`AbortController`) dan respons usang diabaikan.
   - Loading: tabel redup + spinner + teks "Memuat..." selama request. Ringkasan
     "Menampilkan 1–10 dari 23 pelanggan untuk "kata"" memakai `meta.total` dari backend.
   - Hasil kosong: "Pelanggan tidak ditemukan" + tombol "Hapus pencarian" (atau "Belum ada pelanggan"
     bila memang tidak ada data). Tabel dan pagination disembunyikan.
   - Error API: kotak pesan error (pesan dari server bila ada, atau "Gagal memuat pelanggan") + tombol
     "Coba lagi" yang memakai kata kunci/halaman yang sama, plus toast. Data lama tidak dipajang sebagai
     hasil kata kunci baru.
   - Halaman di luar rentang (mis. data berkurang) otomatis mundur ke halaman terakhir.
   - **Aksi Banned dipertahankan:** setelah banned berhasil, daftar dimuat ulang dengan kata kunci dan
     halaman yang sedang aktif. Badge Status Akun, Total Pesanan, dan Total Review tidak berubah.

## File yang berubah

Backend
- `backend/src/repositories/userRepository.js` — `findAllCustomers` diganti `findCustomersPage` (satu-satunya
  pemakai adalah `userService.getAllCustomers`); helper normalisasi/escape/quote.
- `backend/src/services/userService.js` — `getAllCustomers({ search, page, limit })` mengembalikan `{ data, meta }`.
- `backend/src/controllers/userController.js` — membaca `search/page/limit` (hanya string) dan mengirim `meta`.
- `backend/src/validators/userValidator.js` — `customerListValidator`.
- `backend/src/routes/userRoutes.js` — memasang validator pada `GET /users` (otorisasi admin tidak berubah).
- `backend/package.json` — script `npm test` (`node --test`, bawaan Node, tanpa dependensi baru).
- **Baru:** `backend/tests/customerSearch.test.js`, `backend/tests/fakePostgrest.js`.

Frontend
- `frontend/services/userService.ts` — `getAllCustomers` diganti `getCustomers({ search, page, limit, signal })`
  + tipe `CustomerListMeta`.
- `frontend/features/admin/components/CustomerManagementView.tsx` — UI pencarian/pagination/loading/kosong/error.
- `frontend/package.json` + `package-lock.json` — script `npm test` dan devDependencies tes
  (`vitest`, `jsdom`, `@testing-library/react|user-event|jest-dom`, `@vitejs/plugin-react`).
  Tidak ada dependensi runtime yang berubah.
- **Baru:** `frontend/vitest.config.ts`, `frontend/tests/setup.ts`, `frontend/tests/CustomerManagementView.test.tsx`.

Tidak berubah: `app/admin/pelanggan/page.tsx`, `lib/apiClient.ts` (sudah meneruskan `params`/`signal` axios),
`components/shared/DataTable.tsx`, `components/ui/Pagination.tsx`, skema/migrasi database.

## Hasil pengujian

Backend — `cd backend && npm test`: **16/16 lulus.** Tes memakai `@supabase/supabase-js` dan Express asli,
dengan `fetch` diganti peniru PostgREST/GoTrue (`tests/fakePostgrest.js`) yang mem-parse `or=(...)` ber-kutip,
`ILIKE`, `order`, `limit/offset`, dan `count=exact` seperti PostgREST. Dicakup: cari username, cari email,
variasi huruf besar/kecil (nama dan email), admin tidak pernah muncul, hasil kosong, pagination (halaman
tidak tumpang tindih, total konsisten, halaman di luar rentang kosong), pagination + search (23 hasil -> 3
halaman), urutan stabil saat `created_at` kembar, wildcard `%`/`_`, karakter sintaks filter dan upaya
injeksi, trim/karakter kontrol, status banned tetap terkirim, validasi (101 karakter, page/limit tidak valid,
search array -> 422), otorisasi (401/403), dan kegagalan database (HTTP 500 terstruktur, lalu pulih).
Dicek juga bahwa tes benar-benar bisa gagal: menonaktifkan escape LIKE atau quoting membuat tes terkait gagal.

Frontend — `cd frontend && npm test`: **11/11 lulus** (`CustomerManagementView`): muat awal; debounce (satu
request, kata kunci ter-trim); batas 100 karakter; reset ke halaman 1 dengan satu request; pagination
mempertahankan kata kunci + hitungan "Menampilkan x–y dari N"; hasil kosong + hapus pencarian; "Belum ada
pelanggan"; kegagalan jaringan + "Coba lagi"; error 500 dengan pesan server; respons usang tidak menimpa hasil
terbaru; Banned tetap berfungsi dan memuat ulang dengan kata kunci aktif.
`tsc --noEmit` bersih dan `next build` berhasil.

## Batasan yang disengaja / perlu diketahui

- **Belum diuji terhadap Supabase/PostgreSQL sungguhan** (tidak ada akses dari sini). Perilaku `ILIKE`,
  escape `\`, dan quoting `.or()` diuji lewat peniru PostgREST, bukan database asli. Mohon uji sekali di
  environment Anda dengan nama/email berisi `%`, `_`, koma, dan kutip.
- **Perubahan kontrak:** `GET /users` kini berpagination (default 10 per halaman, maks 100) dan
  `userService.getAllCustomers` diganti `getCustomers`. Satu-satunya pemakainya di repo ini adalah halaman ini.
- Pencarian `ILIKE '%kata%'` tanpa indeks memindai tabel `users`; aman untuk ribuan baris. Bila jumlah
  pelanggan jauh lebih besar, pertimbangkan indeks `pg_trgm` — sengaja **tidak** ditambahkan (tidak diminta,
  mengubah skema).
- Komponen `Pagination` bersama menampilkan semua nomor halaman; dengan ratusan halaman barisnya akan panjang.
  Tidak diubah karena dipakai halaman lain.
- Proyek tidak punya konfigurasi ESLint (dan `next lint` sudah tidak ada di Next 16), jadi lint tidak dijalankan.
- Tidak dikerjakan: filter status/sorting kolom di halaman ini (tidak diminta, dan tidak pernah ada).

## Isi & pengecualian ZIP (`Nutss_Update_08.zip`)

Berisi proyek lengkap (baseline `Nutss_11.zip` + seluruh perubahan sebelumnya + UPDATE 08).
Dikecualikan: `.git/` (root dan backend), `node_modules/`, `.next/`, `*.tsbuildinfo`, cache tes/coverage,
file rahasia (`.env`, `.env.*`), dan seluruh `*.zip` lama.

---

# CHANGELOG UPDATE 07 — Laporan Transaksi: Search, Ekspor CSV Terpilih, Tiga Mode Analitik

Tahap ini hanya mengerjakan halaman Laporan Transaksi (`/admin/laporan-transaksi`). Baseline = ZIP
tahap sebelumnya (`Nutss_10.zip`); ZIP ini = baseline + perubahan tahap ini. Catatan tahap lama
(UPDATE 05, UPDATE 02) dipertahankan di bagian bawah file ini.

## Kondisi awal (hasil membaca kode, bukan asumsi)

- Halaman hanya menampilkan transaksi **berhasil dibayar** (`PAID_ORDER_STATUSES` =
  sudah_dibayar, diproses, dikemas, dikirim, selesai — daftar yang sama dengan Pendapatan Dashboard).
- **Belum ada** filter status, sorting, maupun search di halaman ini; yang ada: filter tanggal
  (rentang), pagination server-side, 4 kartu ringkasan, dan Export Excel (`.xlsx`).
- Model status: satu kolom `orders.status`. "Gagal" = `dibatalkan` (termasuk Midtrans deny/failure/cancel)
  dan `expired`; "refund" = `refund`. Tidak ada tabel/kolom refund atau diskon/voucher.

## A. Search

- Kotak "Cari Transaksi" di atas tabel; **debounce 400 ms** (hook `useDebouncedValue` yang sudah ada),
  pencarian **server-side** (param `search`), respons usang diabaikan.
- Yang dicari: ID transaksi (sebagian/penuh, `#A1B2C3D4` dari tabel juga bisa), nomor transaksi Midtrans
  (`payments.midtrans_order_id`), nama / email / nomor HP pelanggan. Case-insensitive, partial.
- Input diperlakukan sebagai teks biasa: wildcard `%`, `_`, `\` di-escape; nilai tidak pernah ikut menjadi
  sintaks filter PostgREST (kolom relasi dicari lewat query terpisah). Maksimal 100 karakter.
- Dipertahankan & berpadu dengan search: **filter tanggal, pagination, dan (baru) filter status + sorting**.
  Mengubah search/filter/sort otomatis kembali ke halaman 1 tanpa request ganda.
- Karena belum ada di halaman ini, saya menambahkan **filter status** (Berhasil Dibayar [default, = perilaku
  lama] / Menunggu Pembayaran / Gagal-Dibatalkan / Refund / Semua) dan **sorting** (Tanggal, Total Belanja;
  klik header). Kolom "Status Pesanan" (badge) ditambahkan karena tabel kini bisa memuat status selain dibayar.

## B. Ekspor CSV

- Checkbox per baris + checkbox "pilih semua di halaman ini" (indeterminate saat sebagian).
- Dua aksi yang jelas berbeda, masing-masing menampilkan jumlahnya:
  1. **Ekspor CSV terpilih (N)** — hanya yang dicentang di halaman saat ini (pilihan dikosongkan saat pindah
     halaman / ganti filter-search-sort agar "terpilih" tidak pernah merujuk baris yang tidak terlihat).
  2. **Ekspor CSV semua hasil filter (M)** — seluruh hasil filter aktif (tanggal + status + search + sort),
     bukan hanya halaman saat ini. Maksimal 10.000 transaksi per ekspor (di atasnya ditolak dengan pesan
     "persempit filter"; tombol dinonaktifkan di UI).
- Endpoint baru `POST /transaction-reports/export-csv` (body `{mode:"selected", ids}` atau
  `{mode:"filtered", filters}`), di belakang `requireAuth` + `requireRole("admin")`.
  Validasi backend: `mode` wajib valid; `ids` array 1–100 dan tiap elemen UUID; filter divalidasi sama dengan
  tabel. ID yang tidak ada diabaikan; semuanya tidak ada -> 404; hasil filter kosong -> 404.
- **Hanya membaca data** (SELECT). Tidak ada update/insert apa pun, jadi status pembayaran/pesanan tidak
  berubah (diverifikasi di tes: data identik sebelum & sesudah ekspor).
- Kolom: Nomor Transaksi (ID lengkap), Tanggal (UTC), Nama Pelanggan, Status Pesanan, Status Pembayaran,
  Metode Pembayaran, Jumlah Item, Produk (ringkasan "nama xQty"), Subtotal Produk, Ongkos Kirim, Total,
  Dihitung Sebagai Pendapatan (Ya/Tidak). Tidak ada kolom diskon/voucher (tidak ada di model).
- **Data pribadi:** email, nomor HP, dan alamat pengiriman **tidak diekspor**. Hanya nama pelanggan.
- **Kompatibel Excel:** BOM UTF-8, pemisah baris CRLF, angka polos (terbaca sebagai angka), field teks selalu
  diberi tanda kutip dan `"` digandakan; baris baru di dalam field diganti spasi. Baris pertama `sep=,`
  membuat Excel dengan pengaturan regional Indonesia (pemisah daftar `;`) tetap memecah kolom per koma.
  Konsekuensi: aplikasi lain yang bukan Excel akan melihat baris pertama `sep=,` sebagai data.
- **Formula injection:** field teks yang (setelah spasi di depan) diawali `=`, `+`, `-`, `@`, atau TAB diberi
  awalan `'` (contoh nama `=HYPERLINK(...)` menjadi `'=HYPERLINK(...)`).
- Export Excel (`.xlsx`) yang sudah ada **tidak diubah perilakunya**; hanya teks pada dialognya diperjelas
  (mengikuti filter tanggal, tanpa search/status) dan tidak lagi menampilkan jumlah dari kartu ringkasan lama.

## C. Tiga mode visualisasi (kanan atas area visualisasi)

Panel baru `TransactionAnalyticsPanel` memakai **Recharts** (sudah terpasang, di-lazy-load seperti Dashboard).
Satu endpoint baru `GET /transaction-reports/analytics` (admin) melayani ketiga mode dari **data aktual**.

- **Statistik** — Total Pendapatan, Transaksi Berhasil, Rata-rata Nilai Transaksi, Produk Terjual, lalu
  Menunggu Pembayaran / Gagal-Dibatalkan / Refund (jumlah + nilai) dan Tingkat Keberhasilan. Menggantikan
  4 kartu ringkasan lama.
- **Diagram** — tren per hari (rentang <= 92 hari) atau per bulan; pilihan metrik Pendapatan / Jumlah
  Transaksi; tanpa celah (hari kosong bernilai 0, ekor masa depan dipotong); tabel alternatif ("Lihat sebagai tabel").
- **Distribusi** — komposisi status (donut + tabel jumlah/porsi/nilai + rincian per status) dan komposisi
  metode pembayaran (bar; hanya transaksi berhasil).
- **Aturan pendapatan (sama dengan Dashboard):** hanya status "berhasil dibayar", nilai `grand_total`
  (termasuk ongkir, sama dengan Dashboard). Transaksi menunggu / gagal / refund dihitung **terpisah** dan
  **tidak** masuk pendapatan. "Nilai refund" adalah nilai transaksi berstatus refund, bukan nominal dana
  yang dikembalikan (model tidak menyimpan refund sebagian secara terpisah).
- **Filter tanggal konsisten:** panel analitik, tabel, dan ekspor memakai param tanggal yang sama dan fungsi
  rentang yang sama (`buildReportDateRange`). Analitik sengaja **tidak** ikut search/filter status tabel,
  supaya komposisi pending/gagal/refund tetap terlihat saat tabel difilter ke "Berhasil Dibayar".
- Data kosong: Statistik menampilkan nol + keterangan; Diagram/Distribusi menampilkan empty state.
  Error API: pesan + tombol "Coba lagi" (di panel dan di tabel, saling independen). Loading: skeleton.
- Aksesibilitas: tablist/tab/tabpanel dengan navigasi panah/Home/End; status tidak hanya lewat warna
  (selalu ada label + angka).

## Perbaikan terkait

- Agregasi analitik mengambil data per 1000 baris (`.range()`); query ringkasan lama berpotensi terpotong di
  batas 1000 baris PostgREST. Ringkasan lama (`meta.summary` pada `GET /transaction-reports`) dihapus dari
  respons karena digantikan endpoint analitik (frontend satu-satunya pemakainya) dan agar tiap pindah
  halaman/ketik search tidak menjalankan query agregat berat.

## File yang berubah

Backend (`backend/src/`): `constants/transactionReport.js` (baru), `utils/csv.js` (baru),
`repositories/transactionReportRepository.js`, `services/transactionReportService.js`,
`controllers/transactionReportController.js`, `validators/transactionReportValidator.js`,
`routes/transactionReportRoutes.js`.
Frontend: `features/admin/components/TransactionReportView.tsx`, `TransactionAnalyticsPanel.tsx` (baru),
`TransactionDistributionChart.tsx` (baru), `SalesChart.tsx` (props opsional; default = tampilan Dashboard
lama), `StatCard.tsx` (prop opsional `hint`), `components/shared/DataTable.tsx` (`header` boleh elemen),
`services/transactionReportService.ts`.
Tidak berubah: `TransactionDetailView.tsx`, `SortableDataTable.tsx`, `Pagination.tsx`, `orderController/
orderService/orderRepository` (halaman Pesanan), skema database (tidak ada migrasi baru).

## Hasil pengujian

Backend: router asli + validator + service + repository dijalankan dengan **Supabase tiruan di memori**
(bukan database sungguhan). Frontend: Chromium sungguhan (Playwright) terhadap **build produksi**
(`next build` + `next start`), API = backend asli di atas dengan data tiruan (29 transaksi: 25 dibayar,
1 pending, 2 gagal, 1 refund). Skrip uji tidak disertakan di ZIP.

| Pemeriksaan | Hasil |
|---|---|
| `tsc --noEmit` | Lulus, 0 error |
| `next build` | Sukses |
| Tes backend (40) | **40/40 lulus** |
| E2E browser (62) | **62/62 lulus** |

Cakupan backend: otorisasi (tanpa token 401, customer 403 untuk list/analitik/export-csv); search ID penuh,
`#`+8 karakter, nomor Midtrans, nama, email, HP, wildcard `_`/`%` literal; kombinasi search+tanggal+status;
sorting; pagination; validasi 422 (statusGroup, sortBy, panjang search, ID bukan UUID, 0 atau >100 ID,
mode salah); analitik (pendapatan hanya paid, benar untuk >1000 baris, tren = KPI, distribusi = KPI,
rentang kosong, granularity); CSV (BOM + `sep=,`, tanpa email/HP/alamat, formula injection, escape
kutip/koma/baris baru, dedupe ID, 404, batas 10.000 -> 400, data tidak berubah).
Cakupan browser: tiga mode chart + navigasi keyboard + posisi kanan atas; debounce (4 ketukan = 1 request);
semua jenis search; filter status; sorting; pagination 3 halaman; filter tanggal terkirim identik ke tabel
dan analitik; memilih 1 / banyak / semua / batal sebagian; indeterminate; pilihan reset saat pindah halaman;
ekspor terpilih (file CSV 1 dan 9 baris) vs semua hasil filter (25 baris, bukan 10); ekspor mengikuti
search+status; escape & formula injection lewat UI; ekspor tidak mengubah data; error API analitik dan tabel;
data kosong total; tanpa error console/halaman.

**Keterbatasan pengujian (jujur):**
- Supabase/PostgREST sungguhan **tidak** dijalankan. Sintaks `.or("id_text.ilike.*..*,user_id.in.(..),id.in.(..)")`
  dan `.ilike` dengan escape `\` mengikuti dokumentasi PostgREST tetapi perlu dicoba sekali pada database
  nyata. Pencarian ID sebagian memakai kolom `id_text` dari migrasi `20260723_add_orders_search_index.sql`
  (harus sudah dijalankan — sudah dipakai halaman Pesanan).
- Hanya Chromium yang diuji (tanpa Firefox/Safari, tanpa Excel/LibreOffice sungguhan: kompatibilitas Excel
  diverifikasi dari format file — BOM, `sep=,`, CRLF, kutip RFC 4180 — bukan dengan membuka di Excel).
- Tidak ada test suite bawaan proyek; ESLint tidak dijalankan (proyek tidak punya konfigurasi ESLint).

## Batasan yang disengaja / perlu persetujuan

1. **Tanggal memakai UTC** (konsisten dengan filter tanggal yang sudah ada): hari/bulan pada filter, tren, dan
   kolom "Tanggal (UTC)" di CSV mengikuti UTC, bukan WIB. Transaksi pukul 00:00–06:59 WIB tercatat pada
   tanggal UTC sebelumnya. Mengubahnya ke WIB menyentuh definisi filter di seluruh halaman (temuan yang sama
   seperti UPDATE 02) sehingga tidak saya lakukan.
2. Pencocokan identitas pelanggan pada search dibatasi **200 pelanggan/pembayaran** per kata kunci (menjaga
   panjang URL). Kata kunci yang terlalu umum menampilkan peringatan "hasil bisa belum lengkap".
3. Analitik membaca seluruh transaksi pada periode (per 1000 baris) lalu menjumlahkannya di server. Cukup
   untuk puluhan ribu transaksi; untuk skala jauh lebih besar sebaiknya dipindah ke fungsi SQL (butuh migrasi).
4. Ekspor "terpilih" hanya untuk halaman saat ini (maksimal 100, = ukuran halaman maksimum API).

## Isi & pengecualian ZIP (`Nutss_Update_07.zip`)

Berisi proyek terbaru lengkap (baseline `Nutss_10.zip` + seluruh perubahan sebelumnya + UPDATE 07).
Dikecualikan: `.git/` (root dan `backend/.git`), `node_modules/`, `.next/`, `*.tsbuildinfo` dan cache build
lain, file `.env` (`frontend/.env`, `backend/.env` — berisi nilai rahasia/konfigurasi lingkungan), serta ZIP
lama. Setelah ekstrak, jalankan `npm install` di `frontend/` dan `backend/`, lalu buat ulang file `.env` sendiri.
Tidak ada migrasi database baru pada tahap ini.

---

# CHANGELOG UPDATE 05 — Baris Terakhir Daftar Produk & Kategori Berada di Tengah

Tahap ini hanya mengerjakan alignment baris terakhir pada daftar produk (halaman Produk dan
Kategori Detail) dan grid "Jenis & Kategori". Baseline = ZIP tahap sebelumnya (`Nutss__9_.zip`);
ZIP ini = baseline + perubahan tahap ini. Catatan tahap lama (UPDATE 02) dipertahankan di
bagian bawah file ini.

## Layout aktual sebelum perubahan

- Halaman **Produk** (`app/(shop)/produk/page.tsx`) memakai `ProductShopView` dengan **CSS grid**
  `grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-4` -> item di baris terakhir menempel ke kiri.
- Halaman **Kategori Detail** (`app/(shop)/kategori/[id]/page.tsx`) memakai komponen yang sama,
  tetapi sudah memakai opsi `centerGrid` (flex + `justify-center`) dari tahap sebelumnya.
  Jadi di sana sudah terpusat, sedangkan halaman Produk belum -> perilakunya tidak konsisten.
- Grid **Jenis & Kategori** (`features/home/components/CategoryGrid.tsx`, tampil di Produk,
  `/kategori`, dan Beranda) memakai grid yang sama -> baris terakhir menempel ke kiri.
- `ProductCard` sendiri tidak diubah (hanya menerima `className` yang sudah didukung).

## Perubahan (3 file, semuanya frontend)

| File | Perubahan |
|---|---|
| `features/product/components/ProductShopView.tsx` | Daftar produk (dan skeleton loading) selalu memakai `flex flex-wrap justify-center gap-x-6 gap-y-10`; lebar card `w-[calc(50%-0.75rem)] sm:w-[calc(25%-1.125rem)]`. Prop `centerGrid` dihapus karena kini berlaku untuk semua pemakai komponen ini (Produk dan Kategori Detail), jadi tidak ada lagi dua perilaku berbeda. |
| `app/(shop)/kategori/[id]/page.tsx` | Menghapus prop `centerGrid` yang sudah tidak ada. |
| `features/home/components/CategoryGrid.tsx` | Grid diganti flex-wrap + `justify-center` dengan lebar item yang sama seperti kolom grid lama. |

**Cara kerja:** lebar tiap item dihitung sama persis dengan lebar kolom grid lama:
`(100% - (kolom - 1) x 1.5rem) / kolom` -> 2 kolom: `calc(50% - 0.75rem)`, 4 kolom:
`calc(25% - 1.125rem)`. Baris penuh identik dengan grid lama; baris yang tidak penuh
otomatis di tengah, apa pun jumlah produknya (tanpa hitungan jumlah di JS, tanpa
spacer/elemen kosong).

**Tidak berubah:** ukuran card, gap, jumlah kolom responsif (2 kolom mobile, 4 kolom mulai
`sm`), sidebar filter, filter mobile, sorting, pagination (8 produk per halaman), `ProductCard`,
`ProductSlider`/`ProductRail`, layout global, backend.

**Catatan tentang contoh di brief:** contoh target menunjukkan 6 produk per baris. Layout
aktual proyek 4 kolom (desktop) / 2 kolom (mobile), dan brief meminta jumlah kolom responsif
dipertahankan, jadi jumlah kolom tidak diubah. Contoh: 4 kolom dengan 7 produk -> baris 1 berisi
4, baris 2 berisi 3 dan berada di tengah. Kalau memang ingin 6 kolom, itu perubahan terpisah
yang perlu persetujuan.

## Hasil pengujian

Pengujian memakai Chromium sungguhan (Playwright) terhadap **build produksi**
(`next build` + `next start`) di salinan di luar folder proyek, dengan mock API lokal (bentuk
response sama dengan `productService`/`categoryService`). Skrip uji tidak disertakan di ZIP.

| Pemeriksaan | Hasil |
|---|---|
| `tsc --noEmit` | Lulus, 0 error |
| `next build` | Sukses (32 halaman) |
| Geometri layout, 1894 pemeriksaan | **1894/1894 lulus** |
| Kontrol negatif (grid lama, 5 produk) | Item terakhir tidak di tengah (pusat 483 vs container 864) -> uji memang mendeteksi masalahnya |
| Sorting (Harga Tertinggi) | Urutan berubah sesuai (Produk 1 -> Produk 5) |
| Filter sidebar (kategori), teks jumlah produk | Berfungsi; sidebar tetap 256 px |

Cakupan geometri: viewport 1440, 1024, 768 (4 kolom) dan 390 (2 kolom); halaman Produk dan
Kategori Detail dengan **1-8 produk**; total 9 dan 11 produk (halaman 1 penuh 8 item, halaman 2
menyisakan 1 dan 3 item); grid Jenis & Kategori dengan **1-9 kategori**. Tiap kasus memeriksa:
jumlah item, jumlah baris, isi tiap baris, lebar item = lebar kolom lama, gap horizontal 24 px,
baris penuh rata kiri-kanan container, baris terakhir tepat di tengah (toleransi 1,5 px),
urutan DOM tidak berubah, tidak ada overflow horizontal, tidak ada hydration error.

**Keterbatasan (jujur):**
- Hanya Chromium; Firefox/Safari tidak diuji. Data dari mock API (backend/Supabase asli tidak
  dijalankan), card tanpa foto (hanya geometri yang diuji, bukan tampilan gambar).
- Tinggi card bisa berbeda antar baris karena konten (mis. baris promo); tidak mempengaruhi
  alignment horizontal.
- ESLint tidak dijalankan: proyek tidak memiliki konfigurasi ESLint (sama seperti tahap lama).
- Saat build, `forgot-password` gagal bila variabel Supabase kosong; itu perilaku lama dan tidak
  terkait. Pengujian memakai nilai dummy.

## Isi & pengecualian ZIP (`Nutss_Update_05.zip`)

Dikecualikan: `.git/` (root dan `backend/.git`), `node_modules/`, `.next/`, `*.tsbuildinfo`
(cache build), file `.env` (`frontend/.env`, `backend/.env` — berisi nilai rahasia), folder
kosong salah-nama `backend/-p` (sisa lama), dan ZIP lama. Setelah ekstrak, jalankan
`npm install` di `frontend/` dan `backend/`, lalu buat ulang file `.env` sendiri.

---

# CHANGELOG UPDATE 02 — Periode Promo pada Card Produk & Perbaikan Klik Card

Tahap ini mengerjakan dua hal saja: (A) menampilkan periode promo pada card produk,
dan (B) memperbaiki bug card produk yang tidak bisa dibuka dengan mouse.
Fitur lain tidak disentuh. Baseline proyek = ZIP yang diunggah (`Nutss__6_.zip`);
belum ada tahap sebelumnya yang mengubah kode, jadi ZIP ini = baseline + perubahan tahap ini.

---

## B. Bug klik card — akar masalah (terbukti, bukan dugaan)

**Gejala:** card produk di section slider Beranda (Produk Terbaru / Terlaris / Rekomendasi,
yaitu saat produk > 4) tidak membuka halaman produk saat diklik mouse.

**Akar masalah:** `features/home/components/ProductSlider.tsx` memanggil
`setPointerCapture` **langsung pada `pointerdown`** (untuk fitur drag-to-scroll dengan mouse).
Begitu pointer "ditangkap" oleh track slider, Chromium mengirim event `click` ke track
(elemen penangkap), bukan ke `<a>` di dalam card. Akibatnya `<Link>` Next.js tidak pernah
menerima klik dan tidak menavigasi. Touch tidak terdampak karena kode memang melewati
`pointerType === "touch"` — itulah sebabnya gejalanya "khusus mouse".

**Bukan penyebab (sudah diperiksa pada kode aktual):** tidak ada overlay, `pointer-events`,
`z-index` penutup, nested link, maupun `stopPropagation`/`preventDefault` lain pada
`ProductCard`; `ProductCard` sudah berupa satu `<Link>` Next.js yang benar. Grid halaman
Produk / Kategori / Related Product (bukan slider) memang tidak pernah bermasalah.

**Perbaikan (`ProductSlider.tsx`):**
- Pointer baru ditangkap setelah mouse bergeser ≥ 5 px (`DRAG_THRESHOLD_PX`), yaitu hanya saat
  benar-benar drag. Klik biasa tidak pernah menangkap pointer.
- Hanya tombol kiri mouse yang memulai drag (`e.button !== 0`).
- Penahan klik sisa-drag kini hanya berlaku untuk klik mouse (`event.detail !== 0`) dan status
  drag selalu di-reset, sehingga **Enter pada card yang fokus (keyboard) tidak pernah terblokir**.
- Ditambah `onPointerCancel` dan `onDragStart` (cegah drag-and-drop native gambar/link yang
  membatalkan aliran pointer event di tengah drag).
- Tombol Prev/Next slider tidak diubah dan tetap berfungsi.

**`ProductCard.tsx` (bagian klik):** tetap satu `<Link>` semantik; hanya ditambah indikator
fokus keyboard (`focus-visible:outline`) agar akses keyboard terlihat. Saat ini card tidak
memiliki tombol aksi di dalamnya (wishlist ada di halaman Detail dan halaman Wishlist), jadi
tidak ada fungsi tombol yang perlu dipertahankan di card. Catatan di kode menjelaskan bahwa
tombol aksi di masa depan harus berupa elemen sibling, bukan di dalam `<Link>`.

---

## A. Tampilan periode promo

- Satu baris kecil (`text-[11px]`, abu-abu) **tepat di bawah baris harga** — posisi dipilih
  karena informasinya langsung terkait harga coret/harga promo; urutan elemen card lain
  tidak berubah.
- Format tanggal `DD/MM/YYYY` (sama dengan `formatDate` yang sudah dipakai proyek).
- Data memakai field aktual dari API: `promoMulai`, `promoSelesai`, `isPromoActive`
  (sudah dikirim backend lewat `productService.toResponse`; **tidak ada perubahan backend**).

| Kondisi | Tampilan |
|---|---|
| Promo aktif, mulai & selesai terisi | `Promo 15/10/2026 – 31/10/2026` |
| Promo aktif, hanya tanggal mulai | `Promo mulai 15/10/2026` |
| Promo aktif, hanya tanggal selesai | `Promo s/d 31/10/2026` |
| Promo belum dimulai | `Promo mulai 05/11/2026` (warna lebih pudar; harga normal tetap tampil) |
| Promo sudah berakhir | tidak tampil |
| Promo tanpa periode / tanpa harga promo | tidak tampil |
| Data tidak valid (tanggal rusak, atau mulai > selesai) | tidak tampil |

**Zona waktu:** `promo_mulai`/`promo_selesai` bertipe `date` (tanpa jam & zona waktu).
Tanggal disusun ulang dari teks `YYYY-MM-DD` tanpa `new Date()`, sehingga tidak bergeser satu
hari di zona waktu mana pun dan hasil server = browser (tidak ada hydration mismatch).
Rentang tanggal memakai spasi tak-terputus agar "–" tidak menggantung di ujung baris pada
card sempit.

**Tidak diubah:** `isPromoActive`, `getEffectivePrice`, perhitungan harga promo, dan seluruh
validasi promo di backend.

---

## File yang berubah (4 file, semuanya frontend)

| File | Perubahan |
|---|---|
| `frontend/features/home/components/ProductSlider.tsx` | Perbaikan akar masalah klik (lihat B). |
| `frontend/components/shared/ProductCard.tsx` | Baris periode promo di bawah harga; indikator fokus keyboard; dokumentasi. |
| `frontend/utils/promo.ts` | Tambah `getPromoPeriodLabel` (+ tipe `PromoPeriodLabel`); fungsi lama tidak berubah. |
| `frontend/utils/formatDate.ts` | Tambah `formatDateOnly` (format tanggal murni, aman zona waktu); fungsi lama tidak berubah. |
| `CHANGELOG_UPDATE.md` | File ini (baru). |

File backend yang diminta untuk diperiksa (`utils/promo.js`, `productController.js`,
`productService.js`, `productRepository.js`, migrasi `20260709_...promo_period.sql`) sudah
dibaca dan **tidak perlu diubah**: API sudah mengirim `promoMulai`, `promoSelesai`, dan
`isPromoActive`.

---

## Hasil pengujian

Pengujian browser memakai Chromium sungguhan (Playwright) terhadap **build produksi**
(`next build` + `next start`) dengan mock API lokal berisi 6 produk (aktif lengkap, belum mulai,
berakhir, aktif tanpa periode, hanya tanggal selesai, tanpa promo). Semua dijalankan di luar
folder proyek; skrip uji tidak disertakan di ZIP.

| Pemeriksaan | Hasil |
|---|---|
| Reproduksi bug pada kode ASLI (klik mouse card slider) | **Gagal menavigasi** (URL tetap `/`) — bug terkonfirmasi |
| `tsc --noEmit` | Lulus, 0 error |
| `next build` | Sukses (32 halaman) |
| E2E browser (24 cek) pada build produksi | **24/24 lulus** |
| Unit test util promo/tanggal (22 cek, termasuk kasus tepi) | **22/22 lulus** |

Rincian E2E yang lulus: klik mouse pada card slider membuka produk; drag mouse menggeser
slider (scrollLeft 0 → 306) tanpa membuka halaman; klik biasa sesudah drag tetap berfungsi;
Enter (keyboard) membuka produk, juga sesudah drag; tombol Prev/Next menggeser slider tanpa
navigasi; klik mouse pada grid halaman Produk; tap touch di viewport mobile 390 px; label
promo benar untuk keenam kondisi; label identik di zona waktu Asia/Jakarta,
America/Los_Angeles, Pacific/Kiritimati, dan UTC; tidak ada hydration error.

**Keterbatasan pengujian (jujur):**
- Backend/Supabase asli tidak dijalankan; data dari mock API dengan bentuk response yang sama
  dengan `productService.toResponse`.
- Hanya Chromium yang diuji (Firefox/Safari tidak). Touch diuji lewat `tap`; swipe jari di
  perangkat fisik tidak diuji (kode tidak mengubah jalur touch).
- ESLint tidak dapat dijalankan: proyek tidak memiliki file konfigurasi ESLint (dan
  `next lint` sudah tidak ada di Next 16). Konfigurasi tidak ditambahkan karena di luar lingkup.
- Tidak ada test suite bawaan proyek (`package.json` tidak punya script `test`).

---

## Temuan di luar lingkup (TIDAK diubah — butuh persetujuan)

1. **"Hari ini" promo memakai tanggal UTC** (`backend/src/utils/promo.js` dan
   `frontend/utils/promo.ts`: `new Date().toISOString().slice(0, 10)`). Untuk WIB (UTC+7):
   promo yang mulai hari ini baru aktif pukul 07:00 WIB, dan promo yang berakhir hari ini
   masih aktif sampai 06:59 WIB keesokan harinya. Keranjang & checkout memakai fungsi yang sama,
   jadi harga yang ditampilkan dan yang ditagih tetap konsisten; teks periode di card juga
   mengikuti aturan yang sama sehingga tidak bertentangan dengan harga. Kalau ingin batas
   promo mengikuti hari kalender WIB, perubahannya kecil tapi menyentuh aturan harga di
   backend, sehingga tidak saya lakukan tanpa instruksi.
2. Baris harga di `ProductCard` (`Rp 200.000  Rp 150.000`) sudah meluber di kolom 2-kartu pada
   layar ±390 px sebelum perubahan ini. Tidak diubah karena termasuk desain yang tidak terkait.

---

## Isi & pengecualian ZIP (`Nutss_Update_02.zip`)

Dikecualikan: `.git/` (root dan `backend/.git`), `node_modules/`, `.next/`, `*.tsbuildinfo`
(cache build), file `.env` (`frontend/.env` dan `backend/.env` — berisi nilai rahasia/konfigurasi
lingkungan), dan ZIP lama. Seluruh source code, konfigurasi non-rahasia, dan migrasi dipertahankan.
Setelah ekstrak, jalankan `npm install` di `frontend/` dan `backend/`, lalu buat ulang file `.env`
sendiri.
