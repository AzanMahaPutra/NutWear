# UPDATE 07 — Audit Akhir (Update 02–06)

Tahap ini adalah **audit, bukan fitur baru**. Baseline = `Nutss_Update_06.zip` (hasil ZIP yang diunggah).
Tidak ada baris kode produksi yang diubah — audit menemukan implementasi Update 02–06 sudah sesuai
klaim changelog masing-masing dan seluruh pengujian yang tercatat benar-benar bisa dijalankan ulang
dengan hasil yang sama. Satu-satunya perubahan isi ZIP di tahap ini adalah kebersihan paket (lihat
"Isi & pengecualian ZIP" di bawah) dan pembaruan dokumen ini.

## Area yang diaudit (sesuai permintaan)

1. Alignment daftar produk halaman Produk dimulai dari kiri (Update 02).
2. Filter warna dropdown checkbox + search nama/color ID (Update 02).
3. Tombol filter pada search bar Navbar memfilter hasil pakai filter halaman Produk (Update 03).
4. Search varian (ukuran/warna/SKU) di Card Form `/admin/produk` (Update 04).
5. Drag & drop urutan galeri produk (Update 05).
6. Suggestion produk pada search bar `/admin/review` (Update 06).

## Metode audit

- Membaca ulang kode yang benar-benar ada di repo untuk tiap area (bukan hanya daftar file di
  changelog lama): `ProductShopView.tsx`, `app/(shop)/produk/page.tsx`, `app/(shop)/kategori/[id]/page.tsx`,
  `CategoryGrid.tsx`, `ColorFilterDropdown.tsx`, `utils/colorFilter.ts`, `Navbar.tsx`,
  `SearchFilterPanel.tsx`, `features/product/utils/filterQuery.ts`, `VariantManager.tsx`,
  `utils/variantSearch.ts`, `ProductPhotoManager.tsx`, `ProductForm.tsx`, `utils/galleryOrder.ts`,
  migrasi `20261112_add_product_image_reorder_function.sql`, route/controller/service/repository
  `productRoutes.js`/`productController.js`/`productService.js`/`productRepository.js` untuk endpoint
  reorder, `hooks/useProductSuggestions.ts`, `utils/productSuggestion.ts`,
  `ProductSuggestionSearchInput.tsx`, `ReviewManagementView.tsx`, `reviewRepository.js`.
- Menjalankan ulang seluruh pengujian otomatis dan build dari nol (lihat hasil di bawah), bukan
  mengutip hasil lama.
- Memeriksa integrasi lintas layer: frontend memanggil endpoint yang benar-benar ada di backend
  (mis. `PATCH /products/:id/images/reorder`), dan endpoint tersebut diproteksi `adminOnly` +
  validator sebelum menyentuh database.
- Memeriksa keamanan: pencarian file untuk pola berbahaya (`dangerouslySetInnerHTML`, `eval`,
  `new Function`) pada seluruh `features/`, `hooks/`, `utils/`, `components/` — nihil. Highlight kata
  kunci pada suggestion produk dirender lewat pemecahan string ke elemen JSX (`splitByMatch`), bukan
  HTML mentah, sehingga aman dari injeksi. Fungsi SQL reorder galeri memakai parameter terikat
  (`uuid[]`), tidak ada string SQL yang disusun manual, dan hak eksekusi dicabut dari role
  `anon`/`authenticated` (hanya `service_role`).
- Memeriksa secrets: tidak ada file `.env*` di dalam ZIP yang diaudit; `.gitignore` di root, frontend,
  dan backend tetap mengecualikan `.env`; pencarian pola kredensial (`SECRET`, `API_KEY`, `PASSWORD`,
  `TOKEN`, `PRIVATE_KEY` diikuti nilai literal panjang) di seluruh source — nihil hasil.
- Memverifikasi isolasi alignment: halaman Produk memakai `itemAlign="start"`, halaman Kategori Detail
  tidak mengubah prop (`default: "center"`), dan grid "Jenis & Kategori" di Beranda (`CategoryGrid.tsx`)
  tidak memakai `ProductShopView` sama sekali (komponen terpisah) — sehingga perubahan alignment Produk
  dipastikan tidak merembet ke Kategori maupun Beranda.
- Memverifikasi konsistensi filter: `SearchFilterPanel` (popover/modal filter Navbar) memakai ulang
  komponen (`ProductFilterSidebar`) dan fungsi filter (`applyProductFilter`) yang **sama persis**
  dengan halaman Produk — bukan implementasi filter kedua yang terpisah — sehingga hasil filter dari
  search bar taut lurus dengan hasil di halaman Produk.
- Memverifikasi request suggestion review tidak berlebihan: `useProductSuggestions` men-debounce input
  (300ms di Review Admin) dan membatalkan/menandai respons usang lewat flag `cancelled` sebelum
  `setState`, sehingga satu jeda ketik = satu request dan hasil API yang datang belakangan tidak pernah
  menimpa hasil permintaan terbaru. `ProductSuggestionSearchInput` juga menonaktifkan hook
  (`enabled: !selectedProductId`) begitu produk dipilih, sehingga memilih produk tidak memicu request
  susulan.

## Temuan

**Tidak ditemukan bug fungsional, regresi, maupun celah keamanan baru** pada keenam area di atas.
Implementasi, pengujian, dan batasan yang dicatat di CHANGELOG_UPDATE Update 02–06 (di bawah entri ini)
diverifikasi akurat terhadap kode yang benar-benar ada di ZIP ini. Satu-satunya catatan kebersihan
(bukan bug) yang ditemukan dan diperbaiki pada tahap ini:

- Folder sisa `backend/-p` (folder kosong salah-nama, sudah disebut sebagai sisa lama sejak
  Update 05) **dikeluarkan dari ZIP final** tahap ini. Tidak ada kode yang bergantung padanya.
- `frontend/.next/` dan `frontend/tsconfig.tsbuildinfo` (hasil `next build`/`tsc` yang dijalankan
  selama audit ini) dibersihkan sebelum pengepakan ZIP; keduanya adalah output build yang dibuat
  ulang otomatis oleh `next build`/`npm run build`, bukan bagian dari source.

