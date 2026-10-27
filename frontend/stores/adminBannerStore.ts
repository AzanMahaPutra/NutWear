import { create } from "zustand";
import { bannerService, Banner, BannerFormPayload } from "@/services/bannerService";
import { revalidateHomepage } from "@/lib/revalidateHomepage";

interface AdminBannerState {
  banners: Banner[];
  isLoading: boolean;
  fetchBanners: () => Promise<void>;
  addBanner: (payload: BannerFormPayload) => Promise<void>;
  updateBanner: (id: string, payload: Partial<BannerFormPayload>) => Promise<void>;
  deleteBanner: (id: string) => Promise<void>;
  toggleActive: (id: string, current: boolean) => Promise<void>;
  isReordering: boolean;
  /** Simpan urutan baru (id banner sudah dalam urutan hasil drag & drop) dalam satu request. */
  reorderBanners: (orderedIds: string[]) => Promise<void>;
}

export const useAdminBannerStore = create<AdminBannerState>((set, get) => ({
  banners: [],
  isLoading: false,
  isReordering: false,

  fetchBanners: async () => {
    set({ isLoading: true });
    try {
      const banners = await bannerService.getAll();
      set({ banners });
    } finally {
      set({ isLoading: false });
    }
  },

  addBanner: async (payload) => {
    const created = await bannerService.create(payload);
    set({ banners: [created, ...get().banners] });
    revalidateHomepage();
  },

  updateBanner: async (id, payload) => {
    const updated = await bannerService.update(id, payload);
    set({ banners: get().banners.map((b) => (b.id === id ? updated : b)) });
    revalidateHomepage();
  },

  deleteBanner: async (id) => {
    await bannerService.remove(id);
    set({ banners: get().banners.filter((b) => b.id !== id) });
    revalidateHomepage();
  },

  toggleActive: async (id, current) => {
    const updated = await bannerService.update(id, { isActive: !current });
    set({ banners: get().banners.map((b) => (b.id === id ? updated : b)) });
    revalidateHomepage();
  },

  reorderBanners: async (orderedIds) => {
    // Guard: selagi satu penyimpanan urutan berjalan, request lain diabaikan
    // (UI juga mengunci drag lewat isReordering) supaya tidak ada request bentrok.
    if (get().isReordering) return;

    const current = [...get().banners].sort((a, b) => a.sortOrder - b.sortOrder).map((x) => x.id);
    if (current.length === orderedIds.length && current.every((id, i) => id === orderedIds[i])) return;

    const previousOrder = new Map(get().banners.map((x) => [x.id, x.sortOrder]));
    const newOrder = new Map(orderedIds.map((id, index) => [id, index]));

    // Tampilan langsung berubah (optimistic); server dihubungi SEKALI dengan urutan akhir.
    set({
      isReordering: true,
      banners: get().banners.map((x) => ({ ...x, sortOrder: newOrder.get(x.id) ?? x.sortOrder })),
    });

    try {
      const saved = await bannerService.reorder(orderedIds);
      // Hanya salin sortOrder dari server (bukan seluruh daftar) agar perubahan lain
      // yang selesai bersamaan (mis. toggle status) tidak tertimpa data lama.
      const savedOrder = new Map(saved.map((x) => [x.id, x.sortOrder]));
      set({ banners: get().banners.map((x) => ({ ...x, sortOrder: savedOrder.get(x.id) ?? x.sortOrder })) });
      revalidateHomepage();
    } catch (err) {
      // Gagal -> kembalikan urutan lama. 409 = data server sudah berubah, muat ulang.
      set({ banners: get().banners.map((x) => ({ ...x, sortOrder: previousOrder.get(x.id) ?? x.sortOrder })) });
      if ((err as { response?: { status?: number } })?.response?.status === 409) await get().fetchBanners().catch(() => null);
      throw err;
    } finally {
      set({ isReordering: false });
    }
  },
}));
