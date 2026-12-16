/**
 * Phase 2 — Cover Produk dipisah dari Galeri.
 * A) aturan murni (utils/productCover), B) admin ProductPhotoManager, C) Detail Produk pelanggan.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError } from "axios";
import type { Product, ProductImage } from "@/types/product";

const h = vi.hoisted(() => ({
  uploadImage: vi.fn(),
  removeImage: vi.fn(),
  setCoverImage: vi.fn(),
  reorderGalleryImages: vi.fn(),
}));
vi.mock("@/services/productService", () => ({ productService: h }));
vi.mock("@/features/admin/components/GalleryPairingEditor", () => ({ GalleryPairingEditor: () => null }));
// Panel pembelian asli membutuhkan store keranjang/auth; yang diuji di sini hanya perilaku pemilih warna.
vi.mock("@/features/product/components/ProductPurchasePanel", () => ({
  ProductPurchasePanel: ({ product, selectedColor, onSelectColor }: { product: Product; selectedColor: string; onSelectColor: (c: string) => void }) => (
    <div data-testid="panel" data-selected={selectedColor}>
      {(product.colors ?? []).map((c) => (
        <button key={c.code} onClick={() => onSelectColor(c.code)}>{`warna-${c.code}`}</button>
      ))}
    </div>
  ),
}));

import {
  getCoverImage,
  getDefaultColor,
  getDisplayGalleryImages,
  getMainPhoto,
  normalizeImageUrl,
} from "@/utils/productCover";
import { ProductPhotoManager } from "@/features/admin/components/ProductPhotoManager";
import { ProductDetailInteractive } from "@/features/product/components/ProductDetailInteractive";
import { useToastStore } from "@/stores/toastStore";

const im = (id: string, sortOrder: number, warna: string | null = null, isCover = false, url?: string): ProductImage => ({
  id,
  imageUrl: url ?? `https://cdn.test/${id}.jpg`,
  sortOrder,
  warna,
  isCover,
});
const ids = (list: ProductImage[]) => list.map((i) => i.id);

describe("A) aturan cover (utils/productCover)", () => {
  it("cover eksplisit menang atas galeri dan foto warna lain", () => {
    expect(getCoverImage([im("g", 0), im("r", 0, "RED"), im("b", 9, "BLUE", true)])?.id).toBe("b");
  });

  it("produk lama tanpa cover: foto warna dahulu (deterministik), lalu galeri pertama sebagai fallback tampilan", () => {
    const imgs = [im("g", 0), im("b", 2, "BLUE"), im("a", 2, "RED"), im("z", 1, "GREEN")];
    expect(getCoverImage(imgs)?.id).toBe("z");
    expect(getCoverImage([...imgs].reverse())?.id).toBe("z");
    expect(getCoverImage([im("g2", 3), im("g1", 1)])?.id).toBe("g1");
    expect(getCoverImage([])).toBeNull();
    expect(getCoverImage(undefined)).toBeNull();
  });

  it("isCover pada foto galeri (data tidak valid) tidak pernah dianggap cover eksplisit", () => {
    expect(getCoverImage([im("g", 0, null, true), im("c", 5, "RED")])?.id).toBe("c");
  });

  it("foto utama: warna terpilih punya foto -> foto warna; tidak punya -> cover (bukan galeri)", () => {
    const imgs = [im("g", 0), im("r", 1, "RED"), im("b", 2, "BLUE", true)];
    expect(getMainPhoto(imgs, "RED")?.id).toBe("r");
    expect(getMainPhoto(imgs, "GREEN")?.id).toBe("b");
    expect(getMainPhoto(imgs, "")?.id).toBe("b");
    expect(getMainPhoto([im("g", 0)], "GREEN")?.id).toBe("g"); // hanya galeri: fallback tampilan
  });

  it("warna awal = warna cover bila ada di daftar warna; selain itu warna pertama", () => {
    const imgs = [im("r", 1, "RED"), im("b", 2, "BLUE", true)];
    expect(getDefaultColor(imgs, ["RED", "BLUE"])).toBe("BLUE");
    expect(getDefaultColor(imgs, ["RED", "GREEN"])).toBe("RED");
    expect(getDefaultColor([im("r", 1, "RED")], ["RED", "BLUE"])).toBe("RED");
    expect(getDefaultColor([], [])).toBe("");
  });

  it("normalizeImageUrl: skema/host/slash/hash disamakan, query dipertahankan", () => {
    expect(normalizeImageUrl("HTTPS://CDN.Test/a/b.jpg/#x")).toBe(normalizeImageUrl("https://cdn.test/a/b.jpg"));
    expect(normalizeImageUrl("https://cdn.test/a.jpg?v=1")).not.toBe(normalizeImageUrl("https://cdn.test/a.jpg?v=2"));
    expect(normalizeImageUrl(null)).toBe("");
  });

  it("galeri tampilan: tanpa foto warna, tanpa foto utama, tanpa duplikat id/URL, terurut", () => {
    const main = im("r", 0, "RED", true, "https://cdn.test/shared.jpg");
    const imgs = [
      main,
      im("g3", 3),
      im("g1", 1),
      im("dupId", 2),
      { ...im("dupId", 2) },
      im("sameAsMain", 4, null, false, "HTTPS://cdn.test/shared.jpg/"),
      im("sameAsG1", 5, null, false, "https://cdn.test/g1.jpg"),
      im("blue", 0, "BLUE"),
    ];
    expect(ids(getDisplayGalleryImages(imgs, main))).toEqual(["g1", "dupId", "g3"]);
    expect(imgs).toHaveLength(8); // input tidak dimutasi (tidak ada yang "dihapus")
  });
});

// ---------------------------------------------------------------------------
// B) Admin
// ---------------------------------------------------------------------------
const PID = "11111111-1111-4111-8111-111111111111";
const VARIANTS = [
  { id: "v1", ukuran: "M", warna: "RED", sku: "K-R", stok: 5 },
  { id: "v2", ukuran: "M", warna: "BLUE", sku: "K-B", stok: 5 },
];
const adminImages = () => [im("g1", 0), im("g2", 1), im("RED-IMG", 0, "RED"), im("BLUE-IMG", 0, "BLUE")];
const badges = () => document.querySelectorAll("[data-testid^=\"cover-badge-\"]");
const toasts = () => useToastStore.getState().toasts.map((t) => t.message);
const withCover = (list: ProductImage[], coverId: string) => list.map((i) => ({ ...i, isCover: i.id === coverId }));

function renderManager(images = adminImages(), onImagesChange = vi.fn()) {
  const utils = render(<ProductPhotoManager productId={PID} variants={VARIANTS} initialImages={images} onImagesChange={onImagesChange} />);
  return { ...utils, onImagesChange, user: userEvent.setup() };
}
const colorSection = (warna: string) => screen.getByRole("heading", { name: "Foto per Warna" }).parentElement!.querySelector(`img[alt="${warna}"]`)!.closest("div.space-y-2") as HTMLElement;

describe("B) ProductPhotoManager — cover", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useToastStore.setState({ toasts: [] });
  });

  it("galeri tidak punya badge/kontrol cover; kontrol 'Jadikan Cover' hanya ada pada Foto per Warna", () => {
    renderManager();
    for (const g of ["g1", "g2"]) {
      const item = document.querySelector(`[data-gallery-item="${g}"]`) as HTMLElement;
      expect(within(item).queryByText(/cover/i)).toBeNull();
      expect(within(item).queryByRole("button", { name: /cover/i })).toBeNull();
    }
    expect(screen.getAllByRole("button", { name: /Jadikan foto warna .* sebagai cover produk/ })).toHaveLength(2);
    expect(badges()).toHaveLength(0);
  });

  it("produk lama (tanpa cover): tidak ada label cover di mana pun, fallback tidak ditulis ke server", () => {
    renderManager();
    expect(badges()).toHaveLength(0);
    expect(h.setCoverImage).not.toHaveBeenCalled();
  });

  it("mengunggah foto galeri tidak mengubah cover & tidak memanggil API cover", async () => {
    const start = withCover(adminImages(), "RED-IMG");
    h.uploadImage.mockResolvedValue(im("g3", 2));
    const { user, onImagesChange } = renderManager(start);
    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, new File(["x"], "a.png", { type: "image/png" }));
    await waitFor(() => expect(onImagesChange).toHaveBeenCalled());
    const next = onImagesChange.mock.calls[0][0] as ProductImage[];
    expect(next.filter((i) => i.isCover).map((i) => i.id)).toEqual(["RED-IMG"]);
    expect(h.setCoverImage).not.toHaveBeenCalled();
    expect(screen.getByTestId("cover-badge-RED-IMG")).toBeInTheDocument();
  });

  it("Jadikan Cover: memanggil API, menampilkan 'Cover Produk' dan memperbarui state induk dari respons server", async () => {
    h.setCoverImage.mockImplementation(async () => withCover(adminImages(), "BLUE-IMG"));
    const { user, onImagesChange } = renderManager();
    await user.click(screen.getByRole("button", { name: "Jadikan foto warna BLUE sebagai cover produk" }));
    await waitFor(() => expect(screen.getByTestId("cover-badge-BLUE-IMG")).toHaveTextContent("Cover Produk"));
    expect(h.setCoverImage).toHaveBeenCalledWith(PID, "BLUE-IMG");
    const next = onImagesChange.mock.calls.at(-1)![0] as ProductImage[];
    expect(next.filter((i) => i.isCover).map((i) => i.id)).toEqual(["BLUE-IMG"]);
    expect(next).toHaveLength(4);
    expect(toasts().some((m) => /dijadikan cover/.test(m))).toBe(true);
    // tombol pada foto yang sudah cover hilang; foto lain tetap punya tombol
    expect(screen.queryByRole("button", { name: "Jadikan foto warna BLUE sebagai cover produk" })).toBeNull();
    expect(screen.getByRole("button", { name: "Jadikan foto warna RED sebagai cover produk" })).toBeInTheDocument();
  });

  it("memilih cover lain menggantikan yang lama (single-select)", async () => {
    h.setCoverImage.mockImplementation(async (_p: string, imageId: string) => withCover(adminImages(), imageId));
    const { user } = renderManager(withCover(adminImages(), "RED-IMG"));
    expect(screen.getByTestId("cover-badge-RED-IMG")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Jadikan foto warna BLUE sebagai cover produk" }));
    await waitFor(() => expect(screen.getByTestId("cover-badge-BLUE-IMG")).toBeInTheDocument());
    expect(screen.queryByTestId("cover-badge-RED-IMG")).toBeNull();
    expect(badges()).toHaveLength(1);
  });

  it("request gagal: UI tidak berubah (cover lama tetap), muncul pesan error dan tombol aktif kembali", async () => {
    h.setCoverImage.mockRejectedValue(
      new AxiosError("x", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 400,
        data: { message: "Hanya foto per warna yang dapat dijadikan cover." },
      } as never)
    );
    const { user, onImagesChange } = renderManager(withCover(adminImages(), "RED-IMG"));
    await user.click(screen.getByRole("button", { name: "Jadikan foto warna BLUE sebagai cover produk" }));
    await waitFor(() => expect(toasts().some((m) => /Hanya foto per warna/.test(m))).toBe(true));
    expect(screen.getByTestId("cover-badge-RED-IMG")).toBeInTheDocument();
    expect(screen.queryByTestId("cover-badge-BLUE-IMG")).toBeNull();
    expect(onImagesChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Jadikan foto warna BLUE sebagai cover produk" })).toBeEnabled();
  });

  it("selama request berjalan tombol cover terkunci (tidak ada request ganda)", async () => {
    let resolve!: (v: ProductImage[]) => void;
    h.setCoverImage.mockReturnValue(new Promise<ProductImage[]>((r) => (resolve = r)));
    const { user } = renderManager();
    await user.click(screen.getByRole("button", { name: "Jadikan foto warna BLUE sebagai cover produk" }));
    expect(screen.getByRole("button", { name: "Jadikan foto warna RED sebagai cover produk" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Jadikan foto warna BLUE sebagai cover produk" })).toHaveTextContent("Menyimpan...");
    resolve(withCover(adminImages(), "BLUE-IMG"));
    await waitFor(() => expect(screen.getByTestId("cover-badge-BLUE-IMG")).toBeInTheDocument());
    expect(h.setCoverImage).toHaveBeenCalledTimes(1);
  });

  it("menghapus foto cover: tidak ada metadata cover tersisa & cover baru bisa dipilih", async () => {
    h.removeImage.mockResolvedValue(undefined);
    const { user, onImagesChange } = renderManager(withCover(adminImages(), "RED-IMG"));
    await user.click(screen.getByRole("button", { name: "Hapus foto warna RED" }));
    await user.click(await screen.findByRole("button", { name: "Ya, Hapus" }));
    await waitFor(() => expect(h.removeImage).toHaveBeenCalledWith("RED-IMG"));
    await waitFor(() => expect(screen.queryByTestId("cover-badge-RED-IMG")).toBeNull());
    const next = onImagesChange.mock.calls.at(-1)![0] as ProductImage[];
    expect(next.some((i) => i.isCover)).toBe(false);
    expect(next.map((i) => i.id)).not.toContain("RED-IMG");
    expect(badges()).toHaveLength(0);
    expect(toasts().some((m) => /Foto cover dihapus/.test(m))).toBe(true);
  });

  it("mengganti foto warna yang sedang jadi cover: status cover & pasangan terbawa", async () => {
    h.uploadImage.mockResolvedValue({ id: "RED-IMG", imageUrl: "https://cdn.test/new-red.jpg", sortOrder: 0, warna: "RED", isCover: false, hasPairs: false });
    const start = withCover(adminImages(), "RED-IMG").map((i) => (i.id === "RED-IMG" ? { ...i, hasPairs: true } : i));
    const { user, onImagesChange } = renderManager(start);
    const input = colorSection("RED").querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(["x"], "a.png", { type: "image/png" }));
    await waitFor(() => expect(onImagesChange).toHaveBeenCalled());
    const next = onImagesChange.mock.calls[0][0] as ProductImage[];
    const red = next.find((i) => i.warna === "RED")!;
    expect(red).toMatchObject({ id: "RED-IMG", imageUrl: "https://cdn.test/new-red.jpg", isCover: true, hasPairs: true });
    expect(next.filter((i) => i.warna === "RED")).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// C) Detail Produk pelanggan
// ---------------------------------------------------------------------------
function product(images: ProductImage[], colors = ["RED", "BLUE", "GREEN"]): Product {
  return {
    id: "p1",
    slug: "kaos",
    namaProduk: "Kaos",
    images,
    variants: [],
    colors: colors.map((code) => ({ code, hex: "#000" })),
  } as unknown as Product;
}
const srcs = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("img")).map((el) => decodeURIComponent(el.getAttribute("src") ?? ""));
const hasUrl = (list: string[], id: string) => list.filter((s) => s.includes(`/${id}.jpg`)).length;

describe("C) Detail Produk — foto utama, warna, tanpa duplikat", () => {
  const imgs = () => [im("g1", 0), im("g2", 1), im("RED-IMG", 0, "RED"), im("BLUE-IMG", 0, "BLUE", true)];

  it("foto utama awal = cover pilihan admin (bukan warna pertama / galeri pertama)", () => {
    const { container } = render(<ProductDetailInteractive product={product(imgs())} />);
    const list = srcs(container);
    expect(list[0]).toContain("/BLUE-IMG.jpg");
    expect(screen.getByTestId("panel")).toHaveAttribute("data-selected", "BLUE");
  });

  it("ganti warna: foto utama mengikuti foto warna; warna tanpa foto kembali ke cover", async () => {
    const user = userEvent.setup();
    const { container } = render(<ProductDetailInteractive product={product(imgs())} />);
    await user.click(screen.getByRole("button", { name: "warna-RED" }));
    expect(srcs(container)[0]).toContain("/RED-IMG.jpg");
    await user.click(screen.getByRole("button", { name: "warna-GREEN" })); // GREEN tidak punya foto
    expect(srcs(container)[0]).toContain("/BLUE-IMG.jpg");
    await user.click(screen.getByRole("button", { name: "warna-BLUE" }));
    expect(srcs(container)[0]).toContain("/BLUE-IMG.jpg");
  });

  it("foto galeri tidak pernah jadi foto utama saat ada foto warna/cover; galeri tampil sekali, terurut", () => {
    const { container } = render(<ProductDetailInteractive product={product(imgs())} />);
    const list = srcs(container);
    expect(list).toHaveLength(3); // utama + 2 galeri
    expect(list.slice(1).map((s) => /g(\d)\.jpg/.exec(s)![1])).toEqual(["1", "2"]);
  });

  it("tidak ada gambar yang sama dirender dua kali (id ganda, URL sama, URL sama dengan foto utama)", async () => {
    const dup = [
      ...imgs(),
      im("g2", 1), // id ganda
      im("g1-copy", 2, null, false, "https://cdn.test/g1.jpg"), // URL sama dengan galeri lain
      im("main-copy", 3, null, false, "https://cdn.test/BLUE-IMG.jpg"), // galeri = foto utama
    ];
    const user = userEvent.setup();
    const { container } = render(<ProductDetailInteractive product={product(dup)} />);
    let list = srcs(container);
    expect(new Set(list).size).toBe(list.length);
    expect(hasUrl(list, "BLUE-IMG")).toBe(1);
    await user.click(screen.getByRole("button", { name: "warna-RED" }));
    list = srcs(container);
    expect(new Set(list).size).toBe(list.length);
    expect(hasUrl(list, "RED-IMG")).toBe(1);
    // foto BLUE yang tadinya utama tidak muncul di galeri (hanya foto warna), duplikatnya di galeri tetap tampil sekali
    expect(hasUrl(list, "BLUE-IMG")).toBe(1);
  });

  it("produk lama tanpa cover: tetap tampil (fallback foto warna pertama terurut), tanpa label cover", () => {
    const legacy = [im("g1", 0), im("RED-IMG", 0, "RED"), im("BLUE-IMG", 0, "BLUE")];
    const { container } = render(<ProductDetailInteractive product={product(legacy)} />);
    expect(srcs(container)[0]).toContain("/RED-IMG.jpg");
    expect(screen.queryByText(/cover/i)).not.toBeInTheDocument();
  });

  it("produk hanya punya galeri: foto galeri pertama dipakai sebagai tampilan sementara, tidak dirender dua kali", () => {
    const { container } = render(<ProductDetailInteractive product={product([im("g1", 0), im("g2", 1)], [])} />);
    const list = srcs(container);
    expect(list).toHaveLength(2);
    expect(list[0]).toContain("/g1.jpg");
    expect(new Set(list).size).toBe(2);
  });

  it("produk tanpa foto sama sekali tidak error", () => {
    const { container } = render(<ProductDetailInteractive product={product([], [])} />);
    expect(container.querySelectorAll("img")).toHaveLength(0);
  });
});