Catatan "Temuan di luar lingkup (TIDAK diubah)" yang sudah ada di tiap entri Update 02–06 di bawah
(mis. `pageSize` string-concatenation di `productRepository.findAll` untuk halaman ≥2, cover galeri di
beberapa tempat lain yang belum tie-break galeri-dulu, dll.) **tetap tidak diubah** pada tahap audit
ini karena berada di luar enam area yang diminta dan mengubahnya berisiko menyentuh perilaku yang
tidak diminta untuk disentuh.

## Hasil pengujian (dijalankan ulang dari nol pada tahap audit ini)

| Pemeriksaan | Hasil |
|---|---|
| `backend: npm install` | Sukses, 238 package |
| `backend: npm test` (`node --test tests/*.test.js`) | **84/84 lulus** |
| `frontend: npm install` | Sukses, 566 package |
| `frontend: npx tsc --noEmit` | Lulus, 0 error |
| `frontend: npx vitest run` (seluruh suite) | **182/182 lulus**, 12 file |
| `frontend: npx next build` (env dummy via variabel shell) | Sukses — 32 route, termasuk `/admin/produk`, `/admin/review`, `/produk`, `/kategori/[id]` |
| `frontend: eslint` | **Tidak dapat dijalankan** — proyek tidak memiliki file konfigurasi ESLint (`.eslintrc*`/`eslint.config.*`); `next lint` juga tidak berfungsi tanpa konfigurasi tersebut. Kondisi ini sudah ada sejak Update 02 dan bukan sesuatu yang perlu "diperbaiki" oleh audit ini (membuat konfigurasi ESLint = fitur baru yang tidak diminta) |

Tidak ada dependency baru yang ditambahkan pada tahap audit ini (`package.json`/`package-lock.json`
kedua proyek tidak diubah).

## Keterbatasan audit ini (jujur)

- Tidak ada riwayat Git di dalam ZIP (`.git/` tidak ada di root/`backend`/`frontend`), sehingga "file
  yang benar-benar berubah per tahap" diverifikasi dengan membaca ulang isi file saat ini dan
  mencocokkannya ke klaim tiap entri CHANGELOG_UPDATE Update 02–06 (lihat "Metode audit" di atas),
  bukan dengan `git diff` antar tahap.
- Sama seperti seluruh tahap sebelumnya: tidak ada akses ke instance Supabase/PostgreSQL maupun
  browser (Chromium) sungguhan di lingkungan audit ini, sehingga verifikasi visual
  desktop/mobile langsung di browser dan uji migrasi SQL terhadap Postgres sungguhan **tidak diulang**
  pada tahap ini — audit mengandalkan hasil pengujian terdahulu (unit/integration test Postgres 16 di
  Update 05) yang sudah tercatat lulus, ditambah pembacaan kode SQL migrasi secara manual (lihat
  "Metode audit" di atas) untuk memastikan tidak ada regresi.

## Isi & pengecualian ZIP (`Nutss_Update_07_Final.zip`)

Berisi proyek terbaru lengkap (baseline ZIP yang diunggah + seluruh perubahan Update 02 s/d Update 06,
tanpa ada yang dikembalikan ke kondisi awal). Dikecualikan: `.git/` (tidak ada di proyek ini),
`node_modules/`, `.next/`, `dist/`, `build/`, cache & `coverage/`, `*.tsbuildinfo`, folder sisa
`backend/-p`, file `.env`/`.env.local`/secret/token/kredensial (tidak ada di proyek ini), dan seluruh
ZIP hasil tahap sebelumnya. Migrasi SQL (termasuk
`20261112_add_product_image_reorder_function.sql` dari Update 05) dan seluruh konfigurasi non-rahasia
dipertahankan. Setelah ekstrak: jalankan `npm install` di `frontend/` dan `backend/`, buat ulang file
`.env` sendiri di kedua folder, dan — bila belum pernah dijalankan — jalankan migrasi SQL
`20261112_add_product_image_reorder_function.sql` di Supabase SQL Editor (aman diulang) agar simpan
urutan galeri berfungsi.

---

# CHANGELOG UPDATE 06 — Suggestion Produk pada Search Bar Review Admin (`/admin/review`)

Hanya mengerjakan tahap ini. Baseline = hasil Update 05 (`Nutss_Update_05.zip`); ZIP ini = baseline + Update 06.
Catatan Update 05 dan sebelumnya dipertahankan di bawah. **Tidak ada migrasi SQL baru, tidak ada dependency baru, tidak ada perubahan backend.**

## Kondisi awal (hasil membaca kode)

- Search bar review (`ReviewManagementView`) adalah `<input>` biasa: teks di-debounce 300ms lalu dikirim sebagai `search` ke `GET /reviews`.
  Backend (`reviewRepository.findAll`) mencocokkan `search` secara sebagian (ilike) ke **Nama Produk, SKU, atau Nama User**.
- `GET /reviews` **sudah mendukung `productId`** (kecocokan persis) dan `reviewService.getAll` sudah menerimanya, tetapi UI belum memakainya sejak
  dropdown "Produk" lama diganti search bar.
- **Suggestion di halaman user ada di `Navbar.tsx`, tetapi bukan komponen yang bisa dipakai ulang**: logikanya inline (debounce 400ms ->
  `productService.getAll({ search, pageSize })` -> state loading/error/kosong). Hanya 5 hasil, tanpa scroll, item berupa tautan ke halaman detail
  produk, dan suggestion hanya ada di search bar desktop. Tidak ada komponen/hook autocomplete lain di proyek.
- Endpoint produk yang tersedia dan dipakai: `GET /products?search=&categoryId=&pageSize=` (publik; `search` = ilike `nama_produk`; hanya produk
  `is_active = true`). **Tidak ada endpoint baru yang dibuat.**

## Yang dikerjakan

1. **Reuse, bukan duplikasi** — logika suggestion Navbar diekstrak menjadi hook `hooks/useProductSuggestions.ts` (debounce, Product API, pembatalan
   request usang, state `isFetching`/`isPending`/`isError`, opsi `limit`/`fetchSize`/`categoryId`/`refine`). **Navbar kini memakai hook yang sama**
   dengan perilaku identik (pageSize 5 tanpa filter; 100 lalu disaring `applyProductFilter` + 5 teratas saat filter aktif). 16 tes Navbar yang sudah ada
   lulus tanpa diubah.
