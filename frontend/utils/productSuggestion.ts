import type { Product } from "@/types/product";
import { getCoverUrl } from "@/utils/productCover";

/**
 * Data minimum yang dibutuhkan fitur suggestion produk di Review Admin. Sengaja tidak membawa
 * harga, stok, deskripsi, varian lengkap, dll. — hanya yang membantu admin membedakan produk.
 */
export interface ProductSuggestion {
  id: string;
  name: string;
  categoryName: string | null;
  /** SKU varian pertama — sama dengan yang tampil di kolom Produk tabel review. */
  sku: string | null;
  thumbnail: string | null;
  /** Hanya terisi kalau nama + kategori + SKU sama persis dengan suggestion lain (akhiran id produk). */
  disambiguator: string | null;
}

export function toProductSuggestions(
  products: Product[],
  categoryNameById: Record<string, string> = {}
): ProductSuggestion[] {
  const base = products.map((p) => ({
    id: p.id,
    name: p.namaProduk,
    categoryName: categoryNameById[p.kategoriId] ?? null,
    sku: p.variants?.[0]?.sku ?? null,
    thumbnail: getCoverUrl(p.images),
  }));

  // Nama + kategori + SKU yang kembar (mis. dua produk bernama sama tanpa SKU) dibedakan dengan
  // akhiran id, supaya admin tidak memilih produk yang salah tanpa sadar.
  const counts = new Map<string, number>();
  const keyOf = (s: { name: string; categoryName: string | null; sku: string | null }) =>
    [s.name.trim().toLowerCase(), s.categoryName ?? "", s.sku ?? ""].join("|");
  base.forEach((s) => counts.set(keyOf(s), (counts.get(keyOf(s)) ?? 0) + 1));

  return base.map((s) => ({
    ...s,
    disambiguator: (counts.get(keyOf(s)) ?? 0) > 1 ? `ID …${s.id.slice(-6)}` : null,
  }));
}

/** Pecah `text` menjadi bagian yang cocok dengan `query` (case-insensitive) dan sisanya, untuk di-bold. */
export function splitByMatch(text: string, query: string): { text: string; match: boolean }[] {
  const q = query.trim();
  if (!q) return [{ text, match: false }];
  const index = text.toLowerCase().indexOf(q.toLowerCase());
  if (index === -1) return [{ text, match: false }];
  return [
    { text: text.slice(0, index), match: false },
    { text: text.slice(index, index + q.length), match: true },
    { text: text.slice(index + q.length), match: false },
  ].filter((part) => part.text.length > 0);
}
