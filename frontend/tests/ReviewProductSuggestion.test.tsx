import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Category, Product } from "@/types/product";

const h = vi.hoisted(() => ({
  getProducts: vi.fn(),
  getReviews: vi.fn(),
  getCategories: vi.fn(),
}));

vi.mock("@/services/productService", () => ({ productService: { getAll: h.getProducts } }));
vi.mock("@/services/reviewService", () => ({
  reviewService: {
    getAll: h.getReviews,
    remove: vi.fn(),
    updateStatus: vi.fn(),
    reply: vi.fn(),
    deleteReply: vi.fn(),
  },
}));
vi.mock("@/services/categoryService", () => ({ categoryService: { getAll: h.getCategories } }));

import { ReviewManagementView } from "@/features/admin/components/ReviewManagementView";

// ---------------------------------------------------------------- data palsu

const CATEGORIES = [
  { id: "k1", namaKategori: "Atasan" },
  { id: "k2", namaKategori: "Bawahan" },
] as unknown as Category[];

function prod(id: string, nama: string, kategoriId: string, sku: string | null, cover = true) {
  return {
    id,
    slug: nama.toLowerCase().replace(/\s+/g, "-"),
    namaProduk: nama,
    kategoriId,
    harga: 100000,
    images: cover ? [{ id: `${id}-img`, imageUrl: `https://img.test/${id}.jpg`, sortOrder: 0 }] : [],
    variants: sku ? [{ id: `${id}-v`, ukuran: "M", warna: "00 BLACK", sku, stok: 5 }] : [],
  } as unknown as Product;
}

const KAOS_POLOS = prod("p-polos", "Kaos Polos", "k1", "KP-001");
const KAOS_PREMIUM = prod("p-premium", "Kaos Polos Premium", "k1", "KPP-001");
const KAOS_OVERSIZE = prod("p-oversize", "Kaos Polos Oversize", "k2", "KPO-001", false);
const KEMBAR_1 = prod("p-kembar-111111", "Kaos Kembar", "k1", null);
const KEMBAR_2 = prod("p-kembar-222222", "Kaos Kembar", "k1", null);
const HOODIES = Array.from({ length: 45 }, (_, i) =>
  prod(`p-hoodie-${i + 1}`, `Hoodie Seri ${String(i + 1).padStart(2, "0")}`, "k1", `HD-${String(i + 1).padStart(3, "0")}`)
);
const ALL_PRODUCTS = [KAOS_POLOS, KAOS_PREMIUM, KAOS_OVERSIZE, KEMBAR_1, KEMBAR_2, ...HOODIES];

function review(id: string, product: Product, userName: string, rating = 5) {
  return {
    id,
    productId: product.id,
    productName: product.namaProduk,
    productSku: product.variants[0]?.sku ?? null,
    productThumbnail: null,
    userName,
    rating,
    comment: `Komentar ${id}`,
    createdAt: "2026-01-01T00:00:00.000Z",
    status: "ditampilkan",
    adminReply: null,
  };
}
const REVIEWS = [
  review("r1", KAOS_POLOS, "Andi"),
  review("r2", KAOS_PREMIUM, "Budi"),
  review("r3", KAOS_OVERSIZE, "Cici"),
  review("r4", HOODIES[0], "Dedi"),
];

/** Meniru GET /products: hanya ilike nama_produk, categoryId, pageSize, meta.total. */
function fakeProductApi({ search, categoryId, pageSize }: { search?: string; categoryId?: string; pageSize?: number }) {
  const q = (search ?? "").toLowerCase();
  const matched = ALL_PRODUCTS.filter(
    (x) => x.namaProduk.toLowerCase().includes(q) && (!categoryId || x.kategoriId === categoryId)
  );
  const size = pageSize ?? 12;
  return Promise.resolve({ items: matched.slice(0, size), meta: { page: 1, pageSize: size, total: matched.length } });
}