2. **Komponen baru `ProductSuggestionSearchInput`** (menggantikan `<input>` inline di `ReviewManagementView`, tampilan input tetap sama):
   - Suggestion muncul setelah admin berhenti mengetik (300ms, sama dengan debounce pencarian review). Satu request per jeda, bukan per ketikan.
   - Daftar **dapat di-scroll** (`max-h-60` mobile / `sm:max-h-72` desktop, `overflow-y-auto`, `overscroll-contain`); diminta sampai 30 produk dari API dan
     bila total lebih banyak tampil "Menampilkan 30 dari N produk. Ketik lebih spesifik untuk mempersempit."
   - Item menampilkan **hanya yang perlu**: thumbnail kecil, nama (bagian yang cocok di-bold), kategori, dan SKU (SKU varian pertama — sama dengan yang
     tampil di kolom Produk tabel review). Harga, stok, dan data lain **tidak** dipakai/ditampilkan.
   - **Nama serupa dibedakan** lewat kategori + SKU; bila nama + kategori + SKU sama persis, ditambah akhiran `ID …xxxxxx`.
   - State: "Mencari produk...", pesan error khusus (bukan "tidak ada produk") yang menjelaskan pencarian teks tetap berjalan, dan pesan hasil kosong.
   - Menutup saat: memilih produk, Esc, Tab/fokus pindah, klik/sentuh di luar, Enter tanpa memilih, teks dikosongkan, Reset Filter.
   - Keyboard (↑ ↓ Enter Esc) dengan ARIA combobox/listbox (`aria-activedescendant`); mouse-down pada daftar tidak mencuri fokus input (aman di Safari/sentuh).
   - Suggestion mengikuti **Filter Kategori** yang sedang aktif (dikirim sebagai `categoryId` ke Product API, disaring di backend).
3. **Memilih produk = filter `productId`, bukan pencocokan teks.** Search bar terisi nama produk, dan review diambil dengan `productId` produk itu.
   Dengan begitu "Kaos Polos" tidak ikut menarik "Kaos Polos Premium"/"Kaos Polos Oversize" (yang akan terjadi bila nama dipakai sebagai teks ilike).
   Catatan "Menampilkan ulasan khusus produk X (SKU …)" tampil di bawah search bar.
4. **Search tanpa memilih suggestion tidak berubah**: teks tetap dikirim sebagai `search` (Nama Produk/SKU/Nama User). Mengubah teks setelah
   memilih produk melepas pilihan dan kembali ke pencarian teks. Filter Rating, Kategori, Reset Filter, dan moderasi tetap bekerja bersama (AND).
5. **Perbaikan kecil terkait**: pengambilan review di `ReviewManagementView` kini membatalkan respons usang (sebelumnya respons lama yang selesai belakangan
   bisa menimpa hasil terbaru — makin relevan karena memilih produk memicu request cepat berturutan). Filter yang diterapkan dipisah dari teks ketikan
   (`appliedSearch`/`appliedProductId`) sehingga memilih produk tidak memicu request ganda dan melepas pilihan tidak sempat menampilkan hasil teks usang.
   Teks "Belum ada ulasan untuk produk ini." tampil bila produk terpilih belum punya ulasan.

## File yang diubah / ditambah

Frontend: `hooks/useProductSuggestions.ts` (baru), `utils/productSuggestion.ts` (baru),
`features/admin/components/ProductSuggestionSearchInput.tsx` (baru), `tests/ReviewProductSuggestion.test.tsx` (baru),
`features/admin/components/ReviewManagementView.tsx` (diubah), `components/layout/Navbar.tsx` (diubah: memakai hook bersama).
Backend: tidak ada. `CHANGELOG_UPDATE.md` diperbarui.

## Hasil pengujian (benar-benar dijalankan)

| Pemeriksaan | Hasil |
|---|---|
| Frontend `tsc --noEmit` | Lulus, 0 error |
| Frontend `vitest run` (seluruh suite) | **182/182 lulus** (160 lama + 22 baru), 12 file |
| Tes Navbar lama (`SearchFilter.test.tsx`) setelah refactor ke hook bersama | 16/16 lulus, tanpa perubahan pada tesnya |
| `next build` (env dummy lewat variabel shell) | Sukses, `/admin/review` ikut terbangun |
| Backend `npm test` (tidak diubah, sebagai baseline) | 84/84 lulus |
| Cek sensitivitas: (1) memilih produk memakai teks bukan `productId`, (2) pembatalan respons usang di hook dimatikan, (3) `preventDefault` mouse-down dihapus | 6 / 1 / 1 tes gagal; dipulihkan -> 22/22 lulus |

Skenario yang diminta (`tests/ReviewProductSuggestion.test.tsx`, `ReviewManagementView` asli; service produk & review di-mock dengan "server" palsu yang
meniru backend: ilike nama, `categoryId`, `pageSize`, `productId` persis, `search` nama/SKU/user): nama produk dengan hasil suggestion (1 request untuk
4 ketikan); data yang tampil hanya nama/kategori/SKU; 45 produk "Hoodie" (30 tampil, area scroll, info "30 dari 45"); produk kembar dibedakan ID;
memilih suggestion (field terisi, daftar tertutup, hanya review produk itu, `productId` terkirim tanpa `search`, tidak ada request ganda setelah debounce);
"Kaos Polos" vs "Kaos Polos Premium"/"Oversize" tidak tercampur; search tanpa memilih (Enter, SKU, nama user) tetap seperti semula; mengubah teks setelah
memilih; hasil kosong; error API produk; respons usang diabaikan; suggestion mengikuti Filter Kategori; menutup via Esc/klik luar/Tab/Reset Filter/teks
dikosongkan; keyboard; tap sentuh dan sentuh di luar; kelas responsif; kombinasi dengan filter rating (AND).

**Keterbatasan (jujur):**
- **Tampilan desktop vs mobile tidak diverifikasi di browser sungguhan** (Chromium Playwright tidak dapat diunduh di lingkungan ini; jsdom tidak punya layout).
  Yang diuji: interaksi sentuh (tap, sentuh di luar), perilaku fokus, dan kelas responsif (lebar panel = lebar input di mobile, `sm:w-[26rem]` di desktop,
  tinggi daftar dibatasi). Bahwa daftar benar-benar menggulir secara visual dan tidak terpotong oleh keyboard layar belum dilihat langsung.
