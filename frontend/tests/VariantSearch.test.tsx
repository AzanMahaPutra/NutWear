import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Product, ProductVariant } from "@/types/product";

const h = vi.hoisted(() => ({
  getById: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  addVariant: vi.fn(),
  updateVariant: vi.fn(),
  removeVariant: vi.fn(),
  getMinimumStock: vi.fn(),
}));

vi.mock("@/services/productService", () => ({
  productService: {
    getById: h.getById,
    update: h.update,
    create: h.create,
    addVariant: h.addVariant,
    updateVariant: h.updateVariant,
    removeVariant: h.removeVariant,
  },
}));
vi.mock("@/services/stockService", () => ({ stockService: { getMinimumStock: h.getMinimumStock } }));
vi.mock("@/features/admin/components/ProductPhotoManager", () => ({ ProductPhotoManager: () => null }));
vi.mock("@/features/admin/components/ProductFeatureManager", () => ({ ProductFeatureManager: () => null }));

import { filterVariants } from "@/utils/variantSearch";
import { VariantManager } from "@/features/admin/components/VariantManager";
import { ProductForm } from "@/features/admin/components/ProductForm";
import { useAdminCategoryStore } from "@/stores/adminCategoryStore";
import { useAdminProductStore } from "@/stores/adminProductStore";
import { useToastStore } from "@/stores/toastStore";

function mk(id: string, ukuran: string, warna: string, sku: string, stok = 10): ProductVariant {
  return { id, ukuran, warna, sku, stok };
}

const VARIANTS: ProductVariant[] = [
  mk("v1", "S", "00 WHITE", "KAOS-WHITE-S"),
  mk("v2", "M", "00 WHITE", "KAOS-WHITE-M"),
  mk("v3", "L", "65 BLUE", "KAOS-BLUE-L"),
  mk("v4", "XL", "12 BLACK", "KAOS-BLACK-XL", 3),
  mk("v5", "M", "12 BLACK", "KAOS-BLACK-M", 0),
];

const searchBox = () => screen.getByRole("searchbox", { name: "Cari varian" });
const rows = () => screen.queryAllByRole("button", { name: "Edit varian" });
const skuTexts = () => screen.queryAllByText(/SKU: /).map((el) => el.textContent ?? "");

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  useToastStore.setState({ toasts: [] });
  h.getMinimumStock.mockResolvedValue(15);
});

describe("filterVariants (util)", () => {
  it("keyword kosong / spasi mengembalikan semua varian", () => {
    expect(filterVariants(VARIANTS, "")).toBe(VARIANTS);
    expect(filterVariants(VARIANTS, "   ")).toBe(VARIANTS);
  });
  it("cocok per ukuran, warna, SKU", () => {
    expect(filterVariants(VARIANTS, "xl").map((v) => v.id)).toEqual(["v4"]);
    expect(filterVariants(VARIANTS, "blue").map((v) => v.id)).toEqual(["v3"]);
    expect(filterVariants(VARIANTS, "KAOS-BLACK-M").map((v) => v.id)).toEqual(["v5"]);
  });
  it("case-insensitive dan multi-kata (AND)", () => {
    expect(filterVariants(VARIANTS, "bLuE").map((v) => v.id)).toEqual(["v3"]);
    expect(filterVariants(VARIANTS, "00 white").map((v) => v.id)).toEqual(["v1", "v2"]);
    expect(filterVariants(VARIANTS, "m white").map((v) => v.id)).toEqual(["v2"]);
  });
  it("tidak ada yang cocok -> array kosong, dan tidak mengubah input", () => {
    const copy = [...VARIANTS];
    expect(filterVariants(VARIANTS, "zzz")).toEqual([]);
    expect(VARIANTS).toEqual(copy);
  });
});

