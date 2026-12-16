"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { Search, SlidersHorizontal, Heart, ShoppingCart, User, ImageOff } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { Modal } from "@/components/ui/Modal";
import { Logo } from "@/components/ui/Logo";
import { IconLink } from "@/components/ui/IconLink";
import { NavbarCategoryMenu } from "@/components/layout/NavbarCategoryMenu";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { ROUTES } from "@/constants/routes";
import { useCartStore } from "@/stores/cartStore";
import { useWishlistStore } from "@/stores/wishlistStore";
import { useAuthStore } from "@/stores/authStore";
import { useNotificationStore } from "@/stores/notificationStore";
import { useProductSuggestions } from "@/hooks/useProductSuggestions";
import { SearchFilterPanel } from "@/features/product/components/SearchFilterPanel";
import { applyProductFilter } from "@/features/product/hooks/useFilteredProducts";
import { DEFAULT_FILTER_STATE } from "@/features/product/types/filter";
import {
  buildProdukHref,
  countActiveFilters,
  EMPTY_URL_FILTER,
  FILTER_URL_CHANGE_EVENT,
  parseFilterFromSearchParams,
  UrlFilterState,
} from "@/features/product/utils/filterQuery";
import { formatCurrency } from "@/utils/formatCurrency";
import { Product } from "@/types/product";
import { getCoverUrl } from "@/utils/productCover";

const NAV_LINKS = [
  { label: "Beranda", href: ROUTES.home },
  { label: "Produk", href: ROUTES.produk },
];

/**
 * Navbar global: logo, search bar dengan debounced live-suggestion (memanggil
 * Product API setelah user berhenti mengetik ~400ms, bukan di setiap keystroke),
 * tombol filter pencarian (filter yang sama dengan halaman Produk, lihat SearchFilterPanel),
 * ikon wishlist/cart/profile (badge count live dari store), dan nav utama.
 */