- **Suggestion hanya untuk produk aktif** (`GET /products` publik memfilter `is_active = true`). Review milik produk yang sudah dinonaktifkan tidak
  punya suggestion; tetap bisa ditemukan lewat pencarian teks nama/SKU. Memperbaikinya butuh perubahan backend (mis. parameter khusus admin) — tidak dilakukan.
- Suggestion hanya mencocokkan **nama produk**; pencarian SKU/nama pengguna tetap lewat teks tanpa suggestion.
- Bila produk terpilih dan Filter Kategori kemudian diganti ke kategori lain, hasilnya kosong (AND, sama seperti filter lain); pilihan tidak dilepas otomatis.
- Product API mengembalikan payload penuh (gambar, varian, rating) per produk; frontend hanya memakai 4 field. Tidak ada endpoint ringan yang tersedia.
- ESLint tidak dijalankan (proyek tidak punya konfigurasi ESLint).

## Temuan di luar lingkup (TIDAK diubah)

1. `productRepository.findAll`: `pageSize` dari query string berupa string; `to = from + pageSize - 1` menjadi penggabungan string untuk `page >= 2`
   (mis. `50 + "50"`), sehingga rentang `range` terlalu besar. Pemakaian saat ini (halaman 1) tidak terdampak, termasuk fitur ini.
2. Search bar mobile di Navbar halaman user tidak punya dropdown suggestion (hanya desktop); tidak diubah.

---

# CHANGELOG UPDATE 05 — Drag & Drop Urutan Galeri Produk (Card Form `/admin/produk`)

Hanya mengerjakan tahap ini. Baseline = hasil Update 04 (`Nutss_Update_04.zip`); ZIP ini = baseline + Update 05.
Catatan Update 04 dan sebelumnya dipertahankan di bawah.

## PENTING sebelum dipakai: jalankan migrasi SQL baru

`backend/src/database/migrations/20261112_add_product_image_reorder_function.sql` harus dijalankan di Supabase SQL Editor
(aman diulang; tidak mengubah tabel/data). Tanpa itu, drag & drop tetap tampil tetapi **menyimpan urutan akan gagal**
(toast error, urutan tetap tertahan di form, tidak ada data rusak).

## Kondisi awal (hasil membaca kode)

- Galeri dikelola `ProductPhotoManager.tsx` (di dalam `ProductForm.tsx`). "Galeri umum" = foto tanpa `warna`;
  "foto utama per warna" = foto dengan `warna` (1 per warna) dan tidak ikut galeri.
- Urutan disimpan di kolom `product_images.sort_order`. **Backend belum punya endpoint untuk mengubah urutan** (hanya upload
  dengan `sortOrder` awal dan hapus). Foto diunggah/dihapus langsung ke API, tidak lewat submit form produk.
- `package.json` sudah punya `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` (dipakai `SortableDataTable`).
  **Tidak ada dependency baru.** Pola reorder atomik (fungsi Postgres + RPC) sudah ada untuk banner; dipakai ulang.
- Aturan cover: Card Produk, Navbar, dan meta halaman detail memakai `images[0]` dari API (diurutkan `sort_order` di
  `productService.toResponse`). Foto warna diunggah dengan `sort_order` 0, **sama dengan foto galeri pertama** -> saat seri,
  cover bisa berupa foto warna secara acak (sudah begitu sebelum update ini) dan tidak akan mengikuti urutan galeri hasil drag & drop.
- Bug kecil terkait: upload galeri memakai `sortOrder = jumlah foto`. Hapus foto di tengah lalu unggah lagi menghasilkan
  `sort_order` ganda (urutan tersimpan jadi ambigu).

## Yang dikerjakan

**Frontend**
1. `ProductPhotoManager.tsx` (komponen yang sudah ada): galeri umum kini bisa diurutkan dengan `@dnd-kit` (grid, `rectSortingStrategy`).
   Handle ⋮⋮ di pojok foto (hanya handle yang men-drag, tombol hapus/pasangan tetap aman). Mouse, sentuh, **dan keyboard**
   (fokus handle -> Spasi/Enter angkat, panah pindah, Spasi/Enter jatuhkan, Esc batal) + pengumuman screen reader berbahasa Indonesia.
2. **Kontrol alternatif**: tombol panah kiri/kanan per foto (geser 1 posisi) tanpa perlu drag. Badge "Cover" pada foto pertama.
3. Urutan visual berubah langsung. Urutan baru disimpan di **state form** (`galleryOrder` di `ProductForm`, berupa daftar id),
   bukan dengan menulis ulang `sortOrder` di data gambar -> tambah/hapus foto atau data yang dimuat ulang tidak bisa membuat foto ganda/hilang
   (foto baru otomatis di akhir; id yang sudah dihapus diabaikan).
4. Urutan dikirim ke backend **saat produk disimpan** ("Simpan Perubahan") dan juga saat klik "Selesai": satu request
   `PATCH /products/:id/images/reorder`, **hanya bila urutan memang berbeda** dari yang tersimpan (memindah lalu mengembalikan = tanpa request).
   Tidak ada upload ulang. Bila gagal: toast error, modal tidak ditutup, urutan tetap di form untuk dicoba lagi. Bila produk gagal disimpan,
   urutan tidak dikirim.
5. Indikator "Urutan galeri sudah diubah tetapi belum disimpan" + tombol "Batalkan perubahan urutan". Drag & tombol dikunci saat
   upload/hapus/simpan sedang berjalan.
6. Upload galeri kini memakai `sortOrder = max + 1` (bukan jumlah foto) agar tidak ada `sort_order` ganda.
7. `utils/galleryOrder.ts` (baru; fungsi murni), `productService.reorderGalleryImages`.

**Backend**
8. Migrasi `reorder_product_images(p_product_id, p_ids)` (atomik, satu transaksi, baris dikunci): `sort_order` = posisi array,
   hanya untuk foto galeri umum produk itu. Menolak daftar kosong/ganda (400), id bukan foto galeri produk ini / daftar tidak lengkap (409).
   Foto warna, produk lain, `image_url`, dan `image_path` tidak tersentuh. `EXECUTE` hanya untuk `service_role`.
