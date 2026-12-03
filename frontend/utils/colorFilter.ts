/**
 * Helper pencarian opsi warna untuk filter warna halaman Produk.
 *
 * Database TIDAK punya kolom color ID terpisah: product_variants.warna hanyalah satu string
 * berformat "<kode> <NAMA>" (mis. "00 WHITE", "65 BLUE"). Yang dimaksud "color ID" di sini adalah
 * kode angka di awal string itu, jika ada. Tidak ada ID yang dibuat/dikarang — warna tanpa kode
 * angka (mis. "Hitam") hanya bisa dicari lewat namanya.
 */

export interface ParsedColor {
  /** Kode angka di depan nama (mis. "65"), atau null kalau warna tidak punya kode. */
  id: string | null;
  /** Nama warna tanpa kode (mis. "BLUE"). Kalau tidak ada kode, sama dengan nilai asli. */
  name: string;
}

export function parseColorLabel(raw: string): ParsedColor {
  const value = raw.trim();
  const match = value.match(/^(\d+)\s*[-–:.]?\s*(.*)$/);
  if (match && match[2].trim()) {
    return { id: match[1], name: match[2].trim() };
  }
  if (match) {
    // Hanya angka, tanpa nama (mis. "65"): angka itu sendiri dianggap kode sekaligus label.
    return { id: match[1], name: value };
  }
  return { id: null, name: value };
}

/**
 * true jika `raw` cocok dengan kata kunci:
 * - nama warna mengandung kata kunci (case-insensitive), ATAU
 * - color ID diawali kata kunci (mis. "65", "6"), ATAU
 * - kata kunci mengandung spasi dan cocok dengan string lengkap (mis. "65 blue").
 * Kata kunci kosong cocok dengan semua warna.
 */
export function matchesColorQuery(raw: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;

  const { id, name } = parseColorLabel(raw);
  if (name.toLowerCase().includes(q)) return true;
  if (id && id.startsWith(q)) return true;
  if (/\s/.test(q) && raw.trim().toLowerCase().includes(q)) return true;
  return false;
}