/** Meniru GET /reviews: productId = kecocokan persis; search = nama produk / SKU / nama user (partial). */
function fakeReviewApi(params: { rating?: number; productId?: string; categoryId?: string; search?: string }) {
  const q = (params.search ?? "").toLowerCase();
  const byId = new Map(ALL_PRODUCTS.map((p) => [p.id, p]));
  const items = REVIEWS.filter((r) => {
    const p = byId.get(r.productId)!;
    if (params.productId && r.productId !== params.productId) return false;
    if (params.categoryId && p.kategoriId !== params.categoryId) return false;
    if (params.rating && r.rating !== params.rating) return false;
    if (q) {
      const hit =
        r.productName.toLowerCase().includes(q) ||
        (r.productSku ?? "").toLowerCase().includes(q) ||
        r.userName.toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });
  return Promise.resolve(items);
}

const input = () => screen.getByPlaceholderText("Cari nama produk, SKU, atau nama pengguna...");
const suggestionList = () => screen.getByTestId("product-suggestion-list");
const reviewCalls = () => h.getReviews.mock.calls.map((c) => c[0]);
const productCalls = () => h.getProducts.mock.calls.map((c) => c[0]);

async function renderView() {
  render(<ReviewManagementView />);
  await screen.findByText("Komentar r1");
}

async function typeAndWaitForSuggestions(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.type(input(), text);
  await screen.findByTestId("product-suggestion-list");
}

beforeEach(() => {
  h.getProducts.mockReset().mockImplementation(fakeProductApi);
  h.getReviews.mockReset().mockImplementation(fakeReviewApi);
  h.getCategories.mockReset().mockResolvedValue(CATEGORIES);
});

// ------------------------------------------------------------------- tes

describe("Review Admin — suggestion produk di search bar", () => {
  it("nama produk menampilkan suggestion dari Product API sungguhan (debounce, hanya 1 request)", async () => {
    const user = userEvent.setup();
    await renderView();

    await user.type(input(), "kaos");
    // Belum ada request produk selama jeda debounce.
    expect(h.getProducts).not.toHaveBeenCalled();
    expect(await screen.findByText("Mencari produk...")).toBeInTheDocument();

    const list = await screen.findByTestId("product-suggestion-list");
    expect(productCalls()).toHaveLength(1); // 4 ketikan -> 1 request
    expect(productCalls()[0]).toMatchObject({ search: "kaos", pageSize: 30 });
    expect(within(list).getAllByRole("option")).toHaveLength(5); // Polos, Premium, Oversize, Kembar x2
  });

  it("hanya menampilkan data yang perlu: nama, kategori, SKU — bukan harga/stok", async () => {
    const user = userEvent.setup();
    await renderView();
    await typeAndWaitForSuggestions(user, "kaos polos");

    const options = within(suggestionList()).getAllByRole("option");
    expect(options).toHaveLength(3);
    expect(options[0]).toHaveTextContent("Kaos Polos");
    expect(options[0]).toHaveTextContent("Atasan · SKU: KP-001");
    expect(options[2]).toHaveTextContent("Bawahan · SKU: KPO-001");
    expect(suggestionList().textContent).not.toMatch(/Rp|100\.?000|stok/i);
  });

  it("banyak produk bernama serupa: semua tampil di daftar yang bisa di-scroll + info total", async () => {
    const user = userEvent.setup();
    await renderView();
    await typeAndWaitForSuggestions(user, "hoodie");

    const list = suggestionList();
    expect(within(list).getAllByRole("option")).toHaveLength(30); // batas 30 dari 45
    // Area scroll: tinggi dibatasi + overflow vertikal (jsdom tidak punya layout, jadi dicek lewat kelas).
    expect(list.className).toMatch(/max-h-60/);
    expect(list.className).toMatch(/overflow-y-auto/);
    expect(screen.getByText(/Menampilkan 30 dari 45 produk/)).toBeInTheDocument();
    // Setiap item punya SKU berbeda sebagai pembeda.
    expect(within(list).getAllByRole("option")[0]).toHaveTextContent("SKU: HD-001");
    expect(within(list).getAllByRole("option")[29]).toHaveTextContent("SKU: HD-030");
  });

  it("produk kembar (nama + kategori + SKU sama) dibedakan dengan akhiran ID", async () => {
    const user = userEvent.setup();
    await renderView();
    await typeAndWaitForSuggestions(user, "kembar");

    const options = within(suggestionList()).getAllByRole("option");
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent("Tanpa SKU");
    expect(options[0]).toHaveTextContent("ID …111111");
    expect(options[1]).toHaveTextContent("ID …222222");
  });

  it("memilih suggestion: field terisi nama, daftar tertutup, review difilter dengan productId (bukan teks)", async () => {
    const user = userEvent.setup();
    await renderView();
    await typeAndWaitForSuggestions(user, "kaos polos");

    // Item pertama = "Kaos Polos" (bukan "Kaos Polos Premium"/"Oversize" yang namanya mengandung teks sama).
    const first = within(suggestionList()).getAllByRole("option")[0];
    expect(first).toHaveTextContent(/^Kaos Polos\s*Atasan/);
    await user.click(first);

    expect(input()).toHaveValue("Kaos Polos");
    expect(screen.queryByTestId("product-suggestion-list")).not.toBeInTheDocument();
    // Hasil: hanya review "Kaos Polos"; "Kaos Polos Premium"/"Oversize" TIDAK ikut walau namanya mengandung teks yang sama.
    await waitFor(() => expect(screen.queryByText("Komentar r2")).not.toBeInTheDocument());
    expect(screen.getByText("Komentar r1")).toBeInTheDocument();
    expect(screen.queryByText("Komentar r3")).not.toBeInTheDocument();
    const last = reviewCalls().at(-1)!;
    expect(last.productId).toBe("p-polos");
    expect(last.search).toBeUndefined();
    expect(screen.getByTestId("selected-product-note")).toHaveTextContent("Kaos Polos");

    // Setelah jeda debounce lewat, tidak ada request ganda/susulan.
    const callsAfterSelect = reviewCalls().length;
    await new Promise((r) => setTimeout(r, 700));
    expect(reviewCalls()).toHaveLength(callsAfterSelect);
    // Memilih tidak memicu request suggestion baru untuk nama yang dipilih.
    expect(productCalls().every((c) => c.search === "kaos polos")).toBe(true);
  });

  it("search tanpa memilih suggestion tetap pencarian teks seperti sebelumnya (nama/SKU/user)", async () => {
    const user = userEvent.setup();
    await renderView();
    await typeAndWaitForSuggestions(user, "kaos polos");
    await user.keyboard("{Enter}"); // Enter tanpa sorotan = tutup daftar, tetap pencarian teks

    expect(screen.queryByTestId("product-suggestion-list")).not.toBeInTheDocument();
    await waitFor(() => expect(reviewCalls().at(-1)).toMatchObject({ search: "kaos polos" }));
    expect(reviewCalls().at(-1)!.productId).toBeUndefined();
    // Pencarian teks mencocokkan ketiga produk bernama serupa.
    await waitFor(() => expect(screen.getByText("Komentar r3")).toBeInTheDocument());
    expect(screen.getByText("Komentar r2")).toBeInTheDocument();

    // Pencarian lewat SKU & nama pengguna masih berfungsi.
    await user.clear(input());
    await user.type(input(), "Dedi");
    await waitFor(() => expect(reviewCalls().at(-1)).toMatchObject({ search: "Dedi" }));
    await screen.findByText("Komentar r4");
  });

  it("mengubah teks setelah memilih melepas pilihan dan kembali ke pencarian teks", async () => {
    const user = userEvent.setup();
    await renderView();
    await typeAndWaitForSuggestions(user, "kaos polos");
    await user.click(within(suggestionList()).getAllByRole("option")[0]);
    await waitFor(() => expect(reviewCalls().at(-1)!.productId).toBe("p-polos"));

    await user.type(input(), " p");
    expect(screen.queryByTestId("selected-product-note")).not.toBeInTheDocument();
    await waitFor(() => expect(reviewCalls().at(-1)).toMatchObject({ search: "Kaos Polos p" }));
    expect(reviewCalls().at(-1)!.productId).toBeUndefined();
    // Suggestion kembali aktif untuk teks baru.
    await screen.findByTestId("product-suggestion-list");
  });

  it("hasil kosong: pesan jelas, review lama tidak rusak", async () => {
    const user = userEvent.setup();
    await renderView();
    await user.type(input(), "zzzz");
    expect(await screen.findByText(/Tidak ada produk dengan nama tersebut/)).toBeInTheDocument();
    expect(screen.queryByTestId("product-suggestion-list")).not.toBeInTheDocument();
    await waitFor(() => expect(reviewCalls().at(-1)).toMatchObject({ search: "zzzz" }));
    expect(await screen.findByText("Tidak ada ulasan yang sesuai dengan pencarian.")).toBeInTheDocument();
  });

  it("error API produk: pesan error (bukan 'tidak ada produk'), pencarian teks review tetap berjalan", async () => {
    h.getProducts.mockReset().mockRejectedValue(new Error("boom"));
    const user = userEvent.setup();
    await renderView();
    await user.type(input(), "kaos");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Gagal memuat saran produk");
    expect(screen.queryByText(/Tidak ada produk dengan nama tersebut/)).not.toBeInTheDocument();
    await waitFor(() => expect(reviewCalls().at(-1)).toMatchObject({ search: "kaos" }));
    expect(await screen.findByText("Komentar r2")).toBeInTheDocument();
  });

  it("loading: respons produk usang tidak menimpa hasil terbaru", async () => {
    let resolveSlow!: (v: Awaited<ReturnType<typeof fakeProductApi>>) => void;
    h.getProducts.mockReset().mockImplementation((params: { search?: string }) =>
      params.search === "kaos"
        ? new Promise((res) => {
            resolveSlow = res;
          })
        : fakeProductApi(params)
    );
    const user = userEvent.setup();
    await renderView();
    await user.type(input(), "kaos");
    await waitFor(() => expect(productCalls()).toHaveLength(1)); // request "kaos" menggantung
    await user.type(input(), " kembar");
    await waitFor(() => expect(within(suggestionList()).getAllByRole("option")).toHaveLength(2));
    resolveSlow({ items: ALL_PRODUCTS.slice(0, 3), meta: { page: 1, pageSize: 30, total: 3 } }); // selesai terlambat
    await new Promise((r) => setTimeout(r, 50));
    expect(within(suggestionList()).getAllByRole("option")).toHaveLength(2);
  });

  it("suggestion mengikuti Filter Kategori yang aktif (dikirim ke Product API)", async () => {
    const user = userEvent.setup();
    await renderView();
    const select = document.querySelector("select") as HTMLSelectElement;
    await user.selectOptions(select, "k2");
    await user.type(input(), "kaos");
    await screen.findByTestId("product-suggestion-list");
    expect(productCalls().at(-1)).toMatchObject({ search: "kaos", categoryId: "k2" });
    expect(within(suggestionList()).getAllByRole("option")).toHaveLength(1);
    expect(within(suggestionList()).getByRole("option")).toHaveTextContent("Kaos Polos Oversize");
  });

  describe("menutup suggestion", () => {
    it("Escape menutup daftar tanpa mengubah teks", async () => {
      const user = userEvent.setup();
      await renderView();
      await typeAndWaitForSuggestions(user, "kaos");
      await user.keyboard("{Escape}");
      expect(screen.queryByTestId("product-suggestion-list")).not.toBeInTheDocument();
      expect(input()).toHaveValue("kaos");
    });

    it("klik di luar (pointerdown) menutup; fokus kembali ke input membukanya lagi", async () => {
      const user = userEvent.setup();
      await renderView();
      await typeAndWaitForSuggestions(user, "kaos");
      await user.click(screen.getByText("Semua"));
      expect(screen.queryByTestId("product-suggestion-list")).not.toBeInTheDocument();
      await user.click(input());
      expect(await screen.findByTestId("product-suggestion-list")).toBeInTheDocument();
    });

    it("Tab (fokus pindah ke luar) menutup daftar", async () => {
      const user = userEvent.setup();
      await renderView();
      await typeAndWaitForSuggestions(user, "kaos");
      await user.tab();
      expect(screen.queryByTestId("product-suggestion-list")).not.toBeInTheDocument();
    });

    it("Reset Filter mengosongkan teks, melepas produk terpilih, dan memuat semua review", async () => {
      const user = userEvent.setup();
      await renderView();
      await typeAndWaitForSuggestions(user, "kaos polos");
      await user.click(within(suggestionList()).getAllByRole("option")[0]);
      await waitFor(() => expect(screen.queryByText("Komentar r2")).not.toBeInTheDocument());

      await user.click(screen.getByRole("button", { name: /Reset Filter/ }));
      expect(input()).toHaveValue("");
      expect(screen.queryByTestId("selected-product-note")).not.toBeInTheDocument();
      expect(screen.queryByTestId("product-suggestion-list")).not.toBeInTheDocument();
      await screen.findByText("Komentar r2");
      expect(reviewCalls().at(-1)).toMatchObject({ productId: undefined, search: undefined });
    });

    it("mengosongkan teks menutup daftar dan tidak mengirim request produk", async () => {
      const user = userEvent.setup();
      await renderView();
      await typeAndWaitForSuggestions(user, "kaos");
      const before = productCalls().length;
      await user.clear(input());
      expect(screen.queryByTestId("product-suggestion-list")).not.toBeInTheDocument();
      await new Promise((r) => setTimeout(r, 450));
      expect(productCalls()).toHaveLength(before);
    });
  });

  describe("keyboard", () => {
    it("↓ ↓ Enter memilih item kedua; ↑ dari awal melompat ke item terakhir", async () => {
      const user = userEvent.setup();
      await renderView();
      await typeAndWaitForSuggestions(user, "kaos polos");

      await user.keyboard("{ArrowDown}{ArrowDown}");
      const options = within(suggestionList()).getAllByRole("option");
      expect(options[1]).toHaveAttribute("aria-selected", "true");
      expect(input()).toHaveAttribute("aria-activedescendant", options[1].id);

      await user.keyboard("{ArrowUp}{ArrowUp}");
      expect(within(suggestionList()).getAllByRole("option")[2]).toHaveAttribute("aria-selected", "true");

      await user.keyboard("{ArrowUp}{Enter}");
      expect(input()).toHaveValue("Kaos Polos Premium");
      await waitFor(() => expect(reviewCalls().at(-1)!.productId).toBe("p-premium"));
      expect(screen.queryByTestId("product-suggestion-list")).not.toBeInTheDocument();
    });
  });

  describe("desktop & mobile", () => {
    it("sentuhan (tap) pada suggestion memilih produk, sama seperti klik", async () => {
      const user = userEvent.setup();
      await renderView();
      await typeAndWaitForSuggestions(user, "kaos polos");
      const target = within(suggestionList()).getAllByRole("option")[1];
      await user.pointer([{ keys: "[TouchA]", target }]);
      expect(input()).toHaveValue("Kaos Polos Premium");
      await waitFor(() => expect(reviewCalls().at(-1)!.productId).toBe("p-premium"));
    });

    it("sentuhan di luar menutup daftar", async () => {
      const user = userEvent.setup();
      await renderView();
      await typeAndWaitForSuggestions(user, "kaos");
      fireEvent.pointerDown(document.body, { pointerType: "touch" });
      expect(screen.queryByTestId("product-suggestion-list")).not.toBeInTheDocument();
    });

    it("mouse down pada daftar tidak mencuri fokus dari input (aman di Safari/sentuh)", async () => {
      const user = userEvent.setup();
      await renderView();
      await typeAndWaitForSuggestions(user, "kaos");
      const notPrevented = fireEvent.mouseDown(within(suggestionList()).getAllByRole("option")[0]);
      expect(notPrevented).toBe(false); // preventDefault dipanggil
      expect(input()).toHaveFocus();
    });

    it("kelas responsif: lebar mengikuti input di mobile, lebih lebar di desktop; tinggi daftar dibatasi di keduanya", async () => {
      const user = userEvent.setup();
      await renderView();
      await typeAndWaitForSuggestions(user, "kaos");
      const panel = suggestionList().parentElement!;
      expect(panel.className).toMatch(/\bw-full\b/);
      expect(panel.className).toMatch(/max-w-\[calc\(100vw-3rem\)\]/);
      expect(panel.className).toMatch(/sm:w-\[26rem\]/);
      expect(suggestionList().className).toMatch(/max-h-60.*sm:max-h-72/);
    });
  });

  it("filter rating & kategori yang sudah ada tetap berjalan bersama produk terpilih (AND)", async () => {
    const user = userEvent.setup();
    await renderView();
    await typeAndWaitForSuggestions(user, "kaos polos");
    await user.click(within(suggestionList()).getAllByRole("option")[0]);
    await waitFor(() => expect(reviewCalls().at(-1)!.productId).toBe("p-polos"));

    await user.click(screen.getByRole("button", { name: /Bintang 3/ }));
    await waitFor(() => expect(reviewCalls().at(-1)).toMatchObject({ productId: "p-polos", rating: 3 }));
    expect(await screen.findByText("Tidak ada ulasan yang sesuai dengan pencarian.")).toBeInTheDocument();
  });
});