9. `PATCH /api/v1/products/:id/images/reorder` (admin saja) + validator; mengembalikan seluruh `images` produk.
   Body: `{ "orderedIds": ["<id foto galeri>", ...] }` — SEMUA foto galeri dalam urutan akhir.
10. `productService.toResponse`: bila `sort_order` sama, **foto galeri didahulukan dari foto warna** (aturan cover tetap `images[0]`,
    kini deterministik = foto galeri pertama). `sort_order` yang berbeda tetap menentukan urutan seperti biasa.

Tidak berubah: struktur payload produk (`variants`/`images` tidak dikirim saat simpan produk), validasi form, tambah/hapus foto,
foto utama per warna, pasangan produk per foto, `VariantManager`, tampilan Card Form di luar area galeri.

## File yang diubah / ditambah

Frontend: `features/admin/components/ProductPhotoManager.tsx` (diubah), `features/admin/components/ProductForm.tsx` (diubah),
`services/productService.ts` (diubah), `utils/galleryOrder.ts` (baru), `tests/GalleryReorder.test.tsx` (baru).
Backend: `src/database/migrations/20261112_add_product_image_reorder_function.sql` (baru), `src/repositories/productRepository.js`,
`src/services/productService.js`, `src/controllers/productController.js`, `src/validators/productValidator.js`, `src/routes/productRoutes.js`
(diubah), `tests/productImageReorder.test.js` (baru), `tests/integration/productImageReorder.postgres.test.js` (baru),
`tests/adminAccess.test.js` (endpoint baru masuk daftar audit admin). `CHANGELOG_UPDATE.md` diperbarui.

## Hasil pengujian (benar-benar dijalankan)

| Pemeriksaan | Hasil |
|---|---|
| Frontend `tsc --noEmit` | Lulus, 0 error |
| Frontend `vitest run` (seluruh suite) | **160/160 lulus** (133 lama + 27 baru), 11 file |
| Backend `npm test` | **84/84 lulus** (termasuk 10 tes baru + audit otorisasi admin untuk endpoint baru) |
| Tes integrasi SQL pada PostgreSQL 16 sungguhan | **4/4 lulus** |
| `next build` (env dummy lewat variabel shell) | Sukses, `/admin/produk` ikut terbangun |
| Cek sensitivitas: simpan-urutan dimatikan / `sortOrder` upload dikembalikan | 9 tes / 1 tes gagal; dipulihkan -> 27/27 lulus |

Skenario yang diminta (`tests/GalleryReorder.test.tsx`, melalui `ProductForm` + `ProductPhotoManager` asli, service di-mock dengan "server" palsu
yang meniru endpoint): mengubah posisi beberapa foto; awal -> akhir dan akhir -> awal; tambah foto lalu ubah urutan (foto baru `sortOrder` max+1,
tersimpan lengkap, upload hanya 1x); hapus foto setelah ubah urutan (tidak duplikat/hilang, urutan sisa tersimpan); simpan produk (reorder 1x dengan
daftar benar, payload produk tanpa `images`); membuka kembali produk (urutan & badge Cover benar); urutan kembali ke semula = tanpa request;
"Selesai" ikut menyimpan; reorder gagal (modal tetap terbuka, coba lagi berhasil); produk gagal disimpan = urutan tidak dikirim; validasi form gagal =
tanpa request; **tidak ada `uploadImage`/`removeImage` akibat reorder**; foto warna tidak pernah ikut dikirim; store daftar produk menerima urutan baru.
Drag keyboard memakai dnd-kit **asli** di jsdom (angkat -> panah -> jatuhkan, dan Escape membatalkan).
SQL (PG16): reorder valid, daftar kosong/ganda/id foto warna/id produk lain/daftar tidak lengkap ditolak **tanpa mengubah data**, produk lain & foto warna
tidak berubah, `image_url`/`image_path` utuh, migrasi bisa diulang, role `anon` ditolak.

**Keterbatasan (jujur):**
- **Drag dengan mouse/sentuhan di browser sungguhan tidak diuji** (Chromium Playwright tidak dapat diunduh di lingkungan ini; jsdom tidak punya layout/pointer
  nyata). Jalur pointer memakai konfigurasi dnd-kit yang sama dengan `SortableDataTable`, tetapi belum diverifikasi visual di browser. Jalur keyboard dan tombol geser diuji.
- Tes SQL memakai PostgreSQL 16 dengan tabel minimal (bukan Supabase/PostgREST sungguhan); `schema.sql` di repo tidak memuat kolom `warna`/`image_path`
  (ditambahkan di luar berkas itu), jadi tabel uji dibuat manual dengan kolom tersebut. Pada uji `service_role` hanya `EXECUTE` yang dibuktikan.
- Urutan yang belum disimpan **hilang bila modal ditutup dengan X/klik luar** (indikator kuning memperingatkan). Urutan tidak ikut dalam draft otomatis form.
- ESLint tidak dijalankan (proyek tidak punya konfigurasi ESLint).

## Temuan di luar lingkup (TIDAK diubah)

1. Pencarian cover di tempat lain memakai sort sendiri tanpa tie-break galeri-dulu: `wishlistService`, `reviewService`, `stockService`,
   `pairedProductToResponse`/`pairedImageProductToResponse` di `productService`, dan SQL `inventory_grouped_by_product`/`order_items_product_snapshot`
   (`order by sort_order asc limit 1`). Untuk produk yang punya foto warna ber-`sort_order` 0, cover di tempat-tempat itu masih bisa berbeda dari Card Produk.
2. `database/schema.sql` tertinggal dari kolom yang dipakai kode (`product_images.warna`, `image_path`).

## Isi & pengecualian ZIP (`Nutss_Update_05.zip`)

Dikecualikan: `.git/`, `node_modules/`, `.next/`, `*.tsbuildinfo`, cache, build output, `coverage/`, file `.env*`, dan ZIP lama.
Setelah ekstrak, jalankan `npm install` di `frontend/` dan `backend/`, buat ulang file `.env` sendiri, lalu jalankan migrasi SQL di atas.

---

# CHANGELOG UPDATE 04 — Search pada Daftar Varian (Card Form `/admin/produk`)

