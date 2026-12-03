import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Category, Product, ProductColor } from "@/types/product";
import { parseColorLabel, matchesColorQuery } from "@/utils/colorFilter";

vi.mock("@/components/shared/ProductCard", () => ({
  ProductCard: ({ product, className }: { product: Product; className?: string }) => (
    <div data-testid="product-card" className={className}>
      {product.namaProduk}
    </div>
  ),
}));

import { ColorFilterDropdown } from "@/features/product/components/ColorFilterDropdown";
import { ProductShopView } from "@/features/product/components/ProductShopView";

const COLORS: ProductColor[] = [
  { code: "00 WHITE", hex: "#F5F5F0" },
  { code: "65 BLUE", hex: "#5B7C99" },
  { code: "65 NAVY", hex: "#243B53" },
  { code: "12 BLACK", hex: "#1A1A1A" },
  { code: "Hitam", hex: "#1A1A1A" },
];

function Harness({ initial = [] as string[] }) {
  const [selected, setSelected] = useState<string[]>(initial);
  return (
    <ColorFilterDropdown
      options={COLORS}
      selected={selected}
      onToggle={(v) => setSelected((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]))}
    />
  );
}

describe("colorFilter util", () => {
  it("memisahkan kode angka dan nama dari data yang ada, tanpa mengarang ID", () => {
    expect(parseColorLabel("65 BLUE")).toEqual({ id: "65", name: "BLUE" });
    expect(parseColorLabel("00 WHITE")).toEqual({ id: "00", name: "WHITE" });
    expect(parseColorLabel("Hitam")).toEqual({ id: null, name: "Hitam" });
  });

  it("matchesColorQuery: nama, ID, string lengkap, dan kata kunci kosong", () => {
    expect(matchesColorQuery("65 BLUE", "blu")).toBe(true);
    expect(matchesColorQuery("65 BLUE", "65")).toBe(true);
    expect(matchesColorQuery("65 BLUE", "6")).toBe(true);
    expect(matchesColorQuery("65 BLUE", "65 blue")).toBe(true);
    expect(matchesColorQuery("65 BLUE", "5")).toBe(false);
    expect(matchesColorQuery("Hitam", "65")).toBe(false);
    expect(matchesColorQuery("65 BLUE", "  ")).toBe(true);
  });
});

describe("ColorFilterDropdown", () => {
  it("terbuka & tertutup lewat tombol, Escape, dan klik di luar", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <Harness />
        <button>luar</button>
      </div>
    );
    expect(screen.queryByPlaceholderText("Cari nama atau ID warna")).toBeNull();

    await user.click(screen.getByRole("button", { name: /pilih warna/i }));
    expect(screen.getByPlaceholderText("Cari nama atau ID warna")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /pilih warna/i }));
    expect(screen.queryByPlaceholderText("Cari nama atau ID warna")).toBeNull();

    await user.click(screen.getByRole("button", { name: /pilih warna/i }));
    await user.keyboard("{Escape}");
    expect(screen.queryByPlaceholderText("Cari nama atau ID warna")).toBeNull();

    await user.click(screen.getByRole("button", { name: /pilih warna/i }));
    await user.click(screen.getByText("luar"));
    expect(screen.queryByPlaceholderText("Cari nama atau ID warna")).toBeNull();
  });

  it("search berdasarkan nama warna", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: /pilih warna/i }));
    await user.type(screen.getByPlaceholderText("Cari nama atau ID warna"), "blue");
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByText("65 BLUE")).toBeInTheDocument();
  });

  it("search berdasarkan color ID yang tersedia", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: /pilih warna/i }));
    await user.type(screen.getByPlaceholderText("Cari nama atau ID warna"), "65");
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(2);
    expect(screen.getByText("65 BLUE")).toBeInTheDocument();
    expect(screen.getByText("65 NAVY")).toBeInTheDocument();
  });

  it("menampilkan empty state saat tidak ada hasil", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: /pilih warna/i }));
    await user.type(screen.getByPlaceholderText("Cari nama atau ID warna"), "zzz");
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent("tidak ditemukan");
  });

  it("multi-select; pilihan tetap ada saat search berubah dan saat dropdown ditutup-dibuka", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: /pilih warna/i }));
    await user.click(screen.getByRole("checkbox", { name: /65 BLUE/ }));
    await user.click(screen.getByRole("checkbox", { name: /00 WHITE/ }));
    expect(screen.getByRole("button", { name: /2 warna dipilih/i })).toBeInTheDocument();

    // search yang tidak memuat warna terpilih tidak menghapus pilihan
    await user.type(screen.getByPlaceholderText("Cari nama atau ID warna"), "black");
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /2 warna dipilih/i })).toBeInTheDocument();

    // tutup lalu buka lagi
    await user.click(screen.getByRole("button", { name: /2 warna dipilih/i }));
    await user.click(screen.getByRole("button", { name: /2 warna dipilih/i }));
    const input = screen.getByPlaceholderText("Cari nama atau ID warna");
    await user.clear(input);
    expect(screen.getByRole("checkbox", { name: /65 BLUE/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /00 WHITE/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /12 BLACK/ })).not.toBeChecked();
  });
});