export function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  // Filter pencarian yang berlaku (kategori, ukuran, warna, new arrival) — sama dengan halaman Produk.
  const [appliedFilter, setAppliedFilter] = useState<UrlFilterState>(EMPTY_URL_FILTER);
  // Panel filter terbuka di mana: popover desktop atau modal mobile (hanya satu yang dirender).
  const [filterOpenFrom, setFilterOpenFrom] = useState<"desktop" | "mobile" | null>(null);
  const [panelInitialFilter, setPanelInitialFilter] = useState<UrlFilterState>(EMPTY_URL_FILTER);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const activeFilterCount = countActiveFilters(appliedFilter);

  // Debounced live-suggestion (hook yang sama dengan search bar Review Admin). Saat filter aktif,
  // ambil sampai 100 produk (sama seperti halaman Produk) lalu saring dengan applyProductFilter
  // yang sama, baru ambil 5 teratas.
  const hasActiveFilter = activeFilterCount > 0;
  const {
    suggestions,
    isFetching: isSearching,
    isError: suggestionError,
  } = useProductSuggestions({
    query,
    debounceMs: 400,
    limit: 5,
    fetchSize: hasActiveFilter ? 100 : 5,
    refine: hasActiveFilter
      ? (items: Product[], searchedQuery: string) =>
          applyProductFilter(items, { ...DEFAULT_FILTER_STATE, ...appliedFilter, search: searchedQuery })
      : undefined,
    refineKey: appliedFilter,
  });

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const cartItems = useCartStore((s) => s.items);
  const wishlistItems = useWishlistStore((s) => s.items);
  const fetchCart = useCartStore((s) => s.fetchCart);
  const fetchWishlist = useWishlistStore((s) => s.fetchWishlist);
  const fetchUnreadCount = useNotificationStore((s) => s.fetchUnreadCount);
  const startPolling = useNotificationStore((s) => s.startPolling);
  const stopPolling = useNotificationStore((s) => s.stopPolling);

  useEffect(() => {
    if (isAuthenticated) {
      fetchCart();
      fetchWishlist();
      fetchUnreadCount();
      startPolling();
    } else {
      stopPolling();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  // Di halaman Produk, URL adalah sumber kebenaran keyword & filter. Keyword hanya disinkronkan saat
  // halaman berubah (bukan saat user mengetik) supaya ketikan user tidak tertimpa.
  useEffect(() => {
    if (pathname !== ROUTES.produk) return;
    setQuery(new URLSearchParams(window.location.search).get("search") ?? "");
  }, [pathname]);

  // Filter ikut URL di halaman Produk: saat halaman berubah, saat sidebar halaman Produk mengubah
  // filter (event FILTER_URL_CHANGE_EVENT), dan saat tombol back/forward browser dipakai.
  useEffect(() => {
    function syncFilterFromUrl() {
      if (window.location.pathname !== ROUTES.produk) return;
      setAppliedFilter(parseFilterFromSearchParams(new URLSearchParams(window.location.search)));
    }
    syncFilterFromUrl();
    window.addEventListener(FILTER_URL_CHANGE_EVENT, syncFilterFromUrl);
    window.addEventListener("popstate", syncFilterFromUrl);
    return () => {
      window.removeEventListener(FILTER_URL_CHANGE_EVENT, syncFilterFromUrl);
      window.removeEventListener("popstate", syncFilterFromUrl);
    };
  }, [pathname]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
        // Popover filter desktop ikut tertutup; modal mobile menutup dirinya sendiri.
        setFilterOpenFrom((from) => (from === "desktop" ? null : from));
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") setFilterOpenFrom((from) => (from === "desktop" ? null : from));
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  /** Filter yang berlaku saat ini; di halaman Produk selalu dibaca dari URL agar tidak basi. */
  function getCurrentFilter(): UrlFilterState {
    if (typeof window !== "undefined" && window.location.pathname === ROUTES.produk) {
      return parseFilterFromSearchParams(new URLSearchParams(window.location.search));
    }
    return appliedFilter;
  }

  function openFilter(from: "desktop" | "mobile") {
    if (filterOpenFrom === from) {
      setFilterOpenFrom(null);
      return;
    }
    setShowSuggestions(false);
    setPanelInitialFilter(getCurrentFilter());
    setFilterOpenFrom(from);
  }

  function applyFilter(filter: UrlFilterState) {
    setAppliedFilter(filter);
    setFilterOpenFrom(null);
    setShowSuggestions(false);
    router.push(buildProdukHref(query, filter));
  }

  function goToSearchResults() {
    setShowSuggestions(false);
    router.push(buildProdukHref(query, getCurrentFilter()));
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    goToSearchResults();
  }

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-100 bg-white">
      <Container className="flex items-center justify-between gap-6 py-4 md:justify-start">
        <Logo />

        <div ref={searchBoxRef} className="relative hidden flex-1 md:block">
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center rounded-full border border-neutral-200 px-4 py-2.5"
          >
            <Search className="h-4 w-4 shrink-0 text-neutral-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowSuggestions(true);
              }}
              onFocus={() => setShowSuggestions(true)}
              placeholder="Search..."
              className="ml-3 w-full bg-transparent text-sm outline-none placeholder:text-neutral-400"
            />
            <FilterButton
              testId="search-filter-button-desktop"
              isOpen={filterOpenFrom === "desktop"}
              activeCount={activeFilterCount}
              onClick={() => openFilter("desktop")}
            />
          </form>

          {filterOpenFrom === "desktop" && (
            <div className="absolute right-0 top-full z-50 mt-2 w-[22rem] max-w-[90vw] rounded-lg border border-neutral-100 bg-white p-4 shadow-lg">
              <SearchFilterPanel keyword={query} initialFilter={panelInitialFilter} onApply={applyFilter} />
            </div>
          )}

          {showSuggestions && query.trim() && filterOpenFrom !== "desktop" && (
            <div className="absolute left-0 right-0 top-full z-50 mt-2 rounded-lg border border-neutral-100 bg-white shadow-lg">
              {isSearching ? (
                <p className="p-4 text-sm text-neutral-400">Mencari...</p>
              ) : suggestionError ? (
                <p role="alert" className="p-4 text-sm text-red-600">
                  Gagal memuat hasil pencarian. Coba lagi nanti.
                </p>
              ) : suggestions.length === 0 ? (
                <p className="p-4 text-sm text-neutral-400">Tidak ada produk ditemukan</p>
              ) : (
                <>
                  {suggestions.map((product) => {
                    const cover = getCoverUrl(product.images) ?? undefined;
                    return (
                      <Link
                        key={product.id}
                        href={ROUTES.produkDetail(product.slug)}
                        onClick={() => setShowSuggestions(false)}
                        className="flex items-center gap-3 border-b border-neutral-50 px-4 py-2.5 last:border-0 hover:bg-neutral-50"
                      >
                        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded bg-neutral-50">
                          {cover ? (
                            <Image src={cover} alt={product.namaProduk} fill sizes="40px" className="object-cover" />
                          ) : (
                            <ImageOff className="h-4 w-4 text-neutral-300" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-neutral-800">{product.namaProduk}</p>
                          <p className="text-xs text-neutral-500">{formatCurrency(product.harga)}</p>
                        </div>
                      </Link>
                    );
                  })}
                  <button
                    type="button"
                    onClick={goToSearchResults}
                    className="block w-full px-4 py-2.5 text-center text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                  >
                    Lihat semua hasil untuk &quot;{query}&quot;
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          <IconLink
            href={ROUTES.wishlist}
            aria-label="Wishlist"
            badgeCount={wishlistItems.length}
            className="hidden sm:flex"
          >
            <Heart className="h-5 w-5" />
          </IconLink>
          <IconLink href={ROUTES.keranjang} aria-label="Keranjang" badgeCount={cartItems.length}>
            <ShoppingCart className="h-5 w-5" />
          </IconLink>
          {isAuthenticated && <NotificationBell />}
          <IconLink href={isAuthenticated ? ROUTES.profile : ROUTES.login} aria-label="Akun">
            <User className="h-5 w-5" />
          </IconLink>
        </div>
      </Container>

      <Container className="hidden items-center justify-center gap-8 pb-4 text-sm font-medium text-neutral-600 md:flex">
        {NAV_LINKS.map((link) => (
          <Link key={link.href} href={link.href} className="transition-colors hover:text-neutral-900">
            {link.label}
          </Link>
        ))}
        <NavbarCategoryMenu variant="desktop" />
      </Container>

      <Container className="flex flex-col gap-3 border-t border-neutral-100 py-3 md:hidden">
        <form
          onSubmit={handleSearchSubmit}
          className="flex items-center rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 focus-within:border-neutral-300 focus-within:bg-white"
        >
          <Search className="h-4 w-4 shrink-0 text-neutral-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari produk..."
            className="ml-3 w-full bg-transparent text-sm outline-none placeholder:text-neutral-400"
          />
          <FilterButton
            testId="search-filter-button-mobile"
            isOpen={filterOpenFrom === "mobile"}
            activeCount={activeFilterCount}
            onClick={() => openFilter("mobile")}
          />
        </form>

        <Modal open={filterOpenFrom === "mobile"} onClose={() => setFilterOpenFrom(null)} title="Filter Pencarian">
          <SearchFilterPanel keyword={query} initialFilter={panelInitialFilter} onApply={applyFilter} />
        </Modal>

        <div className="flex divide-x divide-neutral-100 rounded-lg border border-neutral-100 text-sm font-semibold text-neutral-900">
          {NAV_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="flex-1 py-2.5 text-center transition-colors hover:text-neutral-600">
              {link.label}
            </Link>
          ))}
        </div>

        <NavbarCategoryMenu variant="mobile" />
      </Container>
    </header>
  );
}

interface FilterButtonProps {
  isOpen: boolean;
  activeCount: number;
  onClick: () => void;
  testId: string;
}

/** Tombol filter di dalam search bar (type="button" supaya tidak men-submit form pencarian). */
function FilterButton({ isOpen, activeCount, onClick, testId }: FilterButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Filter pencarian"
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      data-testid={testId}
      className="relative ml-2 shrink-0 rounded-full p-1 text-neutral-400 transition-colors hover:text-neutral-900"
    >
      <SlidersHorizontal className={activeCount > 0 || isOpen ? "h-4 w-4 text-neutral-900" : "h-4 w-4"} />
      {activeCount > 0 && (
        <span
          aria-label={`${activeCount} filter aktif`}
          className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-neutral-900 px-1 text-[10px] font-bold text-white"
        >
          {activeCount}
        </span>
      )}
    </button>
  );
}