Hanya mengerjakan tahap ini. Baseline = hasil Update 03 (`Nutss_Update_03.zip`); ZIP ini = baseline + Update 04.
Catatan Update 03 dan sebelumnya dipertahankan di bawah.

## Kondisi awal (hasil membaca kode)

- `/admin/produk` (`app/admin/produk/page.tsx`) hanya merender `ProductManagementView`; form produk ada di
  `ProductForm.tsx`. Daftar "Varian (Ukuran / Warna / SKU / Stok)" **sudah punya komponen sendiri**:
  `VariantManager.tsx` (dipakai hanya oleh `ProductForm`). Maka **tidak ada komponen varian baru**; fitur ditambahkan
  ke komponen tersebut.
- Seluruh varian produk sudah ada di state `VariantManager` (`variants`, dari `savedProduct.variants`). Tambah/edit/hapus
  varian langsung memanggil API per varian (`addVariant` / `updateVariant` / `removeVariant`) dan **bukan** bagian dari
  payload submit produk. Submit produk (`updateProduct`) tidak mengirim `variants`.
- Akibatnya search cukup berupa filter tampilan di client; tidak butuh perubahan store, service, maupun backend.

## Yang dikerjakan

1. **Kotak search** di atas daftar varian (`VariantManager.tsx`), muncul bila produk punya minimal 1 varian.
   Placeholder "Cari varian (ukuran, warna, atau SKU)", tombol X untuk menghapus keyword, Enter tidak men-submit form.
2. **Pencocokan** (`utils/variantSearch.ts`, baru, fungsi murni `filterVariants`): ukuran, warna, dan SKU;
   case-insensitive; substring. Keyword dipecah per spasi dan semua kata harus cocok (mis. `m white` atau `00 white`
   menemukan varian yang tepat walau warna memuat spasi).
3. **Hanya menyaring tampilan**: state `variants` tetap berisi semua varian. Edit/hapus bekerja pada `variants`
   (berdasarkan `id`), sehingga `onVariantsChange` ke `ProductForm` selalu membawa **seluruh** varian, bukan hasil filter.
   Keyword terpisah (`variantQuery`), jadi mengubah keyword tidak menyentuh data varian.
4. **Empty state** saat tidak ada yang cocok ("Tidak ada varian yang cocok dengan "..."" + tombol "Hapus pencarian").
   Saat keyword aktif tampil penghitung "Menampilkan X dari Y varian".
5. **Edit yang membuat varian tak lagi cocok keyword**: data tetap tersimpan dan tampil lagi saat keyword diubah/dihapus;
   toast menjelaskan bahwa varian tidak tampil karena tidak cocok dengan pencarian saat ini.
6. **Keyword direset otomatis** bila semua varian habis, supaya varian baru (Generator Varian) tidak tersaring keyword lama.
7. **Tanpa request API baru** saat mengetik (filter murni di client, `useMemo`).

Tidak berubah: validasi ukuran/warna/SKU/stok pada edit, Generator Varian, draft generator, badge status stok,
dialog konfirmasi hapus, `ProductPhotoManager` (galeri), skema zod `ProductForm`, payload produk, store, service, backend,
dan tampilan Card Form (hanya satu baris input search ditambahkan dengan gaya yang sama).

## File yang diubah / ditambah

- `frontend/features/admin/components/VariantManager.tsx` — diubah (search, empty state, penghitung, toast edit)
- `frontend/utils/variantSearch.ts` — baru (`filterVariants`)
- `frontend/tests/VariantSearch.test.tsx` — baru (20 tes)
- `CHANGELOG_UPDATE.md` — diperbarui

## Hasil pengujian (benar-benar dijalankan)

| Pemeriksaan | Hasil |
|---|---|
| `tsc --noEmit` | Lulus, 0 error |
| `vitest run` (seluruh suite) | **133/133 lulus** (113 lama + 20 baru), 10 file |
| `next build` | Sukses (dengan env dummy lewat variabel shell; tanpa env, build gagal di `/forgot-password` karena `supabaseUrl` kosong — itu karena `.env` memang tidak ikut ZIP, bukan karena perubahan ini) |
| Cek sensitivitas tes: filter dimatikan sementara | 14 dari 20 tes gagal; dipulihkan -> 20/20 lulus |

Cakupan `tests/VariantSearch.test.tsx`: search ukuran; warna; SKU; case berbeda; multi-kata; hasil kosong + "Hapus pencarian";
tidak ada request API saat mengetik; edit varian hasil search (nilai baru ke API, parent menerima 5 varian); mengubah
keyword setelah edit; edit yang membuat varian tak cocok; hapus dari hasil search (varian lain utuh); validasi SKU kosong
tetap menolak; Enter tidak men-submit form induk; tombol X; tanpa varian tidak ada kotak search; dan **submit `ProductForm`**
setelah search+edit (payload tanpa `variants`, 5 varian tetap ada, tidak ada add/remove).

**Keterbatasan (jujur):**
- Pengujian memakai jsdom + Testing Library dengan service di-mock; tidak ada uji browser nyata dan backend/Supabase asli
  tidak dijalankan. `ProductPhotoManager`/`ProductFeatureManager` di-mock pada tes `ProductForm` (tidak terkait fitur ini).
- ESLint tidak dijalankan: proyek tidak punya file konfigurasi ESLint (sama seperti catatan Update 03).
- Search mencakup ukuran, warna, SKU sesuai permintaan; **stok tidak ikut dicari** meski tampil di judul daftar.

## Isi & pengecualian ZIP (`Nutss_Update_04.zip`)

Dikecualikan: `.git/`, `node_modules/`, `.next/`, `*.tsbuildinfo`, cache, build output, `coverage/`, file `.env*`, dan ZIP lama.
Setelah ekstrak, jalankan `npm install` di `frontend/` dan `backend/`, lalu buat ulang file `.env` sendiri.

---

# CHANGELOG UPDATE 03 — Tombol Filter pada Search Bar (Navbar)

Hanya mengerjakan tahap ini. Baseline = hasil Update 02 (`Nutss_Update_02.zip`); ZIP ini = baseline + Update 03.
Catatan Update 02 dan sebelumnya dipertahankan di bawah.

## Kondisi awal (hasil membaca kode) & penyebab tidak berfungsi

