import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Product, ProductImage } from "@/types/product";

const h = vi.hoisted(() => ({
  getById: vi.fn(),
  update: vi.fn(),
  uploadImage: vi.fn(),
  removeImage: vi.fn(),
  reorderGalleryImages: vi.fn(),
}));

vi.mock("@/services/productService", () => ({ productService: h }));
vi.mock("@/features/admin/components/VariantManager", () => ({ VariantManager: () => null }));
vi.mock("@/features/admin/components/ProductFeatureManager", () => ({ ProductFeatureManager: () => null }));
vi.mock("@/features/admin/components/GalleryPairingEditor", () => ({ GalleryPairingEditor: () => null }));

import { ProductForm } from "@/features/admin/components/ProductForm";
import { ProductPhotoManager } from "@/features/admin/components/ProductPhotoManager";
import { applyGalleryOrder, getSavedGallery, isGalleryOrderChanged, moveId } from "@/utils/galleryOrder";
import { useAdminCategoryStore } from "@/stores/adminCategoryStore";
import { useAdminProductStore } from "@/stores/adminProductStore";
import { useToastStore } from "@/stores/toastStore";

const PID = "11111111-1111-4111-8111-111111111111";
const CAT = "22222222-2222-4222-8222-222222222222";

function im(id: string, sortOrder: number, warna: string | null = null): ProductImage {
  return { id, imageUrl: `https://cdn/${id}.jpg`, sortOrder, warna };
}
const GALLERY = () => [im("A", 0), im("B", 1), im("C", 2), im("D", 3)];
const COLOR = () => im("COLOR-BLUE", 0, "65 BLUE");

/** "Server" palsu: menyimpan gambar & meniru perilaku endpoint (sort_order = posisi array untuk galeri). */
let server: ProductImage[];
let nextId: number;
const productFrom = (images: ProductImage[]) =>
  ({
    id: PID,
    slug: "kaos",
    namaProduk: "Kaos Polos",
    kategoriId: CAT,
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
    images: [...images].sort((a, b) => a.sortOrder - b.sortOrder || (a.warna ? 1 : 0) - (b.warna ? 1 : 0)),
    features: [],
    variants: [{ id: "v1", ukuran: "M", warna: "65 BLUE", sku: "K-M", stok: 5 }],
  }) as unknown as Product;
const serverProduct = () => productFrom(server);

