import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Category, Product } from "@/types/product";

const h = vi.hoisted(() => ({
  push: vi.fn(),
  pathname: { value: "/" },
  getProducts: vi.fn(),
  getCategories: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => h.pathname.value,
}));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (p: { alt: string; src: string }) => <img alt={p.alt} src={p.src} />,
}));
vi.mock("@/components/layout/NavbarCategoryMenu", () => ({ NavbarCategoryMenu: () => null }));
vi.mock("@/components/layout/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/services/productService", () => ({ productService: { getAll: h.getProducts } }));
vi.mock("@/services/categoryService", () => ({ categoryService: { getAll: h.getCategories } }));

import { Navbar } from "@/components/layout/Navbar";

function v(ukuran: string, warna: string) {
  return { id: `${ukuran}-${warna}`, ukuran, warna, sku: `${ukuran}${warna}`, stok: 5 };
}
function p(id: string, nama: string, kategoriId: string, variants: ReturnType<typeof v>[], isNewArrival = false) {
  return {
    id,
    slug: nama.toLowerCase().replace(/\s+/g, "-"),
    namaProduk: nama,
    kategoriId,
    harga: 100000,
    isNewArrival,
    createdAt: "2026-01-01T00:00:00.000Z",
    images: [],
    variants,
  } as unknown as Product;
}

const CATEGORIES = [
  { id: "k1", namaKategori: "Kategori Atasan" },
  { id: "k2", namaKategori: "Kategori Bawahan" },
] as unknown as Category[];

const ALL = [
  p("1", "Kaos A", "k1", [v("M", "65 BLUE"), v("L", "65 BLUE")]),
  p("2", "Kaos B", "k1", [v("S", "00 WHITE")], true),
  p("3", "Kaos Celana C", "k2", [v("M", "65 BLUE")]),
  p("4", "Celana D", "k2", [v("XL", "12 BLACK")]),
];

/** Meniru backend: ilike nama_produk + pageSize. */
function fakeApi({ search, pageSize }: { search?: string; pageSize?: number }) {
  const q = (search ?? "").toLowerCase();
  const items = ALL.filter((x) => x.namaProduk.toLowerCase().includes(q)).slice(0, pageSize ?? 12);
  return Promise.resolve({ items, meta: { page: 1, pageSize: pageSize ?? 12, total: items.length } });
}

beforeEach(() => {
  h.push.mockReset();
  h.pathname.value = "/";
  h.getProducts.mockReset().mockImplementation(fakeApi);
  h.getCategories.mockReset().mockResolvedValue(CATEGORIES);
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  window.history.replaceState(null, "", "/");
});

const desktopInput = () => screen.getByPlaceholderText("Search...");
const panel = () => within(screen.getByTestId("search-filter-panel"));

async function openDesktopPanel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByTestId("search-filter-button-desktop"));
  await screen.findByText(/produk ditemukan|tidak ada produk yang cocok/i);
}