- Search bar ada di `frontend/components/layout/Navbar.tsx` (global, dipasang lewat `MainLayout`). Di desktop, "tombol
  filter" hanyalah ikon dekoratif `<SlidersHorizontal>` (bukan `<button>`, tanpa handler) -> **itu penyebab tidak berfungsi**.
  Search bar mobile tidak punya kontrol filter sama sekali. Search hanya mengirim `?search=` ke `/produk`.
- Backend `GET /products` hanya mendukung `search` (ILIKE `nama_produk`), `categoryId` (satu), `newArrival`, `page`,
  `pageSize`. Filter kategori (multi), ukuran, dan warna di halaman Produk dijalankan **di client** oleh
  `useFilteredProducts` atas 100 produk. Maka **tidak ada perubahan backend/API**; logika yang sama dipakai ulang.
- Filter yang benar-benar ada di halaman Produk: New Arrival, Kategori, Ukuran, Warna. (`hargaMin/hargaMax` ada di state
  tetapi tidak punya UI di halaman Produk, jadi tidak ditampilkan.) Sort adalah pengurutan, bukan filter, dan tidak dibawa.
- Bug terkait yang ditemukan: `ProductShopView` memakai `initialSearch` hanya sebagai state awal, sehingga mencari lagi dari
  Navbar saat sudah di `/produk` meninggalkan keyword lama yang ikut menyaring hasil baru. Ikut diperbaiki (lihat `key` di bawah).
- Lokasi lain: suggestion dropdown (di Navbar yang sama) hanya mengambil 5 produk tanpa filter.

## Yang dikerjakan

1. **Tombol filter berfungsi** (desktop & mobile): `<button type="button">` dengan badge jumlah filter aktif.
   Desktop = popover di bawah search bar (tutup via tombol, Escape, atau klik di luar); mobile = `Modal` "Filter Pencarian".
2. **`SearchFilterPanel`** (baru): memakai ulang `ProductFilterSidebar` yang sama dengan halaman Produk (New Arrival, Kategori,
   Ukuran, Warna dropdown dari Update 02), dengan data dari API yang sama (`GET /categories`, `GET /products?search&pageSize=100`).
   Perubahan disimpan sebagai draft, jumlah hasil dihitung langsung dengan `applyProductFilter`, lalu **Terapkan** menuju
   `/produk?search=...&filter...`. Ada state loading (tombol Terapkan nonaktif), error + "Coba lagi", dan pesan hasil kosong.
   Reset mengosongkan draft. Keyword tidak diubah panel dan tetap utuh saat panel dibuka/ditutup.
3. **Skema URL tunggal** (`features/product/utils/filterQuery.ts`, baru):
   `/produk?search=kaos&kategori=<id>&kategori=<id>&ukuran=M&warna=65+BLUE&newArrival=1` (parameter diulang, bukan dipisah
   koma). `?kategori=<id>` tunggal dan `?newArrival=1` lama tetap kompatibel.
4. **Halaman Produk** (`app/(shop)/produk/page.tsx`): membaca filter dari URL dan meneruskannya ke `ProductShopView`
   (`initialKategoriIds/initialUkuran/initialWarna`). Ke API tetap hanya `search` + `pageSize=100` (parameter sama seperti sebelumnya).
   `ProductShopView` diberi `key` = keyword + filter URL, sehingga pencarian/filter baru dari Navbar menginisialisasi ulang state
   (memperbaiki keyword lama yang tertinggal).
5. **Sinkron dua arah**: `ProductShopView` (prop `syncFiltersToUrl`, hanya di halaman Produk) menulis filter sidebar ke URL dengan
   `history.replaceState` (tanpa navigasi/fetch ulang) dan mengirim event `nutwear:product-filter-url-change`. Navbar membaca URL
   saat berada di `/produk` (mount, perubahan halaman, event, back/forward) sehingga keyword di input, badge, dan panel filter
   selalu mencerminkan halaman. Akibatnya menekan Enter di `/produk` tidak menjatuhkan filter yang sedang aktif.
6. **Suggestion** mengikuti filter aktif: saat ada filter, Navbar mengambil 100 produk lalu menyaring dengan `applyProductFilter`
   (aturan identik) dan menampilkan 5 teratas; tanpa filter tetap `pageSize=5` seperti sebelumnya. Error API suggestion kini
   menampilkan "Gagal memuat hasil pencarian" (sebelumnya salah ditampilkan sebagai "Tidak ada produk ditemukan").
7. Refactor kecil tanpa mengubah perilaku: `applyProductFilter` (fungsi murni) diekstrak dari `useFilteredProducts`;
   `deriveAvailableColors` dibagi pakai oleh `ProductShopView` dan panel.

Loading/error halaman hasil `/produk` ditangani `app/loading.tsx` dan `app/error.tsx` yang sudah ada (tidak diubah).

## File yang diubah / ditambah

- Diubah: `frontend/components/layout/Navbar.tsx`, `frontend/app/(shop)/produk/page.tsx`,
  `frontend/features/product/components/ProductShopView.tsx`, `frontend/features/product/hooks/useFilteredProducts.ts`,
  `CHANGELOG_UPDATE.md`
- Baru: `frontend/features/product/components/SearchFilterPanel.tsx`, `frontend/features/product/utils/filterQuery.ts`,
  `frontend/features/product/utils/availableColors.ts`, `frontend/tests/SearchFilter.test.tsx`,
  `frontend/tests/ProductFilterUrl.test.tsx`
- Backend, auth, Supabase, Midtrans: tidak diubah.

## Hasil pengujian (benar-benar dijalankan)

- `tsc --noEmit`: lulus. `next build`: sukses.
- `vitest run`: 9 file, **113 tes lulus** (85 sebelumnya + 28 baru).
  - Navbar (`SearchFilter.test.tsx`, 16 tes): pencarian tanpa filter; satu filter; kombinasi kategori+ukuran+warna;
    hapus filter (uncheck) dan Reset; ubah keyword setelah filter aktif; keyword kosong + filter; hasil kosong; loading;
    error + Coba lagi; keyword terjaga saat buka/tutup; suggestion dengan/tanpa filter; error suggestion;
    URL `/produk` -> keyword & badge; event sidebar -> badge; jalur mobile (modal) dan desktop (popover).
  - URL & halaman (`ProductFilterUrl.test.tsx`, 12 tes): round-trip build/parse, batas nilai, kompatibilitas URL lama,
    `key` berubah saat URL berubah, filter awal diterapkan, sinkron sidebar -> URL + event, Kategori tidak menulis URL.
  - Bug yang ditemukan tes dan sudah diperbaiki: panel memuat tanpa keyword bila tombol ditekan <400ms setelah mengetik.
