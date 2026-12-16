import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Product } from "@/types/product";

const h = vi.hoisted(() => ({ getById: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock("@/services/productService", () => ({ productService: h }));
vi.mock("@/features/admin/components/VariantManager", () => ({ VariantManager: () => null }));
vi.mock("@/features/admin/components/ProductPhotoManager", () => ({ ProductPhotoManager: () => null }));
vi.mock("@/features/admin/components/ProductFeatureManager", () => ({ ProductFeatureManager: () => null }));

import { ProductForm } from "@/features/admin/components/ProductForm";
import { ProductDescription } from "@/features/product/components/ProductDescription";
import { useAdminCategoryStore } from "@/stores/adminCategoryStore";

const CATEGORY = "22222222-2222-4222-8222-222222222222";
const base = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "kaos",
  namaProduk: "Kaos Polos",
  kategoriId: CATEGORY,
  harga: 100000,
  genders: ["uniseks"],
  deskripsi: null,
  images: [],
  variants: [],
  features: [],
} as unknown as Product;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  useAdminCategoryStore.setState({
    categories: [{ id: CATEGORY, namaKategori: "Atasan" }] as never,
    fetchCategories: vi.fn(),
  } as never);
});

describe("Phase 3 — form produk", () => {
  it("tidak menampilkan input Berat maupun textarea Deskripsi; Detail Produk tetap ada", () => {
    render(<ProductForm onSuccess={vi.fn()} />);
    expect(screen.queryByText(/berat/i)).toBeNull();
    expect(screen.queryByText("Deskripsi")).toBeNull();
    expect(screen.queryByPlaceholderText("Deskripsi produk")).toBeNull();
    expect(screen.getByPlaceholderText("Informasi detail produk")).toBeInTheDocument();
  });

  it("produk baru bisa disimpan tanpa berat/deskripsi", async () => {
    const user = userEvent.setup();
    h.create.mockResolvedValue(base);
    render(<ProductForm onSuccess={vi.fn()} />);
    await user.type(screen.getByPlaceholderText("Nama produk"), "Kaos Polos");
    await user.selectOptions(screen.getByRole("combobox"), CATEGORY);
    await user.type(screen.getByPlaceholderText("249000"), "100000");
    await user.type(screen.getByPlaceholderText("Informasi detail produk"), "Katun combed");
    await user.click(screen.getByRole("button", { name: /Simpan & Lanjut/ }));
    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    const payload = h.create.mock.calls[0][0];
    expect(payload).toMatchObject({ namaProduk: "Kaos Polos", detailInfo: "Katun combed" });
    expect(payload).not.toHaveProperty("berat");
    expect(payload).not.toHaveProperty("deskripsi");
  });

  it("edit produk lama (deskripsi pendek) tidak diblokir validasi dan tidak mengirim deskripsi", async () => {
    const user = userEvent.setup();
    const legacy = { ...base, deskripsi: "Lama" } as Product;
    h.getById.mockResolvedValue(legacy);
    h.update.mockResolvedValue(legacy);
    render(<ProductForm initialData={legacy} onSuccess={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(h.update).toHaveBeenCalledTimes(1));
    expect(h.update.mock.calls[0][1]).not.toHaveProperty("deskripsi");
  });

  it("draft lama di browser yang masih berisi berat/deskripsi tidak ikut terkirim", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      "nutwear_draft:product:create:new",
      JSON.stringify({
        version: 1, entity: "product", formType: "create", itemId: "new", savedAt: new Date().toISOString(),
        data: { namaProduk: "Dari Draft", categoryId: CATEGORY, harga: 100000, genders: ["uniseks"], berat: 500, deskripsi: "teks draft lama" },
      })
    );
    h.create.mockResolvedValue(base);
    render(<ProductForm onSuccess={vi.fn()} />);
    await waitFor(() => expect(screen.getByPlaceholderText("Nama produk")).toHaveValue("Dari Draft"));
    await user.click(screen.getByRole("button", { name: /Simpan & Lanjut/ }));
    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    expect(h.create.mock.calls[0][0]).not.toHaveProperty("berat");
    expect(h.create.mock.calls[0][0]).not.toHaveProperty("deskripsi");
  });
});

describe("Phase 3 — section Deskripsi pelanggan", () => {
  const title = () => screen.getByRole("heading", { name: "Deskripsi" });

  it("produk lama: judul dan teks deskripsi lama tetap tampil", () => {
    render(<ProductDescription product={{ ...base, deskripsi: "Teks lama produk" }} />);
    expect(title()).toBeInTheDocument();
    expect(screen.getByText("Teks lama produk")).toBeInTheDocument();
  });

  it("produk baru tanpa fitur: judul tetap tampil dengan pesan kosong", () => {
    render(<ProductDescription product={base} />);
    expect(title()).toBeInTheDocument();
    expect(screen.getAllByText("Informasi belum tersedia.").length).toBeGreaterThan(0);
  });

  it("fitur produk tampil menggantikan teks lama", () => {
    render(
      <ProductDescription
        product={{ ...base, deskripsi: "Teks lama", features: [{ id: "f", imageUrl: "/a.jpg", deskripsi: "Bahan adem", sortOrder: 0 }] }}
      />
    );
    expect(title()).toBeInTheDocument();
    expect(screen.getByText("Bahan adem")).toBeInTheDocument();
    expect(screen.queryByText("Teks lama")).toBeNull();
  });
});