// ---------- Integrasi dengan ProductShopView + sidebar asli ----------
function variant(ukuran: string, warna: string) {
  return { id: `${ukuran}-${warna}`, ukuran, warna, sku: `${ukuran}${warna}`, stok: 5 };
}
function product(id: string, kategoriId: string, variants: ReturnType<typeof variant>[], extra: Partial<Product> = {}) {
  return {
    id,
    namaProduk: `Produk ${id}`,
    kategoriId,
    harga: 100000,
    isNewArrival: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    variants,
    ...extra,
  } as unknown as Product;
}
const CATEGORIES = [
  { id: "k1", namaKategori: "Kaos" },
  { id: "k2", namaKategori: "Celana" },
] as unknown as Category[];
const PRODUCTS = [
  product("A", "k1", [variant("M", "65 BLUE"), variant("L", "65 BLUE")]),
  product("B", "k1", [variant("S", "00 WHITE")]),
  product("C", "k2", [variant("M", "65 BLUE")]),
  product("D", "k2", [variant("XL", "12 BLACK")], { isNewArrival: true }),
  product("E", "k2", [variant("M", "12 BLACK")], { isNewArrival: true }),
];

function shownNames() {
  return screen.queryAllByTestId("product-card").map((el) => el.textContent);
}

describe("Filter warna terintegrasi di ProductShopView", () => {
  function renderView() {
    return render(<ProductShopView products={PRODUCTS} categories={CATEGORIES} itemAlign="start" />);
  }
  function sidebar() {
    // sidebar desktop (selalu dirender di DOM); modal mobile tertutup
    return within(document.querySelector("aside") as HTMLElement);
  }

  it("memilih satu warna menyaring produk", async () => {
    const user = userEvent.setup();
    renderView();
    expect(shownNames()).toHaveLength(5);
    await user.click(sidebar().getByRole("button", { name: /pilih warna/i }));
    await user.click(sidebar().getByRole("checkbox", { name: /65 BLUE/ }));
    expect(shownNames().sort()).toEqual(["Produk A", "Produk C"]);
  });

  it("memilih beberapa warna menampilkan gabungan (OR)", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(sidebar().getByRole("button", { name: /pilih warna/i }));
    await user.click(sidebar().getByRole("checkbox", { name: /65 BLUE/ }));
    await user.click(sidebar().getByRole("checkbox", { name: /00 WHITE/ }));
    expect(shownNames().sort()).toEqual(["Produk A", "Produk B", "Produk C"]);
  });

  it("search lalu pilih lewat color ID", async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(sidebar().getByRole("button", { name: /pilih warna/i }));
    await user.type(sidebar().getByPlaceholderText("Cari nama atau ID warna"), "12");
    await user.click(sidebar().getByRole("checkbox", { name: /12 BLACK/ }));
    expect(shownNames().sort()).toEqual(["Produk D", "Produk E"]);
  });

  it("kombinasi warna + ukuran + kategori + new arrival, dan reset", async () => {
    const user = userEvent.setup();
    renderView();
    // warna 65 BLUE + ukuran M -> A dan C
    await user.click(sidebar().getByRole("button", { name: /pilih warna/i }));
    await user.click(sidebar().getByRole("checkbox", { name: /65 BLUE/ }));
    await user.click(sidebar().getByRole("checkbox", { name: "M" }));
    expect(shownNames().sort()).toEqual(["Produk A", "Produk C"]);

    // + kategori Celana -> C
    await user.click(sidebar().getByRole("checkbox", { name: "Celana" }));
    expect(shownNames()).toEqual(["Produk C"]);

    // + New Arrival -> kosong (C bukan new arrival)
    await user.click(sidebar().getByRole("checkbox", { name: "New Arrival" }));
    expect(shownNames()).toEqual([]);
    expect(screen.getByText("Produk tidak ditemukan")).toBeInTheDocument();

    // reset mengembalikan semua produk
    await user.click(sidebar().getByRole("button", { name: "Reset" }));
    expect(shownNames()).toHaveLength(5);
  });

  it("daftar warna di dropdown unik & tidak bergantung huruf besar/kecil", async () => {
    const user = userEvent.setup();
    render(
      <ProductShopView
        products={[
          product("X", "k1", [variant("M", "65 BLUE")]),
          product("Y", "k1", [variant("M", "65 blue")]),
        ]}
        categories={CATEGORIES}
      />
    );
    await user.click(sidebar().getByRole("button", { name: /pilih warna/i }));
    expect(sidebar().getAllByRole("checkbox", { name: /65 blue/i })).toHaveLength(1);
  });
});
