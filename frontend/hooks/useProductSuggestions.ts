import { useEffect, useRef, useState } from "react";
import { productService } from "@/services/productService";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import type { Product } from "@/types/product";

interface UseProductSuggestionsOptions {
  /** Teks yang sedang diketik user (belum di-debounce). */
  query: string;
  /** Jeda sebelum request dikirim (ms). Default 400, sama dengan search bar Navbar. */
  debounceMs?: number;
  /** Jumlah maksimum suggestion yang dikembalikan. */
  limit?: number;
  /** Jumlah produk yang diminta ke API (default = `limit`). Perlu lebih besar kalau `refine` menyaring di klien. */
  fetchSize?: number;
  /** Batasi suggestion ke satu kategori (diteruskan ke Product API, disaring di backend). */
  categoryId?: string;
  /** Saringan tambahan di klien (mis. filter Navbar); menerima teks yang benar-benar dikirim ke API.
   * Dibaca lewat ref, jadi tidak perlu stabil. */
  refine?: (items: Product[], searchedQuery: string) => Product[];
  /** Ubah nilai ini untuk memicu ulang request saat `refine` berubah perilakunya. */
  refineKey?: unknown;
  /** false = tidak ada request dan hasil dikosongkan. */
  enabled?: boolean;
}

interface UseProductSuggestionsResult {
  suggestions: Product[];
  /** Total produk yang cocok di server (sebelum `refine`); dipakai untuk "menampilkan X dari N". */
  total: number;
  /** Request sedang berjalan. */
  isFetching: boolean;
  /** User sudah mengetik tapi jeda debounce belum selesai (hasil di `suggestions` masih milik teks lama). */
  isPending: boolean;
  isError: boolean;
}

/**
 * Suggestion produk dari Product API sungguhan (GET /products?search=&pageSize=) — logika yang
 * sebelumnya inline di Navbar, dipakai bersama oleh Navbar (halaman user) dan search bar Review
 * Admin. Request hanya dikirim setelah user berhenti mengetik, request lama dibatalkan (hasil
 * usang tidak menimpa hasil terbaru), dan kegagalan API dibedakan dari "tidak ada produk".
 */
export function useProductSuggestions({
  query,
  debounceMs = 400,
  limit = 5,
  fetchSize,
  categoryId,
  refine,
  refineKey,
  enabled = true,
}: UseProductSuggestionsOptions): UseProductSuggestionsResult {
  const [suggestions, setSuggestions] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [isFetching, setIsFetching] = useState(false);
  const [isError, setIsError] = useState(false);

  const debouncedQuery = useDebouncedValue(query, debounceMs);
  const refineRef = useRef(refine);
  refineRef.current = refine;

  const requestSize = fetchSize ?? limit;

  useEffect(() => {
    if (!enabled || !debouncedQuery.trim()) {
      setSuggestions([]);
      setTotal(0);
      setIsError(false);
      setIsFetching(false);
      return;
    }
    let cancelled = false;
    setIsFetching(true);
    setIsError(false);
    productService
      .getAll({ search: debouncedQuery, pageSize: requestSize, ...(categoryId ? { categoryId } : {}) })
      .then(({ items, meta }) => {
        if (cancelled) return;
        const refined = refineRef.current ? refineRef.current(items, debouncedQuery) : items;
        setSuggestions(refined.slice(0, limit));
        setTotal(refineRef.current ? refined.length : meta?.total ?? items.length);
      })
      .catch(() => {
        if (cancelled) return;
        setSuggestions([]);
        setTotal(0);
        setIsError(true);
      })
      .finally(() => {
        if (!cancelled) setIsFetching(false);
      });
    return () => {
      cancelled = true;
    };
    // `refine` sengaja tidak masuk dependensi (dibaca lewat ref); gunakan `refineKey` untuk memicu ulang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, requestSize, limit, categoryId, refineKey, enabled]);

  const isPending = enabled && query.trim() !== debouncedQuery.trim();

  return { suggestions, total, isFetching, isPending, isError };
}
