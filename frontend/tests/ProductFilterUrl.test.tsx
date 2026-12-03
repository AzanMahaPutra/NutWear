import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import type { Category, Product } from "@/types/product";
import {
  applyFilterToSearchParams,
  buildProdukHref,
  countActiveFilters,
  EMPTY_URL_FILTER,
  parseFilterFromRecord,
  parseFilterFromSearchParams,
} from "@/features/product/utils/filterQuery";

const h = vi.hoisted(() => ({ getProducts: vi.fn(), getCategories: vi.fn() }));

vi.mock("@/components/shared/ProductCard", () => ({
  ProductCard: ({ product, className }: { product: Product; className?: string }) => (
    <div data-testid="product-card" className={className}>
      {product.namaProduk}
    </div>
  ),
}));
vi.mock("@/features/home/components/CategoryGrid", () => ({ CategoryGrid: () => null }));
vi.mock("@/services/productService", () => ({ productService: { getAll: h.getProducts } }));
vi.mock("@/services/categoryService", () => ({ categoryService: { getAll: h.getCategories } }));

import { ProductShopView } from "@/features/product/components/ProductShopView";
import ProdukPage from "@/app/(shop)/produk/page";

describe("filterQuery", () => {
  it("round-trip: build -> parse mengembalikan filter yang sama (termasuk spasi & karakter khusus)", () => {
    const filter = { kategoriIds: ["k1", "k2"], ukuran: ["M", "XL"], warna: ["65 BLUE", "A&B, C"], newArrival: true };
    const href = buildProdukHref("  kaos polos ", filter);
    expect(href.startsWith("/produk?search=kaos+polos")).toBe(true);
    const parsed = parseFilterFromSearchParams(new URL(href, "http://x").searchParams);
    expect(parsed).toEqual(filter);
  });

  it("tanpa keyword & tanpa filter -> /produk polos", () => {
    expect(buildProdukHref("   ", EMPTY_URL_FILTER)).toBe("/produk");
  });

  it("parseFilterFromRecord menerima string tunggal, array, kosong, dan menghapus duplikat/spasi", () => {
    expect(
      parseFilterFromRecord({ kategori: "k1", ukuran: ["M", " M ", "", "L"], warna: undefined, newArrival: "1" })
    ).toEqual({ kategoriIds: ["k1"], ukuran: ["M", "L"], warna: [], newArrival: true });
    expect(parseFilterFromRecord({ newArrival: "0" }).newArrival).toBe(false);
    expect(parseFilterFromRecord({ newArrival: "true" }).newArrival).toBe(true);
  });

  it("jumlah nilai per parameter dibatasi", () => {
    const many = Array.from({ length: 200 }, (_, i) => `u${i}`);
    expect(parseFilterFromRecord({ ukuran: many }).ukuran).toHaveLength(50);
  });

  it("applyFilterToSearchParams menimpa filter lama tetapi mempertahankan parameter lain", () => {
    const params = new URLSearchParams("search=kaos&kategori=lama&ukuran=S&foo=bar");
    applyFilterToSearchParams(params, { ...EMPTY_URL_FILTER, kategoriIds: ["baru"] });
    expect(params.get("search")).toBe("kaos");
    expect(params.get("foo")).toBe("bar");
    expect(params.getAll("kategori")).toEqual(["baru"]);
    expect(params.has("ukuran")).toBe(false);
  });

  it("countActiveFilters", () => {
    expect(countActiveFilters(EMPTY_URL_FILTER)).toBe(0);
    expect(countActiveFilters({ kategoriIds: ["a"], ukuran: ["M", "L"], warna: ["x"], newArrival: true })).toBe(5);
  });
});

function v(ukuran: string, warna: string) {
  return { id: `${ukuran}-${warna}`, ukuran, warna, sku: `${ukuran}${warna}`, stok: 5 };
}
function prod(id: string, kategoriId: string, variants: ReturnType<typeof v>[]) {
  return {
    id,
    namaProduk: `Produk ${id}`,
    kategoriId,
    harga: 1,
    isNewArrival: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    variants,
  } as unknown as Product;
}
const CATS = [
  { id: "k1", namaKategori: "Atasan" },
  { id: "k2", namaKategori: "Bawahan" },
] as unknown as Category[];
const PRODUCTS = [
  prod("A", "k1", [v("M", "65 BLUE")]),
  prod("B", "k1", [v("S", "00 WHITE")]),
  prod("C", "k2", [v("M", "65 BLUE")]),
];
const names = () => screen.queryAllByTestId("product-card").map((e) => e.textContent);

