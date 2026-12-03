import type { ProductVariant } from "@/types/product";

/**
 * Pencarian varian di Card Form produk Admin (hanya untuk TAMPILAN).
 *
 * - Mencocokkan ukuran, warna, dan SKU (case-insensitive, substring).
 * - Keyword dipecah per spasi dan semua kata harus cocok (AND) pada gabungan
 *   ukuran + warna + SKU, sehingga "L white" atau "00 WHITE" tetap menemukan
 *   varian yang benar walaupun warna memuat spasi.
 * - Fungsi murni: tidak mengubah array asli dan tidak menyentuh API.
 *   Keyword kosong / hanya spasi mengembalikan array yang sama (tanpa filter).
 */
export function filterVariants(variants: ProductVariant[], keyword: string): ProductVariant[] {
  const tokens = keyword.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return variants;

  return variants.filter((v) => {
    const haystack = `${v.ukuran} ${v.warna} ${v.sku}`.toLowerCase();
    return tokens.every((t) => haystack.includes(t));
  });
}