describe("Tombol filter di search bar", () => {
  it("pencarian tanpa filter: Enter menuju /produk?search= tanpa parameter filter", async () => {
    const user = userEvent.setup();
    render(<Navbar />);
    await user.type(desktopInput(), "kaos{Enter}");
    expect(h.push).toHaveBeenCalledWith("/produk?search=kaos");
  });

  it("tombol filter adalah <button type=button> (tidak men-submit pencarian) dan membuka panel", async () => {
    const user = userEvent.setup();
    render(<Navbar />);
    const btn = screen.getByTestId("search-filter-button-desktop");
    expect(btn.tagName).toBe("BUTTON");
    expect(btn).toHaveAttribute("type", "button");
    await user.type(desktopInput(), "kaos");
    await user.click(btn);
    expect(h.push).not.toHaveBeenCalled();
    expect(await screen.findByTestId("search-filter-panel")).toBeInTheDocument();
    expect(btn).toHaveAttribute("aria-expanded", "true");
  });

  it("menampilkan hanya filter yang ada di halaman Produk, memakai data API yang sama, dan mempertahankan keyword", async () => {
    const user = userEvent.setup();
    render(<Navbar />);
    await user.type(desktopInput(), "kaos");
    await openDesktopPanel(user);

    // data dari API yang sama dengan halaman Produk: pageSize 100 + search keyword
    expect(h.getProducts).toHaveBeenCalledWith({ pageSize: 100, search: "kaos" });
    expect(h.getCategories).toHaveBeenCalled();

    for (const title of ["Status", "Kategori", "Ukuran", "Warna"]) {
      expect(panel().getByText(title, { selector: "h4" })).toBeInTheDocument();
    }
    expect(panel().getByRole("checkbox", { name: "New Arrival" })).toBeInTheDocument();
    expect(panel().getByRole("checkbox", { name: "Kategori Atasan" })).toBeInTheDocument();
    expect(panel().getByText("3 produk ditemukan")).toBeInTheDocument();

    // tutup lalu buka lagi: keyword tetap
    await user.click(screen.getByTestId("search-filter-button-desktop"));
    expect(screen.queryByTestId("search-filter-panel")).toBeNull();
    expect(desktopInput()).toHaveValue("kaos");
    await openDesktopPanel(user);
    expect(desktopInput()).toHaveValue("kaos");
  });

  it("satu filter: jumlah hasil berubah langsung dan Terapkan menuju URL dengan keyword + filter", async () => {
    const user = userEvent.setup();
    render(<Navbar />);
    await user.type(desktopInput(), "kaos");
    await openDesktopPanel(user);

    await user.click(panel().getByRole("checkbox", { name: "Kategori Atasan" }));
    expect(panel().getByText("2 produk ditemukan")).toBeInTheDocument();

    await user.click(panel().getByRole("button", { name: "Terapkan" }));
    expect(h.push).toHaveBeenLastCalledWith("/produk?search=kaos&kategori=k1");
    expect(screen.queryByTestId("search-filter-panel")).toBeNull();
    expect(screen.getByTestId("search-filter-button-desktop")).toHaveTextContent("1");
    expect(desktopInput()).toHaveValue("kaos");
  });

  it("kombinasi kategori + ukuran + warna + new arrival menyempit bertahap, dan URL memuat semuanya", async () => {
    const user = userEvent.setup();
    render(<Navbar />);
    await user.type(desktopInput(), "kaos");
    await openDesktopPanel(user);

    await user.click(panel().getByRole("checkbox", { name: "Kategori Atasan" }));
    expect(panel().getByText("2 produk ditemukan")).toBeInTheDocument();

    await user.click(panel().getByRole("checkbox", { name: "M" }));
    expect(panel().getByText("1 produk ditemukan")).toBeInTheDocument();

    await user.click(panel().getByRole("button", { name: /pilih warna/i }));
    await user.type(panel().getByPlaceholderText("Cari nama atau ID warna"), "65");
    await user.click(panel().getByRole("checkbox", { name: /65 BLUE/ }));
    expect(panel().getByText("1 produk ditemukan")).toBeInTheDocument();

    await user.click(panel().getByRole("button", { name: "Terapkan" }));
    expect(h.push).toHaveBeenLastCalledWith(
      "/produk?search=kaos&kategori=k1&ukuran=M&warna=65+BLUE"
    );
    expect(screen.getByTestId("search-filter-button-desktop")).toHaveTextContent("3");
  });

  it("hasil kosong: pesan di panel; Terapkan tetap menuju halaman Produk (yang menampilkan empty state)", async () => {
    const user = userEvent.setup();
    render(<Navbar />);
    await user.type(desktopInput(), "kaos");
    await openDesktopPanel(user);
    await user.click(panel().getByRole("checkbox", { name: "Kategori Atasan" }));
    await user.click(panel().getByRole("checkbox", { name: "XL" })); // tidak ada Kaos Atasan ukuran XL
    expect(panel().getByText("Tidak ada produk yang cocok dengan filter ini.")).toBeInTheDocument();
    await user.click(panel().getByRole("button", { name: "Terapkan" }));
    expect(h.push).toHaveBeenLastCalledWith("/produk?search=kaos&kategori=k1&ukuran=XL");
  });

  it("menghapus filter (uncheck) dan Reset memperbarui hasil dan URL", async () => {
    const user = userEvent.setup();
    render(<Navbar />);
    await user.type(desktopInput(), "kaos");
    await openDesktopPanel(user);
    await user.click(panel().getByRole("checkbox", { name: "Kategori Atasan" }));
    await user.click(panel().getByRole("checkbox", { name: "M" }));
    await user.click(panel().getByRole("button", { name: "Terapkan" }));
    expect(screen.getByTestId("search-filter-button-desktop")).toHaveTextContent("2");

    // buka lagi: pilihan sebelumnya terisi; hapus satu filter
    await openDesktopPanel(user);
    expect(panel().getByRole("checkbox", { name: "Kategori Atasan" })).toBeChecked();
    expect(panel().getByRole("checkbox", { name: "M" })).toBeChecked();
    await user.click(panel().getByRole("checkbox", { name: "M" }));
    expect(panel().getByText("2 produk ditemukan")).toBeInTheDocument();
    await user.click(panel().getByRole("button", { name: "Terapkan" }));
    expect(h.push).toHaveBeenLastCalledWith("/produk?search=kaos&kategori=k1");

    // Reset menghapus semua filter
    await openDesktopPanel(user);
    await user.click(panel().getByRole("button", { name: "Reset" }));
    expect(panel().getByText("3 produk ditemukan")).toBeInTheDocument();
    await user.click(panel().getByRole("button", { name: "Terapkan" }));
    expect(h.push).toHaveBeenLastCalledWith("/produk?search=kaos");
    expect(screen.getByTestId("search-filter-button-desktop")).not.toHaveTextContent(/\d/);
  });

  it("mengubah keyword setelah filter aktif: filter dipertahankan, keyword baru dipakai", async () => {
    const user = userEvent.setup();
    render(<Navbar />);
    await user.type(desktopInput(), "kaos");
    await openDesktopPanel(user);
    await user.click(panel().getByRole("checkbox", { name: "Kategori Bawahan" }));
    await user.click(panel().getByRole("button", { name: "Terapkan" }));

    await user.clear(desktopInput());
    await user.type(desktopInput(), "celana{Enter}");
    expect(h.push).toHaveBeenLastCalledWith("/produk?search=celana&kategori=k2");

    // panel yang dibuka sesudahnya memakai keyword baru
    await user.click(screen.getByTestId("search-filter-button-desktop"));
    await waitFor(() => expect(h.getProducts).toHaveBeenCalledWith({ pageSize: 100, search: "celana" }));
  });

  it("keyword kosong + filter: tetap bisa diterapkan (tanpa parameter search)", async () => {
    const user = userEvent.setup();
    render(<Navbar />);
    await openDesktopPanel(user);
    expect(h.getProducts).toHaveBeenCalledWith({ pageSize: 100, search: undefined });
    await user.click(panel().getByRole("checkbox", { name: "New Arrival" }));
    await user.click(panel().getByRole("button", { name: "Terapkan" }));
    expect(h.push).toHaveBeenLastCalledWith("/produk?newArrival=1");
  });

  it("loading: tombol Terapkan nonaktif dan ada indikator memuat", async () => {
    let resolve!: (v: Awaited<ReturnType<typeof fakeApi>>) => void;
    h.getProducts.mockImplementation(() => new Promise((r) => (resolve = r)));
    const user = userEvent.setup();
    render(<Navbar />);
    await user.click(screen.getByTestId("search-filter-button-desktop"));
    expect(await screen.findByText("Memuat filter...")).toBeInTheDocument();
    expect(panel().getByRole("button", { name: "Terapkan" })).toBeDisabled();
    await act(async () => resolve(await fakeApi({ pageSize: 100 })));
    expect(await screen.findByText(/4 produk ditemukan/)).toBeInTheDocument();
    expect(panel().getByRole("button", { name: "Terapkan" })).toBeEnabled();
  });

  it("error API: pesan error + Coba lagi memuat ulang dengan keyword yang sama", async () => {
    h.getProducts.mockRejectedValueOnce(new Error("boom"));
    const user = userEvent.setup();
    render(<Navbar />);
    await user.type(desktopInput(), "kaos");
    await user.click(screen.getByTestId("search-filter-button-desktop"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Gagal memuat data filter");
    expect(panel().getByRole("button", { name: "Terapkan" })).toBeDisabled();

    await user.click(panel().getByRole("button", { name: "Coba lagi" }));
    expect(await screen.findByText("3 produk ditemukan")).toBeInTheDocument();
    expect(h.getProducts).toHaveBeenLastCalledWith({ pageSize: 100, search: "kaos" });
  });

  it("suggestion ikut menghormati filter aktif (mengambil 100 lalu menyaring)", async () => {
    const user = userEvent.setup();
    render(<Navbar />);
    await user.type(desktopInput(), "kaos");
    await openDesktopPanel(user);
    await user.click(panel().getByRole("checkbox", { name: "Kategori Atasan" }));
    await user.click(panel().getByRole("button", { name: "Terapkan" }));

    await user.click(desktopInput());
    expect(await screen.findByText("Kaos A")).toBeInTheDocument();
    expect(screen.getByText("Kaos B")).toBeInTheDocument();
    expect(screen.queryByText("Kaos Celana C")).toBeNull();
    expect(h.getProducts).toHaveBeenCalledWith({ search: "kaos", pageSize: 100 });
  });

  it("suggestion tanpa filter tetap memakai pageSize 5 seperti sebelumnya", async () => {
    const user = userEvent.setup();
    render(<Navbar />);
    await user.type(desktopInput(), "kaos");
    expect(await screen.findByText("Kaos Celana C")).toBeInTheDocument();
    expect(h.getProducts).toHaveBeenCalledWith({ search: "kaos", pageSize: 5 });
  });

  it("error API pada suggestion menampilkan pesan error, bukan 'tidak ada produk'", async () => {
    h.getProducts.mockRejectedValue(new Error("down"));
    const user = userEvent.setup();
    render(<Navbar />);
    await user.type(desktopInput(), "kaos");
    expect(await screen.findByText(/Gagal memuat hasil pencarian/)).toBeInTheDocument();
    expect(screen.queryByText("Tidak ada produk ditemukan")).toBeNull();
  });

  it("di halaman Produk: keyword & filter dibaca dari URL dan ikut saat Enter", async () => {
    h.pathname.value = "/produk";
    window.history.replaceState(null, "", "/produk?search=kaos&kategori=k1&ukuran=M");
    const user = userEvent.setup();
    render(<Navbar />);
    await waitFor(() => expect(desktopInput()).toHaveValue("kaos"));
    expect(screen.getByTestId("search-filter-button-desktop")).toHaveTextContent("2");

    await user.type(desktopInput(), "{Enter}");
    expect(h.push).toHaveBeenLastCalledWith("/produk?search=kaos&kategori=k1&ukuran=M");

    // filter diubah dari sidebar halaman Produk (URL berubah + event) -> Navbar ikut mutakhir
    act(() => {
      window.history.replaceState(null, "", "/produk?search=kaos");
      window.dispatchEvent(new Event("nutwear:product-filter-url-change"));
    });
    await waitFor(() => expect(screen.getByTestId("search-filter-button-desktop")).not.toHaveTextContent(/\d/));
  });

  it("mobile: tombol filter membuka modal berisi filter yang sama dan Terapkan bekerja", async () => {
    const user = userEvent.setup();
    render(<Navbar />);
    await user.type(screen.getByPlaceholderText("Cari produk..."), "kaos");
    await user.click(screen.getByTestId("search-filter-button-mobile"));

    expect(await screen.findByText("Filter Pencarian", { selector: "h3" })).toBeInTheDocument();
    await screen.findByText("3 produk ditemukan");
    await user.click(panel().getByRole("checkbox", { name: "Kategori Bawahan" }));
    expect(panel().getByText("1 produk ditemukan")).toBeInTheDocument();
    await user.click(panel().getByRole("button", { name: "Terapkan" }));

    expect(h.push).toHaveBeenLastCalledWith("/produk?search=kaos&kategori=k2");
    expect(screen.queryByTestId("search-filter-panel")).toBeNull();
    expect(screen.getByPlaceholderText("Cari produk...")).toHaveValue("kaos");
    expect(screen.getByTestId("search-filter-button-mobile")).toHaveTextContent("1");
  });
});