describe("ProductShopView — filter awal dari URL & sinkronisasi ke URL", () => {
  beforeEach(() => window.history.replaceState(null, "", "/produk?search=produk"));

  it("filter awal (kategori, ukuran, warna) langsung diterapkan pada hasil", () => {
    render(
      <ProductShopView
        products={PRODUCTS}
        categories={CATS}
        initialSearch="produk"
        initialKategoriIds={["k1"]}
        initialUkuran={["M"]}
        initialWarna={["65 BLUE"]}
      />
    );
    expect(names()).toEqual(["Produk A"]);
  });

  it("syncFiltersToUrl: mengubah filter di sidebar menulis URL (keyword dipertahankan) dan mengirim event", async () => {
    const user = userEvent.setup();
    const onEvent = vi.fn();
    window.addEventListener("nutwear:product-filter-url-change", onEvent);
    render(<ProductShopView products={PRODUCTS} categories={CATS} initialSearch="produk" syncFiltersToUrl />);
    const aside = within(document.querySelector("aside") as HTMLElement);

    await user.click(aside.getByRole("checkbox", { name: "Atasan" }));
    expect(window.location.search).toBe("?search=produk&kategori=k1");
    expect(onEvent).toHaveBeenCalledTimes(1);

    await user.click(aside.getByRole("checkbox", { name: "M" }));
    expect(window.location.search).toBe("?search=produk&kategori=k1&ukuran=M");

    await user.click(aside.getByRole("button", { name: "Reset" }));
    expect(window.location.search).toBe("?search=produk");
    window.removeEventListener("nutwear:product-filter-url-change", onEvent);
  });

  it("tanpa syncFiltersToUrl URL tidak disentuh (mis. halaman Kategori)", async () => {
    const user = userEvent.setup();
    render(<ProductShopView products={PRODUCTS} categories={CATS} />);
    const aside = within(document.querySelector("aside") as HTMLElement);
    await user.click(aside.getByRole("checkbox", { name: "Atasan" }));
    expect(window.location.search).toBe("?search=produk");
  });
});

describe("Halaman Produk (server) — membaca keyword & filter dari URL", () => {
  beforeEach(() => {
    h.getProducts.mockReset().mockResolvedValue({ items: PRODUCTS, meta: {} });
    h.getCategories.mockReset().mockResolvedValue(CATS);
  });

  function findShopView(node: React.ReactNode): React.ReactElement | null {
    if (!React.isValidElement(node)) return null;
    if ((node.type as { name?: string }).name === "ProductShopView") return node;
    const children = (node.props as { children?: React.ReactNode }).children;
    for (const child of React.Children.toArray(children)) {
      const found = findShopView(child);
      if (found) return found;
    }
    return null;
  }

  it("meneruskan filter dari URL ke ProductShopView dan hanya mengirim search ke API (parameter sama seperti sebelumnya)", async () => {
    const el = await ProdukPage({
      searchParams: Promise.resolve({
        search: "kaos",
        kategori: ["k1", "k2"],
        ukuran: "M",
        warna: ["65 BLUE"],
        newArrival: "1",
      }),
    });
    expect(h.getProducts).toHaveBeenCalledWith({ pageSize: 100, search: "kaos" });
    const view = findShopView(el);
    expect(view).not.toBeNull();
    const props = view!.props as Record<string, unknown>;
    expect(props.initialSearch).toBe("kaos");
    expect(props.initialKategoriIds).toEqual(["k1", "k2"]);
    expect(props.initialUkuran).toEqual(["M"]);
    expect(props.initialWarna).toEqual(["65 BLUE"]);
    expect(props.initialNewArrival).toBe(true);
    expect(props.itemAlign).toBe("start");
    expect(props.syncFiltersToUrl).toBe(true);
  });

  it("key berubah saat keyword/filter di URL berubah, supaya state lama tidak tertinggal", async () => {
    const a = findShopView(await ProdukPage({ searchParams: Promise.resolve({ search: "a" }) }));
    const b = findShopView(await ProdukPage({ searchParams: Promise.resolve({ search: "b" }) }));
    const c = findShopView(await ProdukPage({ searchParams: Promise.resolve({ search: "a", ukuran: "M" }) }));
    expect(a!.key).not.toBe(b!.key);
    expect(a!.key).not.toBe(c!.key);
  });

  it("URL lama /produk?kategori=<id> dan ?newArrival=1 tetap bekerja; tanpa param = tanpa filter", async () => {
    const old = findShopView(
      await ProdukPage({ searchParams: Promise.resolve({ kategori: "k2", newArrival: "1" }) })
    )!.props as Record<string, unknown>;
    expect(old.initialKategoriIds).toEqual(["k2"]);
    expect(old.initialNewArrival).toBe(true);
    expect(h.getProducts).toHaveBeenLastCalledWith({ pageSize: 100, search: undefined });

    const none = findShopView(await ProdukPage({ searchParams: Promise.resolve({}) }))!.props as Record<string, unknown>;
    expect(none.initialKategoriIds).toEqual([]);
    expect(none.initialNewArrival).toBe(false);
  });
});