- **Tidak dapat diverifikasi di lingkungan ini:**
  - Tampilan/responsivitas visual desktop-mobile di browser sungguhan (jsdom tidak merender CSS; mobile & desktop hanya
    diuji sebagai dua jalur DOM). Mohon cek manual, terutama posisi popover desktop (`w-[22rem]`, `right-0`) dan modal mobile.
  - Perilaku `history.replaceState` bersama router Next.js di browser sungguhan (diuji di jsdom, bukan Next runtime penuh).
  - Pemanggilan backend sungguhan: pada tes, API di-mock dengan perilaku ILIKE + pageSize yang sama seperti backend.
- ESLint tidak dijalankan: proyek tidak memiliki file konfigurasi ESLint.

---

# CHANGELOG UPDATE 02 — Alignment Daftar Produk & Filter Warna Dropdown (Halaman Produk)

Hanya mengerjakan tahap ini. Baseline = ZIP upload awal (`Nutss__12_.zip`); ZIP ini = baseline + Update 02.
Catatan update sebelumnya dipertahankan di bawah.

## Kondisi awal (hasil membaca kode)

- `/produk` dan `/kategori/[id]` memakai komponen yang sama, `ProductShopView`, dengan grid
  `flex flex-wrap justify-center` (baris terakhir yang tidak penuh berada di tengah). `CategoryGrid` (beranda)
  punya grid sendiri dan tidak melewati komponen ini.
- Filter warna berupa daftar checkbox panjang (`FilterCheckboxGroup`) di `ProductFilterSidebar`.
- **Tidak ada kolom/field "color ID" terpisah.** `product_variants.warna` hanya satu string berformat
  `<kode> <NAMA>` (mis. `00 WHITE`, `65 BLUE`; lihat placeholder `VariantManager`). `ProductColor.code` = string itu.
  Maka "color ID" yang dicari = kode angka di depan nama (bila ada). Tidak ada ID yang dibuat/dikarang;
  warna tanpa kode (mis. `Hitam`) hanya bisa dicari lewat nama.
- Filter warna di `useFilteredProducts` sudah multi-select (OR antar warna, case-insensitive) dan berjalan di client,
  jadi **tidak ada perubahan backend/API/service/tipe data**.

## Bagian A — Alignment

- `ProductShopView.tsx`: prop baru `itemAlign?: "start" | "center"` (default `"center"`). `"start"` -> `justify-start`.
  Lebar card (`w-[calc(50%-0.75rem)] sm:w-[calc(25%-1.125rem)]`), gap, kolom responsif, filter, sort, sidebar tidak berubah.
- `app/(shop)/produk/page.tsx`: memakai `itemAlign="start"`. Kategori Detail dan Beranda tidak diubah.
- Tanpa CSS global.

## Bagian B — Filter warna

- `features/product/components/ColorFilterDropdown.tsx` (baru): tombol dropdown ("Pilih warna" / "N warna dipilih"),
  panel berisi kolom search + checkbox bergambar swatch (multi-select), empty state ("Warna "x" tidak ditemukan."),
  tutup via tombol, Escape, atau klik di luar. Panel mengembang di alur layout (bukan absolute) agar tidak terpotong
  di Modal filter mobile (`overflow-y-auto`). State terpilih tetap di `filter.warna` milik `ProductShopView`,
  sehingga pilihan tidak hilang saat dropdown dibuka/ditutup maupun saat search berubah (search hanya menyaring tampilan).
- `utils/colorFilter.ts` (baru): `parseColorLabel` (pisah kode & nama) dan `matchesColorQuery`
  (nama mengandung kata kunci, ATAU ID diawali kata kunci, ATAU string lengkap cocok bila kata kunci memuat spasi, mis. "65 blue").
- `ProductFilterSidebar.tsx`: grup Warna diganti `ColorFilterDropdown`. Filter lain tetap memakai `FilterCheckboxGroup`.
- `ProductShopView.tsx`: daftar warna tersedia kini di-dedupe tanpa membedakan huruf besar/kecil
  (konsisten dengan logika filter) dan diurutkan numerik agar stabil.

## File yang diubah / ditambah

- Diubah: `frontend/features/product/components/ProductShopView.tsx`, `ProductFilterSidebar.tsx`,
  `frontend/app/(shop)/produk/page.tsx`, `CHANGELOG_UPDATE.md`
- Baru: `frontend/features/product/components/ColorFilterDropdown.tsx`, `frontend/utils/colorFilter.ts`,
  `frontend/tests/ColorFilter.test.tsx`, `frontend/tests/ProductShopViewAlign.test.tsx`

## Hasil pengujian (benar-benar dijalankan)

- `tsc --noEmit`: lulus tanpa error.
- `vitest run`: 7 file, **85 tes lulus** (63 lama + 22 baru).
  - Alignment: 1/2/3/4/5/7/8 produk -> `justify-start`; default tetap `justify-center`; kelas lebar responsif & gap utuh;
    halaman Produk memakai `start`, Kategori tidak.
  - Dropdown: buka/tutup (tombol, Escape, klik luar); search nama; search color ID; empty state; multi-select;
    pilihan bertahan saat search berubah dan saat tutup-buka.
  - Integrasi: satu warna, beberapa warna, search ID lalu pilih, kombinasi warna + ukuran + kategori + New Arrival, Reset,
    dedupe warna case-insensitive.
- `next build`: sukses (semua route terkompilasi).
- **Tidak dapat diverifikasi di lingkungan ini:** tampilan visual pada desktop/tablet/mobile di browser sungguhan
  (jsdom tidak merender CSS). Responsivitas hanya diverifikasi lewat pemeriksaan kelas Tailwind yang sama dengan
  sebelumnya (2 kolom mobile, 4 kolom mulai `sm`); mohon cek manual di browser.
- ESLint tidak dijalankan: proyek tidak memiliki file konfigurasi ESLint.

---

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
