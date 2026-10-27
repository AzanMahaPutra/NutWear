/**
 * UPDATE 3 — Util promo di sisi frontend.
 *
 * Backend (productService/cartService/wishlistService) sekarang sudah mengirim field
 * `isPromoActive` yang sudah tervalidasi periode promo — util ini dipakai supaya seluruh
 * komponen (ProductCard, Detail Produk, Pasangan Produk, Wishlist, Cart) membaca status
 * promo dengan cara yang sama persis, bukan masing-masing menebak sendiri dari
 * `hargaPromo != null` (yang sebelumnya tidak memvalidasi tanggal promo sama sekali).
 *
 * `isPromoActive` dibuat opsional pada tipe data supaya util ini tetap aman dipakai kalau
 * suatu saat ada response API lama/berbeda yang belum menyertakan field tsb — dalam kasus
 * itu, fallback menghitung ulang dari hargaPromo + promoMulai/promoSelesai.
 */

import { formatDateOnly } from "@/utils/formatDate";

export interface PromoAwareProduct {
  harga: number;
  hargaPromo?: number | null;
  promoMulai?: string | null;
  promoSelesai?: string | null;
  isPromoActive?: boolean;
}

export function isPromoActive(product: PromoAwareProduct): boolean {
  if (typeof product.isPromoActive === "boolean") return product.isPromoActive;

  if (product.hargaPromo == null) return false;
  const today = new Date().toISOString().slice(0, 10);
  if (product.promoMulai && product.promoMulai > today) return false;
  if (product.promoSelesai && product.promoSelesai < today) return false;
  return true;
}

/** Harga yang benar-benar dipakai untuk perhitungan Subtotal/Total: promo kalau aktif, normal kalau tidak. */
export function getEffectivePrice(product: PromoAwareProduct): number {
  return isPromoActive(product) && product.hargaPromo != null ? product.hargaPromo : product.harga;
}

/**
 * UPDATE 02 — Periode promo pada Card Produk.
 *
 * Kolom promo_mulai/promo_selesai bertipe `date` di database (tanpa jam & zona waktu),
 * dikirim backend sebagai "YYYY-MM-DD". Fungsi di bawah hanya MENAMPILKAN periode itu —
 * status aktif/tidaknya promo tetap ditentukan `isPromoActive` di atas (yang mengikuti
 * flag dari backend), jadi harga & aturan promo tidak berubah sama sekali.
 */
export type PromoPeriodStatus = "active" | "upcoming";

export interface PromoPeriodLabel {
  status: PromoPeriodStatus;
  /** Teks siap tampil, contoh: "Promo 20/10/2026 – 25/10/2026" (spasi di sekitar "–" berupa NBSP). */
  text: string;
}

/** Validasi "YYYY-MM-DD" yang benar-benar ada di kalender (menolak mis. 2026-02-31). Return null kalau tidak valid. */
function toValidDateOnly(value?: string | null): string | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const [, y, m, d] = match;
  const check = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  const isRealDate =
    check.getUTCFullYear() === Number(y) && check.getUTCMonth() === Number(m) - 1 && check.getUTCDate() === Number(d);
  return isRealDate ? `${y}-${m}-${d}` : null;
}

/**
 * Menentukan teks periode promo yang layak tampil di Card Produk, atau null kalau tidak perlu tampil:
 * - Promo sedang aktif + ada tanggal         -> "Promo 20/10/2026 – 25/10/2026" (atau "Promo mulai ..." /
 *                                               "Promo s/d ..." kalau hanya salah satu tanggal yang diisi)
 * - Promo belum dimulai (mulai > hari ini)   -> "Promo mulai 05/11/2026" (harga normal tetap tampil)
 * - Promo sudah berakhir / tanpa harga promo -> null
 * - Promo tanpa periode sama sekali          -> null
 * - Data tidak valid (tanggal rusak, atau tanggal mulai setelah tanggal selesai) -> null
 *
 * "Hari ini" memakai tanggal UTC yang sama dengan `isPromoActive` di atas dan
 * backend/src/utils/promo.js, supaya teks periode tidak pernah bertentangan dengan harga
 * yang sedang ditampilkan.
 */
export function getPromoPeriodLabel(product: PromoAwareProduct): PromoPeriodLabel | null {
  if (product.hargaPromo == null) return null;

  const start = toValidDateOnly(product.promoMulai);
  const end = toValidDateOnly(product.promoSelesai);
  if (!start && !end) return null;
  if (start && end && start > end) return null;

  if (isPromoActive(product)) {
    // NBSP (\u00A0) di sekitar tanda "–" supaya rentang tanggal tidak terpecah antar baris
    // (tanda "–" tidak menggantung sendirian di ujung baris pada card yang sempit).
    if (start && end) return { status: "active", text: `Promo ${formatDateOnly(start)}\u00A0–\u00A0${formatDateOnly(end)}` };
    if (start) return { status: "active", text: `Promo mulai ${formatDateOnly(start)}` };
    return { status: "active", text: `Promo s/d ${formatDateOnly(end as string)}` };
  }

  const today = new Date().toISOString().slice(0, 10);
  if (start && start > today) return { status: "upcoming", text: `Promo mulai ${formatDateOnly(start)}` };

  return null;
}
