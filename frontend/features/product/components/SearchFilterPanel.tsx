"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { ProductFilterSidebar } from "@/features/product/components/ProductFilterSidebar";
import { applyProductFilter } from "@/features/product/hooks/useFilteredProducts";
import { DEFAULT_FILTER_STATE } from "@/features/product/types/filter";
import { deriveAvailableColors } from "@/features/product/utils/availableColors";
import { EMPTY_URL_FILTER, UrlFilterState } from "@/features/product/utils/filterQuery";
import { productService } from "@/services/productService";
import { categoryService } from "@/services/categoryService";
import { Category, Product } from "@/types/product";

interface SearchFilterPanelProps {
  /**
   * Keyword pencarian aktif di search bar. Panel tidak mengubahnya. Saat panel dibuka, keyword
   * dipakai langsung; perubahan keyword berikutnya (user mengetik saat panel terbuka) di-debounce.
   */
  keyword: string;
  /** Filter yang sedang berlaku; menjadi nilai awal draft di panel. */
  initialFilter: UrlFilterState;
  onApply: (filter: UrlFilterState) => void;
}

function toArray<T>(arr: T[], value: T) {
  return arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];
}

/**
 * Panel filter untuk search bar Navbar. Menampilkan filter yang SAMA dengan halaman Produk
 * (komponen ProductFilterSidebar: New Arrival, Kategori, Ukuran, Warna) dan memakai logika
 * filter yang sama (applyProductFilter) untuk menghitung jumlah hasil secara langsung.
 *
 * Data pilihan (kategori, warna) diambil dari API yang sama dengan halaman Produk:
 * `GET /categories` dan `GET /products?search=<keyword>&pageSize=100`.
 * Perubahan filter disimpan sebagai draft dan baru diterapkan (navigasi ke halaman Produk)
 * saat user menekan tombol "Terapkan".
 */
export function SearchFilterPanel({ keyword, initialFilter, onApply }: SearchFilterPanelProps) {
  const [draft, setDraft] = useState<UrlFilterState>(initialFilter);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const debouncedKeyword = useDebouncedValue(keyword, 400);
  const trimmedKeyword = debouncedKeyword.trim();

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setHasError(false);
    Promise.all([
      productService.getAll({ pageSize: 100, search: trimmedKeyword || undefined }),
      categoryService.getAll(),
    ])
      .then(([{ items }, cats]) => {
        if (cancelled) return;
        setProducts(items);
        setCategories(cats);
      })
      .catch(() => {
        if (!cancelled) setHasError(true);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [trimmedKeyword, reloadToken]);

  const availableColors = useMemo(() => deriveAvailableColors(products), [products]);

  const resultCount = useMemo(
    () => applyProductFilter(products, { ...DEFAULT_FILTER_STATE, ...draft, search: trimmedKeyword }).length,
    [products, draft, trimmedKeyword]
  );

  return (
    <div className="flex flex-col gap-4" data-testid="search-filter-panel">
      <p className="text-xs text-neutral-500">
        {trimmedKeyword ? (
          <>
            Menyaring hasil pencarian &ldquo;<span className="font-semibold text-neutral-700">{trimmedKeyword}</span>&rdquo;
          </>
        ) : (
          "Menyaring seluruh produk"
        )}
      </p>

      {hasError ? (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <p>Gagal memuat data filter.</p>
          <button
            type="button"
            onClick={() => setReloadToken((n) => n + 1)}
            className="mt-2 text-xs font-semibold underline"
          >
            Coba lagi
          </button>
        </div>
      ) : isLoading ? (
        <div role="status" className="flex items-center gap-2 py-6 text-sm text-neutral-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Memuat filter...
        </div>
      ) : (
        <>
          <div className="max-h-[min(65vh,calc(100vh-16rem))] overflow-y-auto pr-2">
            <ProductFilterSidebar
              className="lg:w-full"
              filter={{
                ...DEFAULT_FILTER_STATE,
                kategoriIds: draft.kategoriIds,
                ukuran: draft.ukuran,
                warna: draft.warna,
                newArrival: draft.newArrival,
                search: trimmedKeyword,
              }}
              categories={categories}
              availableColors={availableColors}
              onToggleKategori={(id) => setDraft((d) => ({ ...d, kategoriIds: toArray(d.kategoriIds, id) }))}
              onToggleUkuran={(v) => setDraft((d) => ({ ...d, ukuran: toArray(d.ukuran, v) }))}
              onToggleWarna={(v) => setDraft((d) => ({ ...d, warna: toArray(d.warna, v) }))}
              onToggleNewArrival={() => setDraft((d) => ({ ...d, newArrival: !d.newArrival }))}
              onReset={() => setDraft(EMPTY_URL_FILTER)}
            />
          </div>

          <p
            role="status"
            className={resultCount === 0 ? "text-sm font-medium text-red-600" : "text-sm text-neutral-600"}
          >
            {resultCount === 0
              ? "Tidak ada produk yang cocok dengan filter ini."
              : `${resultCount} produk ditemukan`}
          </p>
        </>
      )}

      <button
        type="button"
        disabled={isLoading || hasError}
        onClick={() => onApply(draft)}
        className="w-full rounded-full bg-neutral-900 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        Terapkan
      </button>
    </div>
  );
}
