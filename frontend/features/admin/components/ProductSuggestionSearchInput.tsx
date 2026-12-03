"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ImageOff, Search } from "lucide-react";
import { useProductSuggestions } from "@/hooks/useProductSuggestions";
import { splitByMatch, toProductSuggestions, ProductSuggestion } from "@/utils/productSuggestion";
import { cn } from "@/utils/cn";

/** Jumlah produk yang diminta ke API per ketikan; daftar di-scroll, jadi cukup besar untuk nama yang mirip. */
export const SUGGESTION_LIMIT = 30;
export const SUGGESTION_DEBOUNCE_MS = 300;

interface ProductSuggestionSearchInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Dipanggil saat admin memilih satu produk dari daftar (klik/tap atau Enter). */
  onSelect: (product: ProductSuggestion) => void;
  /** Produk yang sedang dipilih; selama ada, suggestion tidak ditampilkan. */
  selectedProductId?: string | null;
  /** Suggestion dibatasi ke kategori ini (sama dengan Filter Kategori di sebelahnya). */
  categoryId?: string;
  categoryNameById?: Record<string, string>;
  placeholder?: string;
}

/**
 * Search bar dengan suggestion produk untuk Review Admin. Memakai hook `useProductSuggestions`
 * (logika yang sama dengan suggestion di Navbar halaman user: debounce, Product API, pembatalan
 * request usang). Daftar bisa di-scroll, mendukung keyboard (↑ ↓ Enter Esc) dan sentuhan, dan
 * tertutup saat memilih produk, menekan Esc/Tab/Enter, atau mengklik/menyentuh di luar.
 * Tanpa memilih suggestion, teks tetap berfungsi sebagai pencarian biasa (ditangani pemanggil).
 */
export function ProductSuggestionSearchInput({
  value,
  onChange,
  onSelect,
  selectedProductId = null,
  categoryId,
  categoryNameById,
  placeholder,
}: ProductSuggestionSearchInputProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listboxId = useId();

  const { suggestions: products, total, isFetching, isPending, isError } = useProductSuggestions({
    query: value,
    debounceMs: SUGGESTION_DEBOUNCE_MS,
    limit: SUGGESTION_LIMIT,
    categoryId,
    enabled: !selectedProductId,
  });

  const suggestions = useMemo(
    () => toProductSuggestions(products, categoryNameById),
    [products, categoryNameById]
  );

  const query = value.trim();
  const isLoading = isFetching || isPending;
  const showDropdown = open && query.length > 0 && !selectedProductId;
  const showList = showDropdown && !isLoading && !isError && suggestions.length > 0;
  const activeOptionId = showList && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;

  // Tutup saat mengklik/menyentuh di luar atau fokus berpindah keluar (mis. Tab).
  useEffect(() => {
    function handleOutside(e: Event) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("focusin", handleOutside);
    return () => {
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("focusin", handleOutside);
    };
  }, []);

  // Hasil baru -> sorotan keyboard kembali ke awal.
  useEffect(() => {
    setActiveIndex(-1);
  }, [products]);

  // Sorotan keyboard selalu terlihat di dalam area scroll.
  useEffect(() => {
    if (activeIndex < 0) return;
    const el = listRef.current?.children[activeIndex] as HTMLElement | undefined;
    el?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  function handleSelect(product: ProductSuggestion) {
    setOpen(false);
    setActiveIndex(-1);
    onSelect(product);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      if (open) setOpen(false);
      return;
    }
    if (e.key === "Tab") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!query || selectedProductId) return;
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      if (!showList) return;
      const last = suggestions.length - 1;
      setActiveIndex((i) => (e.key === "ArrowDown" ? (i >= last ? 0 : i + 1) : i <= 0 ? last : i - 1));
      return;
    }
    if (e.key === "Enter") {
      if (showList && activeIndex >= 0) {
        e.preventDefault();
        handleSelect(suggestions[activeIndex]);
      } else {
        // Enter tanpa memilih suggestion = pencarian teks biasa; cukup tutup daftar.
        setOpen(false);
      }
    }
  }

  return (
    <div ref={containerRef} className="relative w-full sm:max-w-xs">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
      <input
        type="text"
        role="combobox"
        aria-expanded={showDropdown}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={activeOptionId}
        autoComplete="off"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className="w-full rounded-lg border border-neutral-200 bg-white py-2.5 pl-9 pr-3 text-sm text-neutral-900 outline-none focus:border-neutral-900"
      />

      {showDropdown && (
        // onMouseDown preventDefault: input tidak kehilangan fokus saat item ditekan (aman di Safari/sentuh).
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 top-full z-30 mt-1 w-full max-w-[calc(100vw-3rem)] rounded-lg border border-neutral-100 bg-white shadow-lg sm:w-[26rem]"
        >
          {isLoading ? (
            <p role="status" className="p-4 text-sm text-neutral-400">
              Mencari produk...
            </p>
          ) : isError ? (
            <p role="alert" className="p-4 text-sm text-red-600">
              Gagal memuat saran produk. Pencarian teks tetap berjalan; coba ketik ulang untuk memuat saran.
            </p>
          ) : suggestions.length === 0 ? (
            <p role="status" className="p-4 text-sm text-neutral-400">
              Tidak ada produk dengan nama tersebut. Pencarian teks tetap mencari SKU atau nama pengguna.
            </p>
          ) : (
            <>
              <ul
                ref={listRef}
                id={listboxId}
                role="listbox"
                aria-label="Saran produk"
                data-testid="product-suggestion-list"
                className="max-h-60 overflow-y-auto overscroll-contain py-1 sm:max-h-72"
              >
                {suggestions.map((product, index) => (
                  <li
                    key={product.id}
                    id={`${listboxId}-opt-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    onClick={() => handleSelect(product)}
                    onMouseEnter={() => setActiveIndex(index)}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 border-b border-neutral-50 px-3 py-2 last:border-0",
                      index === activeIndex ? "bg-neutral-100" : "hover:bg-neutral-50"
                    )}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded bg-neutral-50">
                      {product.thumbnail ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={product.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <ImageOff className="h-4 w-4 text-neutral-300" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-neutral-800">
                        {splitByMatch(product.name, query).map((part, i) =>
                          part.match ? (
                            <strong key={i} className="font-semibold text-neutral-900">
                              {part.text}
                            </strong>
                          ) : (
                            <span key={i}>{part.text}</span>
                          )
                        )}
                      </p>
                      <p className="truncate text-xs text-neutral-500">
                        {[
                          product.categoryName,
                          product.sku ? `SKU: ${product.sku}` : "Tanpa SKU",
                          product.disambiguator,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              {total > suggestions.length && (
                <p className="border-t border-neutral-100 px-3 py-2 text-xs text-neutral-500">
                  Menampilkan {suggestions.length} dari {total} produk. Ketik lebih spesifik untuk mempersempit.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
