import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Banner } from "@/services/bannerService";

const h = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }));
vi.mock("@/services/bannerService", () => ({ bannerService: h }));
vi.mock("@/lib/revalidateHomepage", () => ({ revalidateHomepage: vi.fn() }));

import { BannerForm } from "@/features/admin/components/BannerForm";
import { PromoBanner } from "@/features/home/components/PromoBanner";
import { useAdminProductStore } from "@/stores/adminProductStore";

const banner: Banner = {
  id: "b1",
  isActive: true,
  sortOrder: 0,
  backgroundImageUrl: "/bg.jpg",
  brand: { name: "NutWear", logoUrl: null, logoSize: "medium" },
  title: { text: "Judul Promo", color: "#ffffff", heading: "h2", weight: "bold" },
  subtitle: { text: "Sub judul", color: "#ffffff", heading: "h5", weight: "normal" },
  priceNormal: { value: 1000, color: "#ffffff", heading: "h4" },
  priceBeforeDiscount: null,
  pricePromo: { value: 1000, color: "#ffffff", heading: "h3" },
  limitedOffer: { startDate: "2026-12-01", endDate: "2026-12-31", color: "#dc2626", heading: "h6" },
  cta: { text: "Beli Dong", link: "/promo", bgColor: "#111111", textColor: "#ffffff", radius: 8, size: "medium" },
  targetProduct: { id: "p1", namaProduk: "Kaos", slug: "kaos", sku: null },
};

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  useAdminProductStore.setState({ products: [], fetchProducts: vi.fn() } as never);
});

const toggle = () => screen.getByRole("switch", { name: "Tombol CTA" });
const save = () => screen.getByRole("button", { name: "Simpan Perubahan" });

describe("form admin", () => {
  it("banner lama default ON; Background Banner berada paling atas", () => {
    const { container } = render(<BannerForm initialData={banner} onSuccess={vi.fn()} />);
    expect(toggle()).toBeChecked();
    const titles = [...container.querySelectorAll("form h4")].map((el) => el.textContent);
    expect(titles.filter((t) => t !== "Preview Beranda").slice(0, 3)).toEqual([
      "Background Banner",
      "Pengaturan Tampilan Gambar",
      "Brand",
    ]);
  });

  it("ON mewajibkan teks & link, bersamaan dengan error field lain", async () => {
    const user = userEvent.setup();
    render(<BannerForm initialData={banner} onSuccess={vi.fn()} />);
    for (const label of ["Judul banner", "Belanja Sekarang", "/produk"]) await user.clear(screen.getByPlaceholderText(label));
    await user.click(save());
    expect(await screen.findByText("Teks tombol wajib diisi")).toBeInTheDocument();
    expect(screen.getByText("Link tombol wajib diisi")).toBeInTheDocument();
    expect(screen.getByText("Judul wajib diisi")).toBeInTheDocument();
    expect(h.update).not.toHaveBeenCalled();
  });

  it("OFF: preview tanpa tombol, field terkunci, tetap bisa disimpan dengan field kosong", async () => {
    const user = userEvent.setup();
    h.update.mockResolvedValue({ ...banner, ctaEnabled: false });
    const onSuccess = vi.fn();
    render(<BannerForm initialData={banner} onSuccess={onSuccess} />);
    expect(screen.getByText("Beli Dong")).toBeInTheDocument();
    await user.clear(screen.getByPlaceholderText("Belanja Sekarang"));
    await user.clear(screen.getByPlaceholderText("/produk"));
    await user.click(toggle());
    expect(screen.queryByText("Beli Dong")).toBeNull();
    expect(screen.queryByText("Belanja Sekarang")).toBeNull();
    expect(screen.getByPlaceholderText("/produk")).toBeDisabled();
    await user.click(save());
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(h.update.mock.calls[0][1]).toMatchObject({ ctaEnabled: false, ctaText: "", ctaLink: "", ctaRadius: 8 });
  });

  it("edit banner OFF memuat status OFF dan bisa dinyalakan lagi dengan nilai tersimpan", async () => {
    const user = userEvent.setup();
    h.update.mockResolvedValue(banner);
    render(<BannerForm initialData={{ ...banner, ctaEnabled: false }} onSuccess={vi.fn()} />);
    expect(toggle()).not.toBeChecked();
    await user.click(toggle());
    await user.click(save());
    await waitFor(() => expect(h.update).toHaveBeenCalled());
    expect(h.update.mock.calls[0][1]).toMatchObject({ ctaEnabled: true, ctaText: "Beli Dong", ctaLink: "/promo" });
  });
});

describe("banner pelanggan", () => {
  it("ON: tombol tampil, banner menuju link CTA", () => {
    render(<PromoBanner banner={banner} />);
    expect(screen.getByText("Beli Dong")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/promo");
  });

  it("OFF: tombol & link CTA hilang, konten tetap, menuju produk tujuan", () => {
    render(<PromoBanner banner={{ ...banner, ctaEnabled: false }} />);
    expect(screen.queryByText("Beli Dong")).toBeNull();
    for (const text of ["Judul Promo", "Sub judul", "NutWear", /Berlaku/]) expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/produk/kaos");
  });

  it("OFF tanpa produk tujuan: tidak ada link", () => {
    render(<PromoBanner banner={{ ...banner, ctaEnabled: false, targetProduct: null }} />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
