import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Product } from "@/types/product";

vi.mock("@/components/shared/ProductCard", () => ({
  ProductCard: ({ product, className }: { product: Product; className?: string }) => (
    <div data-testid="product-card" className={className}>
      {product.namaProduk}
    </div>
  ),
}));

import { ProductShopView } from "@/features/product/components/ProductShopView";

function makeProduct(i: number): Product {
  return {
    id: `p${i}`,
    namaProduk: `Produk ${i}`,
    kategoriId: "k1",
    harga: 100000 + i,
    isNewArrival: false,
    createdAt: new Date(2026, 0, i + 1).toISOString(),
    variants: [],
  } as unknown as Product;
}

const make = (n: number) => Array.from({ length: n }, (_, i) => makeProduct(i + 1));

function getGrid(container: HTMLElement) {
  const card = container.querySelector('[data-testid="product-card"]');
  expect(card).not.toBeNull();
  return card!.parentElement as HTMLElement;
}

describe("ProductShopView — alignment daftar produk", () => {
  it.each([1, 2, 3, 4, 5, 7, 8])("itemAlign=\"start\" dengan %i produk: semua baris mulai dari kiri", (n) => {
    const { container } = render(<ProductShopView products={make(n)} categories={[]} itemAlign="start" />);
    const grid = getGrid(container);
    expect(grid.className).toContain("justify-start");
    expect(grid.className).not.toContain("justify-center");
    expect(screen.getAllByTestId("product-card")).toHaveLength(n);
  });

  it("default (halaman Kategori) tetap rata tengah", () => {
    const { container } = render(<ProductShopView products={make(5)} categories={[]} />);
    const grid = getGrid(container);
    expect(grid.className).toContain("justify-center");
    expect(grid.className).not.toContain("justify-start");
  });

  it("lebar card responsif (2 kolom mobile, 4 kolom mulai sm) dan gap tidak berubah", () => {
    const { container } = render(<ProductShopView products={make(5)} categories={[]} itemAlign="start" />);
    const card = container.querySelector('[data-testid="product-card"]') as HTMLElement;
    expect(card.className).toContain("w-[calc(50%-0.75rem)]");
    expect(card.className).toContain("sm:w-[calc(25%-1.125rem)]");
    expect(getGrid(container).className).toContain("gap-x-6 gap-y-10");
  });

  it("halaman Produk memakai itemAlign=\"start\" dan Kategori tidak", async () => {
    const fs = await import("node:fs");
    const produk = fs.readFileSync("app/(shop)/produk/page.tsx", "utf8");
    const kategori = fs.readFileSync("app/(shop)/kategori/[id]/page.tsx", "utf8");
    expect(produk).toContain('itemAlign="start"');
    expect(kategori).not.toContain("itemAlign");
  });
});
