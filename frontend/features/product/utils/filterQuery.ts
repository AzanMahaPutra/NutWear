import { ROUTES } from "@/constants/routes";

/**
 * Serialisasi filter halaman Produk <-> query string URL.
 * Dipakai bersama oleh halaman Produk (server: membaca searchParams; client: menyinkronkan URL)
 * dan filter di search bar Navbar, sehingga satu skema parameter untuk semuanya:
 *
 *   /produk?search=kaos&kategori=<id>&kategori=<id>&ukuran=M&ukuran=L&warna=65%20BLUE&newArrival=1
 *
 * Parameter diulang (bukan dipisah koma) karena nama warna bisa memuat karakter apa saja.
 * `kategori` tunggal (dari Footer/CategoryGrid) dan `newArrival=1` tetap kompatibel.
 */
export interface UrlFilterState {
  kategoriIds: string[];
  ukuran: string[];
  warna: string[];
  newArrival: boolean;
}

export const EMPTY_URL_FILTER: UrlFilterState = {
  kategoriIds: [],
  ukuran: [],
  warna: [],
  newArrival: false,
};

type RawParam = string | string[] | undefined | null;

/** Batas pengaman jumlah nilai per parameter agar URL tidak bisa dibuat berlebihan. */
const MAX_VALUES_PER_PARAM = 50;

function toList(value: RawParam): string[] {
  const raw = Array.isArray(value) ? value : value == null ? [] : [value];
  const cleaned = raw.map((v) => v.trim()).filter(Boolean);
  return Array.from(new Set(cleaned)).slice(0, MAX_VALUES_PER_PARAM);
}

function toBool(value: RawParam): boolean {
  const first = Array.isArray(value) ? value[0] : value;
  return first === "1" || first === "true";
}

/** Dipakai Server Component (Next `searchParams`: string | string[] | undefined). */
export function parseFilterFromRecord(record: Record<string, RawParam>): UrlFilterState {
  return {
    kategoriIds: toList(record.kategori),
    ukuran: toList(record.ukuran),
    warna: toList(record.warna),
    newArrival: toBool(record.newArrival),
  };
}

/** Dipakai client (`new URLSearchParams(window.location.search)`). */
export function parseFilterFromSearchParams(params: URLSearchParams): UrlFilterState {
  return {
    kategoriIds: toList(params.getAll("kategori")),
    ukuran: toList(params.getAll("ukuran")),
    warna: toList(params.getAll("warna")),
    newArrival: toBool(params.get("newArrival")),
  };
}

/** Menulis ulang parameter filter pada `params` (parameter lain, mis. `search`, dibiarkan). */
export function applyFilterToSearchParams(params: URLSearchParams, filter: UrlFilterState): URLSearchParams {
  params.delete("kategori");
  params.delete("ukuran");
  params.delete("warna");
  params.delete("newArrival");
  filter.kategoriIds.forEach((id) => params.append("kategori", id));
  filter.ukuran.forEach((u) => params.append("ukuran", u));
  filter.warna.forEach((w) => params.append("warna", w));
  if (filter.newArrival) params.set("newArrival", "1");
  return params;
}

/** URL halaman Produk untuk keyword + filter tertentu. Keyword kosong -> tanpa `search`. */
export function buildProdukHref(search: string, filter: UrlFilterState): string {
  const params = new URLSearchParams();
  const keyword = search.trim();
  if (keyword) params.set("search", keyword);
  applyFilterToSearchParams(params, filter);
  const qs = params.toString();
  return qs ? `${ROUTES.produk}?${qs}` : ROUTES.produk;
}

export function countActiveFilters(filter: UrlFilterState): number {
  return filter.kategoriIds.length + filter.ukuran.length + filter.warna.length + (filter.newArrival ? 1 : 0);
}

/**
 * Event DOM yang dikirim ProductShopView setelah menulis filter ke URL (history.replaceState),
 * supaya Navbar (badge & panel filter di search bar) ikut mutakhir tanpa navigasi.
 */
export const FILTER_URL_CHANGE_EVENT = "nutwear:product-filter-url-change";
