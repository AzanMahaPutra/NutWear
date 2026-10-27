import { create } from "zustand";
import { heroBannerService, HeroBanner, HeroBannerFormPayload } from "@/services/heroBannerService";
import { revalidateHomepage } from "@/lib/revalidateHomepage";

interface AdminHeroBannerState {
  heroBanners: HeroBanner[];
  isLoading: boolean;
  fetchHeroBanners: () => Promise<void>;
  addHeroBanner: (payload: HeroBannerFormPayload) => Promise<void>;
  updateHeroBanner: (id: string, payload: Partial<HeroBannerFormPayload>) => Promise<void>;
  deleteHeroBanner: (id: string) => Promise<void>;
  toggleActive: (id: string, current: boolean) => Promise<void>;
  isReordering: boolean;
  /** Simpan urutan baru (id hero banner sudah dalam urutan hasil drag & drop) dalam satu request. */
  reorderHeroBanners: (orderedIds: string[]) => Promise<void>;
}

export const useAdminHeroBannerStore = create<AdminHeroBannerState>((set, get) => ({
  heroBanners: [],
  isLoading: false,
  isReordering: false,

  fetchHeroBanners: async () => {
    set({ isLoading: true });
    try {
      const heroBanners = await heroBannerService.getAll();
      set({ heroBanners });
    } finally {
      set({ isLoading: false });
    }
  },

  addHeroBanner: async (payload) => {
    const created = await heroBannerService.create(payload);
    set({ heroBanners: [created, ...get().heroBanners] });
    revalidateHomepage();
  },

  updateHeroBanner: async (id, payload) => {
    const updated = await heroBannerService.update(id, payload);
    set({ heroBanners: get().heroBanners.map((b) => (b.id === id ? updated : b)) });
    revalidateHomepage();
  },

  deleteHeroBanner: async (id) => {
    await heroBannerService.remove(id);
    set({ heroBanners: get().heroBanners.filter((b) => b.id !== id) });
    revalidateHomepage();
  },

  toggleActive: async (id, current) => {
    const updated = await heroBannerService.update(id, { isActive: !current });
    set({ heroBanners: get().heroBanners.map((b) => (b.id === id ? updated : b)) });
    revalidateHomepage();
  },

  reorderHeroBanners: async (orderedIds) => {
    // Guard: selagi satu penyimpanan urutan berjalan, request lain diabaikan
    // (UI juga mengunci drag lewat isReordering) supaya tidak ada request bentrok.
    if (get().isReordering) return;

    const current = [...get().heroBanners].sort((a, b) => a.sortOrder - b.sortOrder).map((x) => x.id);
    if (current.length === orderedIds.length && current.every((id, i) => id === orderedIds[i])) return;

    const previousOrder = new Map(get().heroBanners.map((x) => [x.id, x.sortOrder]));
    const newOrder = new Map(orderedIds.map((id, index) => [id, index]));

    // Tampilan langsung berubah (optimistic); server dihubungi SEKALI dengan urutan akhir.
    set({
      isReordering: true,
      heroBanners: get().heroBanners.map((x) => ({ ...x, sortOrder: newOrder.get(x.id) ?? x.sortOrder })),
    });

    try {
      const saved = await heroBannerService.reorder(orderedIds);
      // Hanya salin sortOrder dari server (bukan seluruh daftar) agar perubahan lain
      // yang selesai bersamaan (mis. toggle status) tidak tertimpa data lama.
      const savedOrder = new Map(saved.map((x) => [x.id, x.sortOrder]));
      set({ heroBanners: get().heroBanners.map((x) => ({ ...x, sortOrder: savedOrder.get(x.id) ?? x.sortOrder })) });
      revalidateHomepage();
    } catch (err) {
      // Gagal -> kembalikan urutan lama. 409 = data server sudah berubah, muat ulang.
      set({ heroBanners: get().heroBanners.map((x) => ({ ...x, sortOrder: previousOrder.get(x.id) ?? x.sortOrder })) });
      if ((err as { response?: { status?: number } })?.response?.status === 409) await get().fetchHeroBanners().catch(() => null);
      throw err;
    } finally {
      set({ isReordering: false });
    }
  },
}));
