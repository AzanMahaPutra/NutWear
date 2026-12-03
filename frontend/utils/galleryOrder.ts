import type { ProductImage } from "@/types/product";

/**
 * Urutan galeri produk di Card Form Admin.
 *
 * Yang bisa diurutkan hanya GALERI UMUM (foto tanpa `warna`) — sama dengan yang ditampilkan
 * `ProductGallery` di halaman Detail Produk. Foto utama per warna tidak ikut diurutkan.
 * Semua fungsi murni (tidak mengubah input, tidak memanggil API).
 *
 * Urutan yang sedang diubah admin disimpan sebagai daftar id (`order`), bukan dengan menulis ulang
 * `sortOrder` di state gambar. Dengan begitu tambah/hapus foto, atau data produk yang dimuat ulang
 * dari server, tidak bisa membuat foto duplikat atau hilang dari daftar.
 */

/** Foto galeri umum menurut urutan tersimpan (sortOrder naik; sort stabil untuk nilai yang sama). */
export function getSavedGallery(images: ProductImage[]): ProductImage[] {
  return images.filter((img) => !img.warna).sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * Galeri sebagaimana ditampilkan: id pada `order` didahulukan sesuai urutannya (id yang sudah tidak
 * ada atau ganda diabaikan), lalu foto yang belum ada di `order` (mis. baru diunggah) ditaruh di
 * akhir menurut urutan tersimpan. `order` null/kosong = urutan tersimpan.
 */
export function applyGalleryOrder(images: ProductImage[], order: string[] | null | undefined): ProductImage[] {
  const saved = getSavedGallery(images);
  if (!order || order.length === 0) return saved;

  const byId = new Map(saved.map((img) => [img.id, img]));
  const used = new Set<string>();
  const result: ProductImage[] = [];
  for (const id of order) {
    const img = byId.get(id);
    if (img && !used.has(id)) {
      used.add(id);
      result.push(img);
    }
  }
  for (const img of saved) if (!used.has(img.id)) result.push(img);
  return result;
}

/** true bila urutan tampil berbeda dari urutan tersimpan (artinya ada yang perlu disimpan). */
export function isGalleryOrderChanged(images: ProductImage[], order: string[] | null | undefined): boolean {
  const saved = getSavedGallery(images);
  const shown = applyGalleryOrder(images, order);
  return saved.some((img, i) => img.id !== shown[i]?.id);
}

/** Pindahkan item dari indeks `from` ke `to` (id saja). Indeks di luar rentang -> array tanpa perubahan. */
export function moveId(ids: string[], from: number, to: number): string[] {
  if (from === to || from < 0 || to < 0 || from >= ids.length || to >= ids.length) return ids;
  const next = [...ids];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
