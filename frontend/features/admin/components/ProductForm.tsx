"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FormInput } from "@/components/ui/FormInput";
import { useAdminCategoryStore } from "@/stores/adminCategoryStore";
import { Product, ProductImage, ProductVariant, ProductFeature } from "@/types/product";
import { productService } from "@/services/productService";
import { useAdminProductStore } from "@/stores/adminProductStore";
import { useToastStore } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { VariantManager } from "@/features/admin/components/VariantManager";
import { ProductPhotoManager } from "@/features/admin/components/ProductPhotoManager";
import { ProductFeatureManager } from "@/features/admin/components/ProductFeatureManager";
import { Section, ColorField } from "@/features/admin/components/BannerForm";
import { GENDER_OPTIONS } from "@/features/product/types/filter";
import { useFormDraft, DraftAlertBanner, DraftSaveIndicator } from "@/hooks/useFormDraft";
import { applyGalleryOrder, isGalleryOrderChanged } from "@/utils/galleryOrder";

const productSchema = z.object({
  namaProduk: z.string().min(3, "Nama produk minimal 3 karakter"),
  categoryId: z.string().uuid("Pilih kategori"),
  harga: z.coerce.number().min(1000, "Harga minimal Rp1.000"),
  // UPDATE — Bugfix Harga Promo: urutan union harus literal("") lebih dulu.
  // z.coerce.number() men-coerce string kosong ("") menjadi 0 (Number("") === 0), jadi kalau
  // z.coerce.number() dicoba lebih dulu, field yang sengaja dikosongkan Admin akan lolos validasi
  // sebagai 0 (bukan tetap "") — akibatnya di bawah dianggap Admin benar-benar mengisi promo 0.
  hargaPromo: z.union([z.literal(""), z.coerce.number().min(0, "Harga promo tidak valid")]).optional(),
  hargaPromoColor: z.string().optional(),
  promoMulai: z.string().optional(),
  promoSelesai: z.string().optional(),
  berat: z.coerce.number().min(1, "Berat wajib diisi"),
  deskripsi: z.string().min(10, "Deskripsi minimal 10 karakter"),
  isNewArrival: z.boolean().optional(),
  // BUG FIX — Produk Rekomendasi: flag terpisah dari New Arrival, dipakai section
  // "Produk Rekomendasi" di Beranda (hanya menampilkan produk dengan nilai true).
  isRecommended: z.boolean().optional(),
  // UPDATE — Gender Produk jadi Multi Select. Admin bisa memilih lebih dari satu
  // kategori sekaligus lewat Checkbox; minimal satu wajib dipilih.
  genders: z.array(z.enum(["pria", "wanita", "uniseks"])).min(1, "Minimal satu gender wajib dipilih"),
  // UPDATE 5 — Detail Produk dapat Dikelola per Produk. Semua opsional (boleh kosong,
  // Detail Produk menampilkan "Informasi belum tersedia." kalau kosong).
  detailInfo: z.string().optional(),
  materialCareInfo: z.string().optional(),
  shippingReturnInfo: z.string().optional(),
  productionInfo: z.string().optional(),
});
type ProductFormValues = z.infer<typeof productSchema>;

interface ProductFormProps {
  initialData?: Product;
  onSuccess: () => void;
}

/**
 * Form tambah/edit produk untuk Admin — terhubung penuh ke Product API:
 * create/update data inti produk, lalu foto (galeri umum + foto utama per warna),
 * varian (ukuran/warna/SKU/stok — bisa diedit/dihapus langsung), dan pasangan
 * produk (via SKU) ditampilkan setelah produk tersimpan (semuanya butuh productId).
 */
