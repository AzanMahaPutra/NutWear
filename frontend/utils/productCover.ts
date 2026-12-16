import { ProductImage } from "@/types/product";

/**
 * Phase 2 — satu-satunya aturan pemilihan Cover Produk & foto utama Detail Produk (frontend).
 *
 * Tiga peran foto:
 *  - Cover Produk  : `isCover` true, WAJIB foto per warna (warna terisi). Dipilih eksplisit admin.
 *  - Foto per Warna: `warna` terisi. Dipilih pelanggan lewat swatch warna.
 *  - Galeri Produk : `warna` kosong. Hanya pelengkap — TIDAK PERNAH otomatis menjadi cover.
 *
 * Fallback produk lama (tanpa cover eksplisit): foto per warna terurut -> foto galeri pertama sebagai
 * tampilan sementara. Fallback hanya untuk TAMPILAN; tidak ditulis ke database & tidak diberi label cover.
 * Urutan selalu deterministik (sortOrder, lalu id) sehingga tidak bergantung urutan array dari server.
 */

export const hasColor = (img: Pick<ProductImage, "warna"> | null | undefined): boolean =>
  typeof img?.warna === "string" && img.warna.trim() !== "";

function byDisplayOrder(a: ProductImage, b: ProductImage): number {
  const bySort = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  return bySort !== 0 ? bySort : a.id.localeCompare(b.id);
}

/** Cover eksplisit pilihan admin (foto per warna dengan isCover), atau undefined. */
export function getExplicitCover(images: ProductImage[] | undefined | null): ProductImage | undefined {
  return (images ?? []).find((img) => img.isCover === true && hasColor(img));
}

/** Cover untuk kartu produk/navbar/meta: eksplisit -> foto warna -> foto galeri pertama (fallback tampilan). */
export function getCoverImage(images: ProductImage[] | undefined | null): ProductImage | null {
  const list = (images ?? []).filter(Boolean);
  if (list.length === 0) return null;
  const explicit = getExplicitCover(list);
  if (explicit) return explicit;
  const sorted = [...list].sort(byDisplayOrder);
  return sorted.find(hasColor) ?? sorted[0];
}

export const getCoverUrl = (images: ProductImage[] | undefined | null): string | null =>
  getCoverImage(images)?.imageUrl ?? null;

/**
 * Foto utama Detail Produk: foto warna yang dipilih bila ada; kalau warna itu belum punya foto,
 * pakai cover produk (bukan foto galeri).
 */
export function getMainPhoto(images: ProductImage[] | undefined | null, selectedColor: string): ProductImage | null {
  const list = images ?? [];
  const colorPhoto = selectedColor ? list.filter((img) => img.warna === selectedColor).sort(byDisplayOrder)[0] : undefined;
  return colorPhoto ?? getCoverImage(list);
}

/** Warna awal swatch: warna cover eksplisit bila masih ada di daftar warna, selain itu warna pertama. */
export function getDefaultColor(images: ProductImage[] | undefined | null, colorCodes: string[]): string {
  const coverColor = getExplicitCover(images)?.warna;
  if (coverColor && colorCodes.includes(coverColor)) return coverColor;
  return colorCodes[0] ?? "";
}

/** URL dinormalisasi untuk mendeteksi gambar yang sama walau berupa dua baris berbeda (host/skema/slash/hash). */
export function normalizeImageUrl(url: string | null | undefined): string {
  const raw = (url ?? "").trim();
  if (!raw) return "";
  try {
    const u = new URL(raw);
    const path = u.pathname.replace(/\/+$/, "");
    return `${u.protocol.toLowerCase()}//${u.host.toLowerCase()}${path}${u.search}`;
  } catch {
    return raw.replace(/#.*$/, "").replace(/\/+$/, "");
  }
}

/**
 * Galeri umum untuk ditampilkan: hanya foto tanpa warna, terurut, TANPA foto yang sudah tampil sebagai
 * foto utama dan tanpa duplikat (berdasarkan id DAN URL ternormalisasi). Hanya menyaring tampilan —
 * baris di database tidak dihapus/diubah.
 */
export function getDisplayGalleryImages(
  images: ProductImage[] | undefined | null,
  mainImage: ProductImage | null
): ProductImage[] {
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  if (mainImage) {
    seenIds.add(mainImage.id);
    const u = normalizeImageUrl(mainImage.imageUrl);
    if (u) seenUrls.add(u);
  }
  const result: ProductImage[] = [];
  for (const img of [...(images ?? [])].filter((i) => !hasColor(i)).sort(byDisplayOrder)) {
    const url = normalizeImageUrl(img.imageUrl);
    if (seenIds.has(img.id) || (url && seenUrls.has(url))) continue;
    seenIds.add(img.id);
    if (url) seenUrls.add(url);
    result.push(img);
  }
  return result;
}