describe("VariantManager — search", () => {
  function setup(onChange = vi.fn()) {
    const user = userEvent.setup();
    render(<VariantManager productId="p1" initialVariants={VARIANTS} onVariantsChange={onChange} />);
    return { user, onChange };
  }

  it("menampilkan semua varian dan kotak search di awal", () => {
    setup();
    expect(searchBox()).toBeInTheDocument();
    expect(rows()).toHaveLength(5);
    expect(screen.queryByText(/Menampilkan/)).not.toBeInTheDocument();
  });

  it("search berdasarkan ukuran", async () => {
    const { user } = setup();
    await user.type(searchBox(), "XL");
    expect(rows()).toHaveLength(1);
    expect(skuTexts()[0]).toContain("KAOS-BLACK-XL");
    expect(screen.getByText("Menampilkan 1 dari 5 varian")).toBeInTheDocument();
  });

  it("search berdasarkan warna", async () => {
    const { user } = setup();
    await user.type(searchBox(), "white");
    expect(rows()).toHaveLength(2);
    expect(skuTexts().join("|")).toContain("KAOS-WHITE-S");
    expect(skuTexts().join("|")).toContain("KAOS-WHITE-M");
  });

  it("search berdasarkan SKU", async () => {
    const { user } = setup();
    await user.type(searchBox(), "KAOS-BLUE");
    expect(rows()).toHaveLength(1);
    expect(skuTexts()[0]).toContain("KAOS-BLUE-L");
  });

  it("case berbeda menghasilkan hasil yang sama", async () => {
    const { user } = setup();
    await user.type(searchBox(), "kaos-black");
    expect(rows()).toHaveLength(2);
    await user.clear(searchBox());
    await user.type(searchBox(), "KAOS-BLACK");
    expect(rows()).toHaveLength(2);
  });

  it("hasil kosong menampilkan empty state dan bisa dibersihkan", async () => {
    const { user } = setup();
    await user.type(searchBox(), "tidak-ada");
    expect(rows()).toHaveLength(0);
    expect(screen.getByText(/Tidak ada varian yang cocok/)).toBeInTheDocument();
    expect(screen.getByText("Menampilkan 0 dari 5 varian")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hapus pencarian" }));
    expect(searchBox()).toHaveValue("");
    expect(rows()).toHaveLength(5);
  });

  it("mengetik tidak memicu request API baru", async () => {
    const { user } = setup();
    await waitFor(() => expect(h.getMinimumStock).toHaveBeenCalledTimes(1));
    await user.type(searchBox(), "kaos-white-m");
    await user.clear(searchBox());
    await user.type(searchBox(), "blue");
    expect(h.getMinimumStock).toHaveBeenCalledTimes(1);
    expect(h.updateVariant).not.toHaveBeenCalled();
    expect(h.removeVariant).not.toHaveBeenCalled();
    expect(h.addVariant).not.toHaveBeenCalled();
  });

  it("edit varian hasil search tersimpan; ubah keyword sesudahnya; varian lain tidak hilang", async () => {
    const { user, onChange } = setup();
    h.updateVariant.mockResolvedValue(mk("v3", "L", "65 BLUE", "KAOS-BLUE-L", 99));

    await user.type(searchBox(), "blue");
    await user.click(rows()[0]);
    const stokInput = screen.getByPlaceholderText("Stok");
    await user.clear(stokInput);
    await user.type(stokInput, "99");
    await user.click(screen.getByRole("button", { name: /Simpan/ }));

    await waitFor(() => expect(h.updateVariant).toHaveBeenCalledTimes(1));
    expect(h.updateVariant).toHaveBeenCalledWith("v3", { ukuran: "L", warna: "65 BLUE", sku: "KAOS-BLUE-L", stok: 99 });

    // Parent menerima SEMUA varian (5), bukan hanya hasil filter.
    const lastCall = onChange.mock.calls.at(-1)![0] as ProductVariant[];
    expect(lastCall).toHaveLength(5);
    expect(lastCall.find((v) => v.id === "v3")!.stok).toBe(99);

    // Ubah keyword -> varian yang baru diedit tetap menampilkan nilai baru.
    await user.clear(searchBox());
    await user.type(searchBox(), "L");
    await waitFor(() => expect(screen.getByText("Stok: 99")).toBeInTheDocument());
    await user.clear(searchBox());
    expect(rows()).toHaveLength(5);
    expect(screen.getByText("Stok: 99")).toBeInTheDocument();
  });

  it("edit yang membuat varian tak cocok keyword: data tetap ada, tampil lagi saat search dihapus", async () => {
    const { user, onChange } = setup();
    h.updateVariant.mockResolvedValue(mk("v3", "L", "99 GREEN", "KAOS-BLUE-L", 10));

    await user.type(searchBox(), "65 blue");
    await user.click(rows()[0]);
    const warnaInput = screen.getByPlaceholderText("Warna");
    await user.clear(warnaInput);
    await user.type(warnaInput, "99 GREEN");
    await user.click(screen.getByRole("button", { name: /Simpan/ }));

    await waitFor(() => expect(h.updateVariant).toHaveBeenCalled());
    await waitFor(() => expect(rows()).toHaveLength(0)); // tersaring, bukan hilang
    expect(onChange.mock.calls.at(-1)![0]).toHaveLength(5);
    expect(screen.getByText("Menampilkan 0 dari 5 varian")).toBeInTheDocument();
    expect(useToastStore.getState().toasts.at(-1)?.message).toMatch(/tidak cocok dengan pencarian/);

    await user.click(screen.getByRole("button", { name: "Hapus pencarian" }));
    expect(rows()).toHaveLength(5);
    expect(screen.getByText(/99 GREEN/)).toBeInTheDocument();
  });

  it("hapus varian dari hasil search hanya menghapus varian itu", async () => {
    const { user, onChange } = setup();
    h.removeVariant.mockResolvedValue(undefined);

    await user.type(searchBox(), "KAOS-WHITE-M");
    await user.click(screen.getByRole("button", { name: "Hapus varian" }));
    await user.click(await screen.findByRole("button", { name: "Ya, Hapus" }));

    await waitFor(() => expect(h.removeVariant).toHaveBeenCalledWith("v2"));
    const remaining = onChange.mock.calls.at(-1)![0] as ProductVariant[];
    expect(remaining.map((v) => v.id)).toEqual(["v1", "v3", "v4", "v5"]);

    await user.clear(searchBox());
    await waitFor(() => expect(rows()).toHaveLength(4));
  });

  it("varian yang tidak tampil tetap ada saat varian lain diedit (tidak ikut terhapus)", async () => {
    const { user, onChange } = setup();
    h.updateVariant.mockResolvedValue(mk("v1", "S", "00 WHITE", "KAOS-WHITE-S", 1));
    await user.type(searchBox(), "KAOS-WHITE-S");
    expect(rows()).toHaveLength(1);
    await user.click(rows()[0]);
    await user.click(screen.getByRole("button", { name: /Simpan/ }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect((onChange.mock.calls.at(-1)![0] as ProductVariant[]).map((v) => v.id)).toEqual(["v1", "v2", "v3", "v4", "v5"]);
  });

  it("validasi edit tetap berlaku (SKU kosong ditolak, tanpa request)", async () => {
    const { user } = setup();
    await user.type(searchBox(), "blue");
    await user.click(rows()[0]);
    await user.clear(screen.getByPlaceholderText("SKU"));
    await user.click(screen.getByRole("button", { name: /Simpan/ }));
    expect(h.updateVariant).not.toHaveBeenCalled();
    expect(useToastStore.getState().toasts.at(-1)).toMatchObject({
      message: "Ukuran, warna, dan SKU wajib diisi",
      type: "error",
    });
  });

  it("Enter di kotak search tidak men-submit form induk", async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const user = userEvent.setup();
    render(
      <form onSubmit={onSubmit}>
        <VariantManager productId="p1" initialVariants={VARIANTS} />
      </form>
    );
    await user.type(searchBox(), "blue{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(1);
  });

  it("tombol X membersihkan keyword", async () => {
    const { user } = setup();
    await user.type(searchBox(), "blue");
    await user.click(screen.getByRole("button", { name: "Hapus pencarian varian" }));
    expect(searchBox()).toHaveValue("");
    expect(rows()).toHaveLength(5);
  });

  it("tanpa varian: kotak search tidak tampil", () => {
    render(<VariantManager productId="p1" initialVariants={[]} />);
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });
});

describe("ProductForm — submit setelah search & edit varian", () => {
  const PRODUCT = {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "kaos",
    namaProduk: "Kaos Polos",
    kategoriId: "22222222-2222-4222-8222-222222222222",
    harga: 100000,
    hargaPromo: null,
    hargaPromoColor: "#dc2626",
    promoMulai: null,
    promoSelesai: null,
    deskripsi: "Deskripsi kaos polos yang cukup panjang",
    isNewArrival: false,
    isRecommended: false,
    genders: ["uniseks"],
    isActive: true,
    images: [],
    features: [],
    variants: VARIANTS,
  } as unknown as Product;

  it("submit setelah search+edit: payload produk tidak berubah dan seluruh varian tetap tersimpan", async () => {
    const user = userEvent.setup();
    useAdminCategoryStore.setState({
      categories: [{ id: PRODUCT.kategoriId, namaKategori: "Atasan" }] as never,
      fetchCategories: vi.fn(),
    } as never);
    useAdminProductStore.setState({ products: [PRODUCT] });
    h.getById.mockResolvedValue(PRODUCT);
    h.update.mockImplementation(async (_id: string, data: object) => ({ ...PRODUCT, ...data }));
    h.updateVariant.mockResolvedValue(mk("v3", "L", "65 BLUE", "KAOS-BLUE-L", 77));
    const onSuccess = vi.fn();

    render(<ProductForm initialData={PRODUCT} onSuccess={onSuccess} />);
    await waitFor(() => expect(h.getById).toHaveBeenCalled());

    // search -> edit varian yang ditemukan
    await user.type(searchBox(), "blue");
    expect(rows()).toHaveLength(1);
    await user.click(rows()[0]);
    const stok = screen.getByPlaceholderText("Stok");
    await user.clear(stok);
    await user.type(stok, "77");
    await user.click(screen.getByRole("button", { name: /^Simpan$/ }));
    await waitFor(() => expect(h.updateVariant).toHaveBeenCalledTimes(1));

    // ubah keyword, lalu submit produk
    await user.clear(searchBox());
    await user.type(searchBox(), "xl");
    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(h.update).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());

    // Payload produk tidak memuat `variants` (struktur payload tidak berubah).
    const payload = h.update.mock.calls[0][1] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("variants");
    expect(payload).toMatchObject({ namaProduk: "Kaos Polos", categoryId: PRODUCT.kategoriId, harga: 100000 });
    expect(payload).not.toHaveProperty("berat");
    expect(payload).not.toHaveProperty("deskripsi");

    // Seluruh 5 varian (termasuk yang sedang tersaring & yang diedit) masih ada.
    await user.clear(searchBox());
    expect(rows()).toHaveLength(5);
    expect(screen.getByText("Stok: 77")).toBeInTheDocument();
    for (const sku of ["KAOS-WHITE-S", "KAOS-WHITE-M", "KAOS-BLUE-L", "KAOS-BLACK-XL", "KAOS-BLACK-M"]) {
      expect(skuTexts().join("|")).toContain(sku);
    }
    expect(h.removeVariant).not.toHaveBeenCalled();
    expect(h.addVariant).not.toHaveBeenCalled();
  });
});