function getInitialValues(initialData?: Product): Partial<ProductFormValues> {
  if (!initialData) {
    return {
      namaProduk: "",
      categoryId: "",
      harga: undefined,
      hargaPromo: "",
      hargaPromoColor: "#dc2626",
      promoMulai: "",
      promoSelesai: "",
      berat: undefined,
      deskripsi: "",
      isNewArrival: false,
      isRecommended: false,
      genders: ["uniseks"],
      detailInfo: "",
      materialCareInfo: "",
      shippingReturnInfo: "",
      productionInfo: "",
    };
  }
  return {
    namaProduk: initialData.namaProduk,
    categoryId: initialData.kategoriId,
    harga: initialData.harga,
    hargaPromo: initialData.hargaPromo ?? "",
    hargaPromoColor: initialData.hargaPromoColor ?? "#dc2626",
    promoMulai: initialData.promoMulai ?? "",
    promoSelesai: initialData.promoSelesai ?? "",
    berat: initialData.berat,
    deskripsi: initialData.deskripsi,
    isNewArrival: initialData.isNewArrival ?? false,
    isRecommended: initialData.isRecommended ?? false,
    genders: initialData.genders && initialData.genders.length > 0 ? initialData.genders : ["uniseks"],
    detailInfo: initialData.detailInfo ?? "",
    materialCareInfo: initialData.materialCareInfo ?? "",
    shippingReturnInfo: initialData.shippingReturnInfo ?? "",
    productionInfo: initialData.productionInfo ?? "",
  };
}

