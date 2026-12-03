"use client";

import { useEffect, useMemo, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { Modal } from "@/components/ui/Modal";
import { ProductCard } from "@/components/shared/ProductCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import { ProductCardSkeleton } from "@/components/ui/Skeleton";
import { ProductFilterSidebar } from "@/features/product/components/ProductFilterSidebar";
import { SortDropdown } from "@/features/product/components/SortDropdown";
import { useFilteredProducts } from "@/features/product/hooks/useFilteredProducts";
import { DEFAULT_FILTER_STATE } from "@/features/product/types/filter";
import { Product, Category } from "@/types/product";
import { deriveAvailableColors } from "@/features/product/utils/availableColors";
import { applyFilterToSearchParams, FILTER_URL_CHANGE_EVENT } from "@/features/product/utils/filterQuery";

const PAGE_SIZE = 8;

interface ProductShopViewProps {
  products: Product[];
  categories: Category[];
  isLoading?: boolean;
  initialSearch?: string;
  /** ID kategori yang langsung aktif difilter, contoh: dari Footer/CategoryGrid ke halaman Produk. */
  initialKategoriId?: string;
  /** true = filter New Arrival langsung aktif saat halaman Produk dibuka. */
  initialNewArrival?: boolean;
  /**
   * Alignment item produk pada baris yang tidak penuh.
   * - "center" (default): baris terakhir berada di tengah — dipakai halaman Kategori Detail.
   * - "start": semua baris selalu dimulai dari kiri — dipakai halaman Produk.
   */
  itemAlign?: "start" | "center";
  /** Filter awal (dari URL, mis. hasil filter di search bar Navbar). Menimpa initialKategoriId bila diisi. */
  initialKategoriIds?: string[];
  initialUkuran?: string[];
  initialWarna?: string[];
  /**
   * true = setiap perubahan filter ditulis ke query string URL (history.replaceState, tanpa
   * navigasi/fetch ulang) supaya filter di search bar Navbar selalu mencerminkan filter aktif
   * di halaman ini. Hanya dipakai halaman Produk.
   */
  syncFiltersToUrl?: boolean;
}

function toggleInArray(arr: string[], value: string) {
  return arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];
}

/**
 * View utama halaman Produk (Shop): filter sidebar, sort, grid produk, pagination.
 * Client component reusable — data produk & kategori diambil oleh Server Component
 * pemanggil (page.tsx) lalu diteruskan sebagai props (data sudah dari API sungguhan).
 */