function installServer() {
  h.getById.mockImplementation(async () => serverProduct());
  h.update.mockImplementation(async (_id: string, data: object) => ({ ...serverProduct(), ...data }));
  h.uploadImage.mockImplementation(async (_pid: string, _file: File, opts: { sortOrder?: number; warna?: string }) => {
    const created = im(`NEW-${++nextId}`, opts.sortOrder ?? 0, opts.warna ?? null);
    server = [...server, created];
    return created;
  });
  h.removeImage.mockImplementation(async (id: string) => {
    server = server.filter((x) => x.id !== id);
  });
  h.reorderGalleryImages.mockImplementation(async (_pid: string, ids: string[]) => {
    const gallery = server.filter((x) => !x.warna);
    if (ids.length !== gallery.length || new Set(ids).size !== ids.length || ids.some((i) => !gallery.some((g) => g.id === i))) {
      throw Object.assign(new Error("Galeri sudah berubah di server"), { response: { status: 409, data: { message: "Galeri sudah berubah di server" } } });
    }
    server = server.map((x) => (x.warna ? x : { ...x, sortOrder: ids.indexOf(x.id) }));
    return serverProduct().images;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  nextId = 0;
  server = [...GALLERY(), COLOR()];
  installServer();
  useToastStore.setState({ toasts: [] });
  useAdminCategoryStore.setState({ categories: [{ id: CAT, namaKategori: "Atasan" }] as never, fetchCategories: vi.fn() } as never);
  useAdminProductStore.setState({ products: [serverProduct()] });
});
afterEach(() => vi.restoreAllMocks());

const shownIds = () => Array.from(document.querySelectorAll("[data-gallery-item]")).map((el) => el.getAttribute("data-gallery-item"));
const moveRight = (pos: number) => screen.getByRole("button", { name: `Pindahkan foto posisi ${pos} ke posisi berikutnya` });
const moveLeft = (pos: number) => screen.getByRole("button", { name: `Pindahkan foto posisi ${pos} ke posisi sebelumnya` });
const handle = (pos: number, total = shownIds().length) =>
  screen.getByRole("button", { name: `Ubah urutan foto galeri posisi ${pos} dari ${total}` });
const toasts = () => useToastStore.getState().toasts.map((t) => t.message);

async function renderForm(initial: Product = serverProduct()) {
  const user = userEvent.setup();
  const onSuccess = vi.fn();
  render(<ProductForm initialData={initial} onSuccess={onSuccess} />);
  await waitFor(() => expect(h.getById).toHaveBeenCalled());
  await screen.findByText("Galeri Produk");
  return { user, onSuccess };
}

describe("utils/galleryOrder", () => {
  it("getSavedGallery: hanya foto tanpa warna, urut sortOrder", () => {
    expect(getSavedGallery([im("x", 2), im("c", 0, "RED"), im("y", 1)]).map((i) => i.id)).toEqual(["y", "x"]);
  });
  it("applyGalleryOrder: pakai order, abaikan id hilang/ganda, tambahkan foto baru di akhir", () => {
    const imgs = [im("a", 0), im("b", 1), im("c", 2), im("n", 3)];
    expect(applyGalleryOrder(imgs, ["c", "a", "c", "zzz", "b"]).map((i) => i.id)).toEqual(["c", "a", "b", "n"]);
    expect(applyGalleryOrder(imgs, null).map((i) => i.id)).toEqual(["a", "b", "c", "n"]);
    expect(applyGalleryOrder(imgs, ["c"]).map((i) => i.id)).toEqual(["c", "a", "b", "n"]);
  });
  it("isGalleryOrderChanged", () => {
    const imgs = [im("a", 0), im("b", 1)];
    expect(isGalleryOrderChanged(imgs, null)).toBe(false);
    expect(isGalleryOrderChanged(imgs, ["a", "b"])).toBe(false);
    expect(isGalleryOrderChanged(imgs, ["b", "a"])).toBe(true);
  });
  it("moveId: awal->akhir, akhir->awal, di luar rentang tidak mengubah, tidak memutasi input", () => {
    const ids = ["a", "b", "c", "d"];
    expect(moveId(ids, 0, 3)).toEqual(["b", "c", "d", "a"]);
    expect(moveId(ids, 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveId(ids, 1, 1)).toBe(ids);
    expect(moveId(ids, 0, 9)).toBe(ids);
    expect(ids).toEqual(["a", "b", "c", "d"]);
  });
});

describe("ProductPhotoManager — tombol urutan & tampilan", () => {
  it("menampilkan urutan tersimpan, TANPA badge/kontrol Cover di galeri, foto warna tidak ikut galeri", () => {
    render(<ProductPhotoManager productId={PID} variants={serverProduct().variants} initialImages={serverProduct().images} />);
    expect(shownIds()).toEqual(["A", "B", "C", "D"]);
    expect(screen.queryByText("Cover")).not.toBeInTheDocument();
    expect(within(document.querySelector('[data-gallery-item="A"]') as HTMLElement).queryByText(/cover/i)).toBeNull();
    expect(document.querySelector('[data-gallery-item="COLOR-BLUE"]')).toBeNull();
  });

  it("tombol geser mengubah urutan visual langsung (tanpa request) dan batas awal/akhir dikunci", async () => {
    const user = userEvent.setup();
    render(<ProductPhotoManager productId={PID} variants={serverProduct().variants} initialImages={serverProduct().images} />);
    expect(moveLeft(1)).toBeDisabled();
    expect(moveRight(4)).toBeDisabled();
    await user.click(moveRight(1));
    expect(shownIds()).toEqual(["B", "A", "C", "D"]);
    await user.click(moveRight(2)); // A -> posisi 3
    expect(shownIds()).toEqual(["B", "C", "A", "D"]);
    expect(h.reorderGalleryImages).not.toHaveBeenCalled();
    expect(h.uploadImage).not.toHaveBeenCalled();
    expect(screen.getByTestId("gallery-order-pending")).toHaveTextContent("belum disimpan");
  });

  it("memindah kembali ke urutan semula menghilangkan status 'belum disimpan'", async () => {
    const user = userEvent.setup();
    render(<ProductPhotoManager productId={PID} variants={[]} initialImages={serverProduct().images} />);
    await user.click(moveRight(1));
    expect(screen.getByTestId("gallery-order-pending")).toBeInTheDocument();
    await user.click(moveLeft(2));
    expect(shownIds()).toEqual(["A", "B", "C", "D"]);
    expect(screen.queryByTestId("gallery-order-pending")).not.toBeInTheDocument();
  });

  it("'Batalkan perubahan urutan' mengembalikan urutan tersimpan", async () => {
    const user = userEvent.setup();
    render(<ProductPhotoManager productId={PID} variants={[]} initialImages={serverProduct().images} />);
    await user.click(moveRight(1));
    await user.click(moveRight(2));
    await user.click(screen.getByRole("button", { name: /Batalkan perubahan urutan/ }));
    expect(shownIds()).toEqual(["A", "B", "C", "D"]);
  });

  it("satu foto saja: tidak ada petunjuk urutan, tombol geser nonaktif", () => {
    render(<ProductPhotoManager productId={PID} variants={[]} initialImages={[im("A", 0)]} />);
    expect(moveLeft(1)).toBeDisabled();
    expect(moveRight(1)).toBeDisabled();
    expect(screen.queryByText(/Seret ikon pegangan/)).not.toBeInTheDocument();
  });

  it("reorderDisabled mengunci handle dan tombol", () => {
    render(<ProductPhotoManager productId={PID} variants={[]} initialImages={serverProduct().images} reorderDisabled />);
    expect(moveRight(1)).toBeDisabled();
    expect(handle(1)).toBeDisabled();
  });
});

describe("ProductPhotoManager — drag & drop (dnd-kit sungguhan, keyboard sensor)", () => {
  // jsdom tidak punya layout: beri tiap kartu galeri kotak 100x100 berurutan sesuai posisi DOM.
  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const item = this.closest?.("[data-gallery-item]");
      if (item && item === this) {
        const idx = shownIds().indexOf(item.getAttribute("data-gallery-item"));
        return { x: idx * 100, y: 0, left: idx * 100, top: 0, right: idx * 100 + 100, bottom: 100, width: 100, height: 100, toJSON() {} } as DOMRect;
      }
      return { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() {} } as DOMRect;
    });
  });

  it("keyboard: angkat (Spasi) -> panah kanan -> jatuhkan (Spasi) memindahkan foto satu posisi", async () => {
    const user = userEvent.setup();
    render(<ProductPhotoManager productId={PID} variants={[]} initialImages={serverProduct().images} />);
    act(() => handle(1).focus());
    await user.keyboard(" ");
    await user.keyboard("{ArrowRight}");
    await user.keyboard(" ");
    await waitFor(() => expect(shownIds()).toEqual(["B", "A", "C", "D"]));
  });

  it("keyboard: Escape membatalkan, urutan tidak berubah", async () => {
    const user = userEvent.setup();
    render(<ProductPhotoManager productId={PID} variants={[]} initialImages={serverProduct().images} />);
    act(() => handle(1).focus());
    await user.keyboard(" ");
    await user.keyboard("{ArrowRight}");
    await user.keyboard("{Escape}");
    expect(shownIds()).toEqual(["A", "B", "C", "D"]);
    expect(screen.queryByTestId("gallery-order-pending")).not.toBeInTheDocument();
  });
});