export function ProductForm({ initialData, onSuccess }: ProductFormProps) {
  const categories = useAdminCategoryStore((s) => s.categories);
  const fetchCategories = useAdminCategoryStore((s) => s.fetchCategories);
  const addProduct = useAdminProductStore((s) => s.addProduct);
  const updateProduct = useAdminProductStore((s) => s.updateProduct);
  const showToast = useToastStore((s) => s.showToast);

  const [savedProduct, setSavedProduct] = useState<Product | undefined>(initialData);

  // Urutan galeri yang sedang diubah admin (daftar id; null = tidak ada perubahan). Tinggal di state
  // form sehingga ikut tersimpan ke backend saat produk disimpan ("Simpan Perubahan" / "Selesai").
  const [galleryOrder, setGalleryOrder] = useState<string[] | null>(null);
  const [isSavingOrder, setIsSavingOrder] = useState(false);

  // Ambil data produk terbaru dari server saat modal dibuka agar sub-komponen (foto, varian, fitur) selalu up-to-date
  useEffect(() => {
    if (!initialData?.id) return;
    let cancelled = false;
    productService
      .getById(initialData.id)
      .then((fresh) => {
        if (!cancelled && fresh) {
          setSavedProduct(fresh);
          queueMicrotask(() => {
            useAdminProductStore.setState((state) => ({
              products: state.products.map((p) => (p.id === fresh.id ? fresh : p)),
            }));
          });
        }
      })
      .catch(() => {
        // Abaikan error fetch background, fallback initialData sudah aktif
      });
    return () => {
      cancelled = true;
    };
  }, [initialData?.id]);

  const handleImagesChange = (images: ProductImage[]) => {
    setSavedProduct((prev) => (prev ? { ...prev, images } : prev));
    const pid = initialData?.id || savedProduct?.id;
    if (pid) {
      queueMicrotask(() => {
        useAdminProductStore.setState((state) => ({
          products: state.products.map((p) => (p.id === pid ? { ...p, images } : p)),
        }));
      });
    }
  };

  const handleVariantsChange = (variants: ProductVariant[]) => {
    setSavedProduct((prev) => (prev ? { ...prev, variants } : prev));
    const pid = initialData?.id || savedProduct?.id;
    if (pid) {
      queueMicrotask(() => {
        useAdminProductStore.setState((state) => ({
          products: state.products.map((p) => (p.id === pid ? { ...p, variants } : p)),
        }));
      });
    }
  };

  const handleFeaturesChange = (features: ProductFeature[]) => {
    setSavedProduct((prev) => (prev ? { ...prev, features } : prev));
    const pid = initialData?.id || savedProduct?.id;
    if (pid) {
      queueMicrotask(() => {
        useAdminProductStore.setState((state) => ({
          products: state.products.map((p) => (p.id === pid ? { ...p, features } : p)),
        }));
      });
    }
  };

  /**
   * Kirim urutan galeri ke backend (PATCH .../images/reorder, hanya sort_order — tidak ada upload ulang).
   * Tidak ada request bila urutan sama dengan yang tersimpan. Mengembalikan false (dan menampilkan
   * toast) bila gagal; urutan tetap tersimpan di state sehingga admin bisa mencoba lagi.
   */
  async function saveGalleryOrder(): Promise<boolean> {
    if (!savedProduct || !galleryOrder) return true;
    if (!isGalleryOrderChanged(savedProduct.images, galleryOrder)) {
      setGalleryOrder(null);
      return true;
    }
    const orderedIds = applyGalleryOrder(savedProduct.images, galleryOrder).map((img) => img.id);
    setIsSavingOrder(true);
    try {
      const images = await productService.reorderGalleryImages(savedProduct.id, orderedIds);
      handleImagesChange(images);
      setGalleryOrder(null);
      showToast("Urutan galeri berhasil disimpan");
      return true;
    } catch (err) {
      showToast(`Urutan galeri belum tersimpan: ${getApiErrorMessage(err)}`, "error");
      return false;
    } finally {
      setIsSavingOrder(false);
    }
  }

  useEffect(() => {
    if (categories.length === 0) fetchCategories();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: getInitialValues(initialData),
  });

  const itemId = initialData ? String(initialData.id) : "new";
  const formType = initialData ? "edit" : "create";

  const {
    hasDraft,
    draftEnvelope,
    isSaving: isDraftSaving,
    lastSaved,
    saveDraft,
    clearDraft,
    discardDraft,
  } = useFormDraft<ProductFormValues>({
    entity: "product",
    formType,
    itemId,
    onRestore: (draftData) => {
      reset({
        ...getInitialValues(initialData),
        ...draftData,
      });
    },
    onDiscard: () => {
      reset(getInitialValues(initialData));
    },
  });

  // Autosave saat form berubah
  useEffect(() => {
    const subscription = watch((value) => {
      saveDraft(value as ProductFormValues);
    });
    return () => subscription.unsubscribe();
  }, [watch, saveDraft]);

  // Lindungi proses pengiriman ke server jika admin merefresh atau menutup browser
  useEffect(() => {
    if (!isSubmitting) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Proses penyimpanan produk sedang berlangsung ke server. Jika Anda merefresh atau menutup halaman, proses akan gagal.";
      return e.returnValue;
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isSubmitting]);

  const selectedGenders = watch("genders") ?? [];

  function toggleGender(value: (typeof GENDER_OPTIONS)[number]["value"]) {
    const current = new Set(selectedGenders);
    if (current.has(value)) {
      current.delete(value);
    } else {
      current.add(value);
    }
    setValue("genders", Array.from(current), { shouldValidate: true, shouldDirty: true });
  }

  async function onSubmit(values: ProductFormValues) {
    try {
      const payload = {
        ...values,
        hargaPromo: values.hargaPromo === "" || values.hargaPromo === undefined ? null : Number(values.hargaPromo),
        promoMulai: values.promoMulai === "" || values.promoMulai === undefined ? null : values.promoMulai,
        promoSelesai: values.promoSelesai === "" || values.promoSelesai === undefined ? null : values.promoSelesai,
      };

      let product: Product;
      if (savedProduct) {
        await updateProduct(savedProduct.id, payload);
        product = { ...savedProduct, ...payload, kategoriId: payload.categoryId };
        showToast("Produk berhasil diperbarui");
      } else {
        product = await addProduct(payload);
        showToast("Produk berhasil ditambahkan");
      }

      clearDraft();
      setSavedProduct(product);
      // Produk yang baru dibuat belum punya foto, jadi urutan hanya perlu disimpan untuk produk yang sudah ada.
      // Bila gagal, modal dibiarkan terbuka (data produk sudah tersimpan) agar admin bisa mencoba lagi.
      if (savedProduct && !(await saveGalleryOrder())) return;
      if (!initialData) {
        // Produk baru: biarkan admin lanjut menambahkan foto/varian/pasangan sebelum menutup modal.
        return;
      }
      onSuccess();
    } catch (err) {
      // Log raw error for easier debugging in client console and derive a
      // friendly message when possible (Axios response message or Error.message).
      // Fall back to generic message if none available.
      // eslint-disable-next-line no-console
      console.error("ProductForm save error:", err);
      const rawMessage = (err as any)?.response?.data?.message ?? (err as any)?.message;
      showToast(rawMessage ?? "Terjadi kesalahan, silakan coba lagi", "error");
    }
  }

  return (
    <div className="space-y-5">
      {isSubmitting && (
        <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 animate-pulse">
          <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping" />
          <p className="font-semibold">
            Sedang menyimpan data produk ke server... Mohon jangan menutup modal atau merefresh halaman agar proses tidak gagal.
          </p>
        </div>
      )}

      <DraftAlertBanner
        hasDraft={hasDraft}
        savedAt={draftEnvelope?.savedAt}
        onDiscard={discardDraft}
        fileNotice={false}
      />
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <Section title="Informasi Produk">
          <FormInput label="Nama" placeholder="Nama produk" {...register("namaProduk")} error={errors.namaProduk?.message} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="w-full">
              <div className="flex items-center gap-3 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3.5 focus-within:border-neutral-900">
                <label className="shrink-0 text-sm font-semibold text-neutral-800">Kategori</label>
                <select {...register("categoryId")} className="w-full bg-transparent text-right text-sm outline-none">
                  <option value="">Pilih kategori</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.namaKategori}
                    </option>
                  ))}
                </select>
              </div>
              {errors.categoryId && <p className="mt-1 text-xs text-red-500">{errors.categoryId.message}</p>}
            </div>

            <div className="w-full">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3.5 focus-within:border-neutral-900">
                <label className="shrink-0 text-sm font-semibold text-neutral-800">Gender</label>
                <div className="flex flex-1 flex-wrap justify-end gap-x-4 gap-y-1.5">
                  {GENDER_OPTIONS.map((g) => (
                    <label key={g.value} className="flex cursor-pointer items-center gap-1.5 text-sm text-neutral-700">
                      <input
                        type="checkbox"
                        checked={selectedGenders.includes(g.value)}
                        onChange={() => toggleGender(g.value)}
                        className="h-4 w-4 rounded border-neutral-300"
                      />
                      {g.label}
                    </label>
                  ))}
                </div>
              </div>
              {errors.genders && <p className="mt-1 text-xs text-red-500">{errors.genders.message}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormInput
              label="Berat (gram)"
              type="number"
              placeholder="220"
              {...register("berat")}
              error={errors.berat?.message}
            />

            <label className="flex h-[52px] w-full cursor-pointer items-center gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3.5 text-sm font-semibold text-neutral-800">
              <input type="checkbox" {...register("isNewArrival")} className="h-4 w-4 shrink-0 rounded border-neutral-300" />
              Tandai sebagai New Arrival
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* BUG FIX — Produk Rekomendasi: flag terpisah dari New Arrival, dipakai
                section "Produk Rekomendasi" di Beranda. */}
            <label className="flex h-[52px] w-full cursor-pointer items-center gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3.5 text-sm font-semibold text-neutral-800">
              <input type="checkbox" {...register("isRecommended")} className="h-4 w-4 shrink-0 rounded border-neutral-300" />
              Tandai sebagai Produk Rekomendasi
            </label>
          </div>

          <div className="w-full">
            <label className="mb-1 block text-sm font-semibold text-neutral-800">Deskripsi</label>
            <textarea
              {...register("deskripsi")}
              rows={4}
              className="w-full rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm outline-none focus:border-neutral-900"
              placeholder="Deskripsi produk"
            />
            {errors.deskripsi && <p className="mt-1 text-xs text-red-500">{errors.deskripsi.message}</p>}
          </div>
        </Section>

        <Section title="Harga">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormInput
              label="Harga Normal"
              type="number"
              placeholder="249000"
              {...register("harga")}
              error={errors.harga?.message}
            />
            <FormInput
              label="Harga Promo (Opsional)"
              type="number"
              placeholder="Kosongkan jika tidak ada promo"
              {...register("hargaPromo")}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <ColorField label="Warna Harga Promo" register={register("hargaPromoColor")} />
            <FormInput label="Promo Mulai (Opsional)" type="date" {...register("promoMulai")} />
            <FormInput label="Promo Selesai (Opsional)" type="date" {...register("promoSelesai")} />
          </div>
          <p className="text-xs text-neutral-500">
            Jika Harga Promo diisi, halaman produk menampilkan Harga Normal dengan efek strikethrough dan Harga
            Promo lebih menonjol memakai warna di atas (default merah). Periode Promo (opsional) ditampilkan pada
            Notifikasi Promo Produk yang dikirim ke seluruh user.
          </p>
        </Section>

        <Section title="Detail Produk">
          <p className="-mt-1 text-xs text-neutral-500">
            Ditampilkan pada accordion Detail/Material/Pengiriman/Produksi di halaman Detail Produk. Kosongkan
            bagian yang belum ada isinya — akan tampil sebagai &quot;Informasi belum tersedia.&quot;.
          </p>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="w-full">
              <label className="mb-1 block text-sm font-semibold text-neutral-800">Detail</label>
              <textarea
                {...register("detailInfo")}
                rows={3}
                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm outline-none focus:border-neutral-900"
                placeholder="Informasi detail produk"
              />
            </div>
            <div className="w-full">
              <label className="mb-1 block text-sm font-semibold text-neutral-800">Material / Perawatan</label>
              <textarea
                {...register("materialCareInfo")}
                rows={3}
                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm outline-none focus:border-neutral-900"
                placeholder="Jenis bahan, cara mencuci, cara merawat produk, dll"
              />
            </div>
            <div className="w-full">
              <label className="mb-1 block text-sm font-semibold text-neutral-800">
                Pengiriman / Penukaran / Pengembalian
              </label>
              <textarea
                {...register("shippingReturnInfo")}
                rows={3}
                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm outline-none focus:border-neutral-900"
                placeholder="Estimasi pengiriman, kebijakan penukaran/pengembalian, syarat retur"
              />
            </div>
            <div className="w-full">
              <label className="mb-1 block text-sm font-semibold text-neutral-800">Produksi</label>
              <textarea
                {...register("productionInfo")}
                rows={3}
                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm outline-none focus:border-neutral-900"
                placeholder="Negara asal produksi, pabrik, proses produksi, dll"
              />
            </div>
          </div>
        </Section>

        <div className="flex items-center justify-between gap-3 pt-2">
          <DraftSaveIndicator isSaving={isDraftSaving} lastSaved={lastSaved} hasDraft={hasDraft} />
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-full bg-neutral-900 px-6 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {isSubmitting ? "Menyimpan..." : savedProduct ? "Simpan Perubahan" : "Simpan & Lanjut Kelola Foto/Varian"}
          </button>
        </div>
      </form>

      {savedProduct && (
        <div className="space-y-5 border-t border-neutral-100 pt-5">
          <Section title="Variant (Warna, SKU, Ukuran, Stok, Gallery)">
            <VariantManager
              productId={savedProduct.id}
              initialVariants={savedProduct.variants}
              onVariantsChange={handleVariantsChange}
            />
            <div className="border-t border-neutral-100 pt-4">
              <ProductPhotoManager
                productId={savedProduct.id}
                variants={savedProduct.variants}
                initialImages={savedProduct.images}
                onImagesChange={handleImagesChange}
                galleryOrder={galleryOrder}
                onGalleryOrderChange={setGalleryOrder}
                reorderDisabled={isSubmitting || isSavingOrder}
              />
            </div>
          </Section>

          <Section title="Fitur Produk">
            <ProductFeatureManager
              key={savedProduct.id}
              productId={savedProduct.id}
              initialFeatures={savedProduct.features ?? []}
              onFeaturesChange={handleFeaturesChange}
            />
          </Section>

          <button
            type="button"
            onClick={async () => {
              if (await saveGalleryOrder()) onSuccess();
            }}
            disabled={isSubmitting || isSavingOrder}
            className="w-full rounded-full border border-neutral-300 py-2.5 text-sm font-semibold text-neutral-700 disabled:opacity-60"
          >
            {isSavingOrder ? "Menyimpan urutan galeri..." : "Selesai"}
          </button>
        </div>
      )}
    </div>
  );
}