export function ProductShopView({
  products,
  categories,
  isLoading = false,
  initialSearch = "",
  initialKategoriId,
  initialNewArrival = false,
  itemAlign = "center",
  initialKategoriIds,
  initialUkuran,
  initialWarna,
  syncFiltersToUrl = false,
}: ProductShopViewProps) {
  const [filter, setFilter] = useState({
    ...DEFAULT_FILTER_STATE,
    search: initialSearch,
    kategoriIds: initialKategoriIds ?? (initialKategoriId ? [initialKategoriId] : DEFAULT_FILTER_STATE.kategoriIds),
    ukuran: initialUkuran ?? DEFAULT_FILTER_STATE.ukuran,
    warna: initialWarna ?? DEFAULT_FILTER_STATE.warna,
    newArrival: initialNewArrival,
  });
  const [page, setPage] = useState(1);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  const activeFilterCount =
    filter.kategoriIds.length + filter.ukuran.length + filter.warna.length + (filter.newArrival ? 1 : 0);

  const availableColors = useMemo(() => deriveAvailableColors(products), [products]);

  const filtered = useFilteredProducts(products, filter);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Sinkronkan filter aktif ke URL (tanpa navigasi) agar search bar Navbar membaca filter yang sama.
  useEffect(() => {
    if (!syncFiltersToUrl || typeof window === "undefined") return;
    const params = applyFilterToSearchParams(new URLSearchParams(window.location.search), {
      kategoriIds: filter.kategoriIds,
      ukuran: filter.ukuran,
      warna: filter.warna,
      newArrival: filter.newArrival,
    });
    const qs = params.toString();
    const next = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) {
      window.history.replaceState(null, "", next);
      window.dispatchEvent(new Event(FILTER_URL_CHANGE_EVENT));
    }
  }, [syncFiltersToUrl, filter.kategoriIds, filter.ukuran, filter.warna, filter.newArrival]);

  // UPDATE 05 — Baris terakhir daftar produk berada di tengah (halaman Produk &
  // Kategori Detail). Layout dipindah dari CSS grid ke flex-wrap + justify-center:
  // baris yang penuh tampil persis seperti grid biasa, sedangkan baris terakhir yang
  // tidak penuh (1-3 card di desktop, 1 card di mobile) berada di tengah. Lebar card dihitung
  // dari jumlah kolom responsif yang sama dengan sebelumnya (2 kolom di mobile,
  // 4 kolom mulai sm) dan gap-x-6 (1.5rem) sehingga ukuran card, gap, dan jumlah
  // kolom tidak berubah. Rumus: (100% - (kolom-1) * gap) / kolom.
  //   2 kolom -> calc(50% - 0.75rem)   | 4 kolom -> calc(25% - 1.125rem)
  //
  // Alignment baris dikontrol prop itemAlign: "center" -> justify-center (Kategori Detail),
  // "start" -> justify-start (halaman Produk, item selalu mulai dari kiri).
  const productGridClassName = `flex flex-wrap ${
    itemAlign === "start" ? "justify-start" : "justify-center"
  } gap-x-6 gap-y-10`;
  const productCardClassName = "w-[calc(50%-0.75rem)] sm:w-[calc(25%-1.125rem)]";

  function updateFilter<K extends keyof typeof filter>(key: K, value: (typeof filter)[K]) {
    setFilter((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  }

  return (
    <>
      <Container className="flex flex-col gap-8 pb-16 lg:flex-row">
        <div className="hidden lg:block">
          <ProductFilterSidebar
            filter={filter}
            categories={categories}
            availableColors={availableColors}
            onToggleKategori={(id) => updateFilter("kategoriIds", toggleInArray(filter.kategoriIds, id))}
            onToggleUkuran={(v) => updateFilter("ukuran", toggleInArray(filter.ukuran, v))}
            onToggleWarna={(v) => updateFilter("warna", toggleInArray(filter.warna, v))}
            onToggleNewArrival={() => updateFilter("newArrival", !filter.newArrival)}
            onReset={() => setFilter(DEFAULT_FILTER_STATE)}
          />
        </div>

        <div className="flex-1">
          <div className="mb-6 flex items-center justify-between">
            <p className="text-sm text-neutral-500">{filtered.length} produk ditemukan</p>
            <SortDropdown value={filter.sort} onChange={(v) => updateFilter("sort", v)} />
          </div>

          {isLoading ? (
            <div className={productGridClassName}>
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className={productCardClassName}>
                  <ProductCardSkeleton />
                </div>
              ))}
            </div>
          ) : paginated.length === 0 ? (
            <EmptyState
              title="Produk tidak ditemukan"
              description="Coba ubah filter atau kata kunci pencarian Anda."
            />
          ) : (
            <>
              <div className={productGridClassName}>
                {paginated.map((product) => (
                  <ProductCard key={product.id} product={product} className={productCardClassName} />
                ))}
              </div>
              <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />
            </>
          )}
        </div>
      </Container>

      {/* Tombol filter mengambang — khusus mobile/tablet kecil, supaya user tidak perlu
          scroll balik ke atas untuk membuka filter saat sedang melihat-lihat produk. */}
      <button
        type="button"
        onClick={() => setIsMobileFilterOpen(true)}
        aria-label="Buka filter produk"
        className="fixed left-4 top-1/2 z-30 flex -translate-y-1/2 items-center gap-2 rounded-full bg-neutral-900 px-4 py-3 text-white shadow-lg lg:hidden"
      >
        <SlidersHorizontal className="h-4 w-4" />
        <span className="text-sm font-semibold">Filter</span>
        {activeFilterCount > 0 && (
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-xs font-bold text-neutral-900">
            {activeFilterCount}
          </span>
        )}
      </button>

      <Modal open={isMobileFilterOpen} onClose={() => setIsMobileFilterOpen(false)} title="Filter Produk">
        <ProductFilterSidebar
          filter={filter}
          categories={categories}
          availableColors={availableColors}
          onToggleKategori={(id) => updateFilter("kategoriIds", toggleInArray(filter.kategoriIds, id))}
          onToggleUkuran={(v) => updateFilter("ukuran", toggleInArray(filter.ukuran, v))}
          onToggleWarna={(v) => updateFilter("warna", toggleInArray(filter.warna, v))}
          onToggleNewArrival={() => updateFilter("newArrival", !filter.newArrival)}
          onReset={() => setFilter(DEFAULT_FILTER_STATE)}
        />
        <button
          type="button"
          onClick={() => setIsMobileFilterOpen(false)}
          className="mt-4 w-full rounded-full bg-neutral-900 py-3 text-sm font-semibold text-white"
        >
          Lihat {filtered.length} Produk
        </button>
      </Modal>
    </>
  );
}