describe("ProductForm — simpan urutan galeri", () => {
  it("ubah urutan -> belum ada request; Simpan Perubahan memanggil reorder SEKALI dengan urutan baru", async () => {
    const { user, onSuccess } = await renderForm();
    await user.click(moveRight(1)); // B A C D
    await user.click(moveRight(3)); // B A D C
    expect(shownIds()).toEqual(["B", "A", "D", "C"]);
    expect(h.reorderGalleryImages).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());

    expect(h.update).toHaveBeenCalledTimes(1);
    expect(h.reorderGalleryImages).toHaveBeenCalledTimes(1);
    expect(h.reorderGalleryImages).toHaveBeenCalledWith(PID, ["B", "A", "D", "C"]);
    // payload produk tidak memuat images; tidak ada upload/hapus ulang
    expect(h.update.mock.calls[0][1]).not.toHaveProperty("images");
    expect(h.uploadImage).not.toHaveBeenCalled();
    expect(h.removeImage).not.toHaveBeenCalled();
    // foto warna tidak ikut dikirim
    expect(h.reorderGalleryImages.mock.calls[0][1]).not.toContain("COLOR-BLUE");
    expect(server.find((x) => x.id === "COLOR-BLUE")!.sortOrder).toBe(0);
  });

  it("membuka kembali produk: urutan tersimpan tampil benar (foto pertama galeri BUKAN cover)", async () => {
    const first = await renderForm();
    await first.user.click(moveLeft(4)); // A B D C
    await first.user.click(moveLeft(3)); // A D B C
    await first.user.click(moveLeft(2)); // D A B C
    await first.user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(first.onSuccess).toHaveBeenCalled());
    document.body.innerHTML = "";

    // "buka kembali": data produk dari server (seperti dari daftar/getById)
    const reopened = serverProduct();
    expect(getSavedGallery(reopened.images).map((i) => i.id)).toEqual(["D", "A", "B", "C"]);
    render(<ProductForm initialData={reopened} onSuccess={vi.fn()} />);
    await screen.findByText("Galeri Produk");
    await waitFor(() => expect(shownIds()).toEqual(["D", "A", "B", "C"]));
    expect(within(document.querySelector('[data-gallery-item="D"]') as HTMLElement).queryByText(/cover/i)).toBeNull();
  });

  it("awal -> akhir lalu akhir -> awal", async () => {
    const { user, onSuccess } = await renderForm();
    for (const pos of [1, 2, 3]) await user.click(moveRight(pos)); // A ke akhir
    expect(shownIds()).toEqual(["B", "C", "D", "A"]);
    for (const pos of [4, 3, 2]) await user.click(moveLeft(pos)); // A kembali ke awal
    expect(shownIds()).toEqual(["A", "B", "C", "D"]);
    // lalu D ke awal
    for (const pos of [4, 3, 2]) await user.click(moveLeft(pos));
    expect(shownIds()).toEqual(["D", "A", "B", "C"]);
    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(h.reorderGalleryImages).toHaveBeenCalledWith(PID, ["D", "A", "B", "C"]);
  });

  it("urutan dikembalikan persis seperti semula -> tidak ada request reorder", async () => {
    const { user, onSuccess } = await renderForm();
    await user.click(moveRight(1));
    await user.click(moveLeft(2));
    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(h.reorderGalleryImages).not.toHaveBeenCalled();
  });

  it("tanpa perubahan urutan -> Simpan tidak memanggil reorder", async () => {
    const { user, onSuccess } = await renderForm();
    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(h.reorderGalleryImages).not.toHaveBeenCalled();
  });

  it("tambah foto lalu ubah urutan: foto baru di akhir (sortOrder max+1), bisa dipindah ke awal, tersimpan lengkap", async () => {
    const { user, onSuccess } = await renderForm();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(["x"], "baru.jpg", { type: "image/jpeg" }));
    await waitFor(() => expect(shownIds()).toEqual(["A", "B", "C", "D", "NEW-1"]));
    expect(h.uploadImage).toHaveBeenCalledTimes(1);
    expect(h.uploadImage.mock.calls[0][2]).toMatchObject({ sortOrder: 4 });

    for (const pos of [5, 4, 3, 2]) await user.click(moveLeft(pos)); // NEW-1 ke awal
    expect(shownIds()).toEqual(["NEW-1", "A", "B", "C", "D"]);
    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());

    expect(h.uploadImage).toHaveBeenCalledTimes(1); // reorder tidak mengunggah ulang
    expect(h.reorderGalleryImages).toHaveBeenCalledWith(PID, ["NEW-1", "A", "B", "C", "D"]);
  });

  it("upload saat ada urutan yang belum disimpan: foto baru ditaruh di akhir dan urutan lama tetap", async () => {
    const { user, onSuccess } = await renderForm();
    await user.click(moveRight(1)); // B A C D
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(["x"], "baru.jpg", { type: "image/jpeg" }));
    await waitFor(() => expect(shownIds()).toEqual(["B", "A", "C", "D", "NEW-1"]));
    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(h.reorderGalleryImages).toHaveBeenCalledWith(PID, ["B", "A", "C", "D", "NEW-1"]);
  });

  it("hapus foto setelah ubah urutan: foto hilang sekali, tidak duplikat, urutan sisa terjaga dan tersimpan", async () => {
    const { user, onSuccess } = await renderForm();
    await user.click(moveRight(1)); // B A C D
    await user.click(moveRight(3)); // B A D C
    const card = document.querySelector('[data-gallery-item="A"]') as HTMLElement;
    await user.click(within(card).getByRole("button", { name: "Hapus foto" }));
    await user.click(await screen.findByRole("button", { name: "Ya, Hapus" }));
    await waitFor(() => expect(h.removeImage).toHaveBeenCalledWith("A"));
    await waitFor(() => expect(shownIds()).toEqual(["B", "D", "C"]));
    expect(new Set(shownIds()).size).toBe(3);

    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(h.removeImage).toHaveBeenCalledTimes(1);
    expect(h.reorderGalleryImages).toHaveBeenCalledWith(PID, ["B", "D", "C"]);
    expect(getSavedGallery(server).map((i) => i.id)).toEqual(["B", "D", "C"]);
  });

  it("hapus foto di tengah lalu unggah lagi: sortOrder baru tidak bentrok dengan yang ada", async () => {
    const { user } = await renderForm();
    const card = document.querySelector('[data-gallery-item="A"]') as HTMLElement;
    await user.click(within(card).getByRole("button", { name: "Hapus foto" }));
    await user.click(await screen.findByRole("button", { name: "Ya, Hapus" }));
    await waitFor(() => expect(shownIds()).toEqual(["B", "C", "D"]));
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(["x"], "baru.jpg", { type: "image/jpeg" }));
    await waitFor(() => expect(h.uploadImage).toHaveBeenCalled());
    // gallery sisa punya sortOrder 1,2,3 -> yang baru harus 4 (bukan 3 = jumlah foto)
    expect(h.uploadImage.mock.calls[0][2]).toMatchObject({ sortOrder: 4 });
  });

  it("tombol Selesai juga menyimpan urutan yang tertunda sebelum menutup", async () => {
    const { user, onSuccess } = await renderForm();
    await user.click(moveRight(1));
    await user.click(screen.getByRole("button", { name: "Selesai" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(h.reorderGalleryImages).toHaveBeenCalledWith(PID, ["B", "A", "C", "D"]);
  });

  it("Selesai tanpa perubahan urutan tidak memanggil reorder", async () => {
    const { user, onSuccess } = await renderForm();
    await user.click(screen.getByRole("button", { name: "Selesai" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(h.reorderGalleryImages).not.toHaveBeenCalled();
  });

  it("reorder gagal: modal tidak ditutup, urutan tetap di form, error tampil; coba lagi berhasil", async () => {
    h.reorderGalleryImages.mockRejectedValueOnce(Object.assign(new Error("x"), { response: { status: 409, data: { message: "Galeri sudah berubah di server" } } }));
    const { user, onSuccess } = await renderForm();
    await user.click(moveRight(1));
    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(toasts().some((m) => m.startsWith("Urutan galeri belum tersimpan"))).toBe(true));
    expect(onSuccess).not.toHaveBeenCalled();
    expect(shownIds()).toEqual(["B", "A", "C", "D"]);
    expect(screen.getByTestId("gallery-order-pending")).toHaveTextContent("belum disimpan");

    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(h.reorderGalleryImages).toHaveBeenCalledTimes(2);
    expect(h.reorderGalleryImages).toHaveBeenLastCalledWith(PID, ["B", "A", "C", "D"]);
  });

  it("produk gagal disimpan -> urutan TIDAK dikirim dan tetap tertunda", async () => {
    h.update.mockRejectedValueOnce(new Error("gagal"));
    const { user, onSuccess } = await renderForm();
    await user.click(moveRight(1));
    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(h.update).toHaveBeenCalled());
    expect(h.reorderGalleryImages).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(shownIds()).toEqual(["B", "A", "C", "D"]);
  });

  it("validasi form gagal -> tidak ada request apa pun", async () => {
    const { user } = await renderForm();
    await user.click(moveRight(1));
    const nama = screen.getByPlaceholderText("Nama produk");
    await user.clear(nama);
    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(screen.getByText("Nama produk minimal 3 karakter")).toBeInTheDocument());
    expect(h.update).not.toHaveBeenCalled();
    expect(h.reorderGalleryImages).not.toHaveBeenCalled();
  });

  it("store daftar produk ikut menerima urutan baru", async () => {
    const { user, onSuccess } = await renderForm();
    await user.click(moveLeft(4));
    await user.click(moveLeft(3));
    await user.click(moveLeft(2));
    await user.click(screen.getByRole("button", { name: "Simpan Perubahan" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    await waitFor(() => {
      const p = useAdminProductStore.getState().products.find((x) => x.id === PID)!;
      expect(p.images.filter((i) => !i.warna).map((i) => i.id)).toEqual(["D", "A", "B", "C"]);
    });
  });
});
