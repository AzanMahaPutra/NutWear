"use client";

import { useEffect, useMemo, useState } from "react";
import { Pencil, Trash2, Check, X, Wand2, Search } from "lucide-react";
import { ProductVariant } from "@/types/product";
import { productService } from "@/services/productService";
import { stockService } from "@/services/stockService";
import { getStockStatus, StockStatusBadge } from "@/components/shared/StockStatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToastStore } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { AVAILABLE_SIZES } from "@/features/product/types/filter";
import { filterVariants } from "@/utils/variantSearch";
import { useFormDraft, DraftAlertBanner, DraftSaveIndicator } from "@/hooks/useFormDraft";

interface VariantManagerProps {
  productId: string;
  initialVariants: ProductVariant[];
  onVariantsChange?: (variants: ProductVariant[]) => void;
}

interface EditableFields {
  ukuran: string;
  warna: string;
  sku: string;
  stok: number;
}

interface VariantGeneratorDraft {
  warna: string;
  skuPrefix: string;
  stok: number;
  selectedSizes: string[];
}

/**
 * Manajemen varian (ukuran, warna, SKU, stok) di dalam form produk Admin.
 *
 * Penambahan varian sekarang lewat "Generator Varian": admin memilih warna,
 * SKU Prefix, stok, dan mencentang ukuran-ukuran yang tersedia (checkbox,
 * bukan ketik manual) — sekali simpan otomatis membuat satu varian per
 * ukuran yang dicentang (tetap lewat endpoint POST /products/:id/variants
 * yang sudah ada, dipanggil berurutan per ukuran). SKU final = `SKU Prefix-Ukuran`
 * supaya tetap unik per ukuran (kolom sku bersifat unique di database),
 * sementara SKU Prefix sendiri tetap boleh sama untuk semua ukuran dalam
 * satu batch (sesuai maksud "SKU Prefix").
 *
 * Edit/hapus varian yang sudah ada langsung memanggil PUT/DELETE
 * /products/variants/:variantId — perubahan (mis. stok) tersimpan di baris
 * varian yang sama, tidak membuat varian baru.
 *
 * Search varian (ukuran / warna / SKU) hanya menyaring TAMPILAN: state
 * `variants` tetap memuat seluruh varian, edit/hapus selalu bekerja pada
 * `variants` (bukan pada hasil filter), dan mengetik tidak memicu request API.
 */
export function VariantManager({ productId, initialVariants, onVariantsChange }: VariantManagerProps) {
  const [variants, setVariants] = useState(initialVariants);

  // Sync state variants saat initialVariants dari server/parent diperbarui
  useEffect(() => {
    setVariants(initialVariants);
  }, [initialVariants]);

  // UPDATE — Notifikasi Stok Menipis untuk Admin: badge status stok per varian
  // mengikuti Batas Minimum Stok yang berlaku (lihat Pengaturan Admin).
  const [minimumStock, setMinimumStock] = useState(15);

  useEffect(() => {
    stockService
      .getMinimumStock()
      .then(setMinimumStock)
      .catch(() => {
        // Diamkan: badge tetap tampil dengan nilai default (15) kalau gagal fetch.
      });
  }, []);

  const [warna, setWarna] = useState("");
  const [skuPrefix, setSkuPrefix] = useState("");
  const [stok, setStok] = useState(0);
  const [selectedSizes, setSelectedSizes] = useState<string[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);

  // Lindungi proses pembuatan varian jika admin merefresh atau menutup browser
  useEffect(() => {
    if (!isGenerating) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Proses pembuatan varian sedang berlangsung ke server. Jika Anda merefresh atau menutup halaman, proses akan gagal.";
      return e.returnValue;
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isGenerating]);

  const {
    hasDraft,
    draftEnvelope,
    isSaving: isDraftSaving,
    lastSaved,
    saveDraft,
    clearDraft,
    discardDraft,
  } = useFormDraft<VariantGeneratorDraft>({
    entity: "variant-generator",
    formType: "create",
    itemId: productId,
    onRestore: (draftData) => {
      if (typeof draftData?.warna === "string") setWarna(draftData.warna);
      if (typeof draftData?.skuPrefix === "string") setSkuPrefix(draftData.skuPrefix);
      if (typeof draftData?.stok === "number") setStok(draftData.stok);
      if (Array.isArray(draftData?.selectedSizes)) setSelectedSizes(draftData.selectedSizes);
    },
    onDiscard: () => {
      setWarna("");
      setSkuPrefix("");
      setStok(0);
      setSelectedSizes([]);
    },
  });

  // Keyword pencarian daftar varian (display-only; tidak mengubah `variants`).
  const [variantQuery, setVariantQuery] = useState("");
  const isSearching = variantQuery.trim().length > 0;
  const visibleVariants = useMemo(() => filterVariants(variants, variantQuery), [variants, variantQuery]);

  // Kalau semua varian habis (mis. dihapus), kotak search ikut disembunyikan —
  // reset keyword supaya varian yang dibuat berikutnya tidak tersaring keyword lama.
  useEffect(() => {
    if (variants.length === 0) setVariantQuery("");
  }, [variants.length]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<EditableFields | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // State konfirmasi Hapus Varian
  const [variantToDelete, setVariantToDelete] = useState<ProductVariant | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const showToast = useToastStore((s) => s.showToast);

  function toggleSize(size: string) {
    const next = selectedSizes.includes(size) ? selectedSizes.filter((s) => s !== size) : [...selectedSizes, size];
    setSelectedSizes(next);
    saveDraft({ warna, skuPrefix, stok, selectedSizes: next });
  }

  function handleWarnaChange(val: string) {
    setWarna(val);
    saveDraft({ warna: val, skuPrefix, stok, selectedSizes });
  }

  function handleSkuPrefixChange(val: string) {
    setSkuPrefix(val);
    saveDraft({ warna, skuPrefix: val, stok, selectedSizes });
  }

  function handleStokChange(val: number) {
    setStok(val);
    saveDraft({ warna, skuPrefix, stok: val, selectedSizes });
  }

  async function handleGenerateVariants() {
    if (!warna || !skuPrefix) {
      showToast("Warna dan SKU Prefix wajib diisi", "error");
      return;
    }
    if (selectedSizes.length === 0) {
      showToast("Pilih minimal satu ukuran", "error");
      return;
    }

    setIsGenerating(true);
    const created: ProductVariant[] = [];
    const failed: string[] = [];

    try {
      for (const ukuran of selectedSizes) {
        const sku = `${skuPrefix}-${ukuran}`;
        try {
          const variant = await productService.addVariant(productId, { ukuran, warna, sku, stok });
          created.push(variant);
        } catch (err) {
          failed.push(`${ukuran} (${getApiErrorMessage(err)})`);
        }
      }

      if (created.length > 0) {
        const next = [...variants, ...created];
        setVariants(next);
        onVariantsChange?.(next);
        clearDraft();
      }
      if (failed.length > 0) {
        showToast(`Sebagian varian gagal dibuat: ${failed.join(", ")}`, "error");
      } else {
        showToast(`${created.length} varian berhasil dibuat`);
      }

      setWarna("");
      setSkuPrefix("");
      setStok(0);
      setSelectedSizes([]);
    } finally {
      setIsGenerating(false);
    }
  }

  function startEdit(variant: ProductVariant) {
    setEditingId(variant.id);
    setEditValues({ ukuran: variant.ukuran, warna: variant.warna, sku: variant.sku, stok: variant.stok });
  }

  function cancelEdit() {
    setEditingId(null);
    setEditValues(null);
  }

  async function handleSaveEdit(variantId: string) {
    if (!editValues) return;
    if (!editValues.ukuran || !editValues.warna || !editValues.sku) {
      showToast("Ukuran, warna, dan SKU wajib diisi", "error");
      return;
    }
    setIsSaving(true);
    try {
      const updated = await productService.updateVariant(variantId, editValues);
      const next = variants.map((v) => (v.id === variantId ? updated : v));
      setVariants(next);
      onVariantsChange?.(next);
      const stillMatches = filterVariants([updated], variantQuery).length > 0;
      showToast(
        stillMatches
          ? "Varian berhasil diperbarui"
          : "Varian berhasil diperbarui (tidak cocok dengan pencarian saat ini, jadi tidak tampil di daftar)"
      );
      cancelEdit();
    } catch (err) {
      showToast(getApiErrorMessage(err), "error");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleConfirmDeleteVariant() {
    if (!variantToDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await productService.removeVariant(variantToDelete.id);
      const next = variants.filter((v) => v.id !== variantToDelete.id);
      setVariants(next);
      onVariantsChange?.(next);
      showToast("Varian berhasil dihapus");
      setVariantToDelete(null);
    } catch (err: any) {
      const message = getApiErrorMessage(err, "Gagal menghapus varian");
      if (err?.response?.status === 404 || message.toLowerCase().includes("tidak ditemukan")) {
        const next = variants.filter((v) => v.id !== variantToDelete.id);
        setVariants(next);
        onVariantsChange?.(next);
        showToast("Varian sudah tidak ada di server dan telah dibersihkan dari tampilan");
        setVariantToDelete(null);
      } else {
        showToast(message, "error");
      }
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div>
      <h4 className="mb-2 text-sm font-semibold text-neutral-800">Varian (Ukuran / Warna / SKU / Stok)</h4>

      {variants.length > 0 && (
        <div className="mb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              value={variantQuery}
              onChange={(e) => setVariantQuery(e.target.value)}
              onKeyDown={(e) => {
                // Cegah Enter men-submit form induk; search hanya menyaring tampilan.
                if (e.key === "Enter") e.preventDefault();
              }}
              placeholder="Cari varian (ukuran, warna, atau SKU)"
              aria-label="Cari varian"
              className="w-full rounded-md border border-neutral-200 py-2 pl-8 pr-8 text-xs outline-none focus:border-neutral-900"
            />
            {variantQuery && (
              <button
                type="button"
                onClick={() => setVariantQuery("")}
                aria-label="Hapus pencarian varian"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-neutral-400 hover:text-neutral-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {isSearching && (
            <p className="mt-1 text-[11px] text-neutral-500" aria-live="polite">
              Menampilkan {visibleVariants.length} dari {variants.length} varian
            </p>
          )}
        </div>
      )}

      {variants.length > 0 && visibleVariants.length === 0 && (
        <div className="mb-3 rounded-md bg-neutral-50 px-3 py-4 text-center text-xs text-neutral-500">
          <p>Tidak ada varian yang cocok dengan &quot;{variantQuery.trim()}&quot;.</p>
          <button
            type="button"
            onClick={() => setVariantQuery("")}
            className="mt-1 font-semibold text-neutral-800 underline"
          >
            Hapus pencarian
          </button>
        </div>
      )}

      {visibleVariants.length > 0 && (
        <div className="mb-3 space-y-1.5">
          {visibleVariants.map((v) => {
            const isEditing = editingId === v.id;
            return (
              <div key={v.id} className="rounded-md bg-neutral-50 px-3 py-2 text-xs">
                {isEditing && editValues ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <select
                        value={editValues.ukuran}
                        onChange={(e) => setEditValues({ ...editValues, ukuran: e.target.value })}
                        className="w-full rounded-md border border-neutral-200 px-2 py-1.5 outline-none"
                      >
                        {AVAILABLE_SIZES.map((size) => (
                          <option key={size} value={size}>
                            {size}
                          </option>
                        ))}
                      </select>
                      <input
                        value={editValues.warna}
                        onChange={(e) => setEditValues({ ...editValues, warna: e.target.value })}
                        placeholder="Warna"
                        className="w-full rounded-md border border-neutral-200 px-2 py-1.5 outline-none"
                      />
                      <input
                        value={editValues.sku}
                        onChange={(e) => setEditValues({ ...editValues, sku: e.target.value })}
                        placeholder="SKU"
                        className="w-full rounded-md border border-neutral-200 px-2 py-1.5 outline-none"
                      />
                      <input
                        type="number"
                        value={editValues.stok}
                        onChange={(e) => setEditValues({ ...editValues, stok: Number(e.target.value) })}
                        placeholder="Stok"
                        className="w-full rounded-md border border-neutral-200 px-2 py-1.5 outline-none"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={cancelEdit}
                        className="flex items-center gap-1 rounded-md border border-neutral-300 px-2 py-1 font-semibold text-neutral-600"
                      >
                        <X className="h-3 w-3" /> Batal
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(v.id)}
                        disabled={isSaving}
                        className="flex items-center gap-1 rounded-md bg-neutral-900 px-2 py-1 font-semibold text-white disabled:opacity-60"
                      >
                        <Check className="h-3 w-3" /> Simpan
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between">
                    <span>
                      {v.ukuran} · {v.warna} · SKU: {v.sku}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">Stok: {v.stok}</span>
                      <StockStatusBadge status={getStockStatus(v.stok, minimumStock)} />
                      <button
                        type="button"
                        onClick={() => startEdit(v)}
                        aria-label="Edit varian"
                        className="rounded-md border border-neutral-200 p-1 text-neutral-600 hover:bg-white"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setVariantToDelete(v)}
                        disabled={isDeleting && variantToDelete?.id === v.id}
                        aria-label="Hapus varian"
                        className="rounded-md border border-red-200 p-1 text-red-500 hover:bg-white disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="rounded-lg border border-neutral-200 p-3">
        {isGenerating && (
          <div className="mb-3 flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-800 animate-pulse">
            <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping" />
            <p className="font-semibold">
              Sedang membuat varian di server... Mohon jangan menutup modal atau merefresh halaman agar proses tidak gagal.
            </p>
          </div>
        )}

        <DraftAlertBanner
          hasDraft={hasDraft}
          savedAt={draftEnvelope?.savedAt}
          onDiscard={discardDraft}
          fileNotice={false}
        />
        <div className="mb-2 flex items-center justify-between">
          <h5 className="text-xs font-bold text-neutral-900">Generator Varian (Multiple Ukuran Sekaligus)</h5>
          <DraftSaveIndicator isSaving={isDraftSaving} lastSaved={lastSaved} hasDraft={hasDraft} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input
            value={warna}
            onChange={(e) => handleWarnaChange(e.target.value)}
            placeholder="Color (mis. 00 WHITE)"
            className="w-full rounded-md border border-neutral-200 px-3 py-2.5 text-sm outline-none"
          />
          <input
            value={skuPrefix}
            onChange={(e) => handleSkuPrefixChange(e.target.value)}
            placeholder="SKU Prefix (mis. KAOS-WHITE-A)"
            className="w-full rounded-md border border-neutral-200 px-3 py-2.5 text-sm outline-none"
          />
          <input
            type="number"
            value={stok}
            onChange={(e) => handleStokChange(Number(e.target.value))}
            placeholder="Stock"
            className="w-full rounded-md border border-neutral-200 px-3 py-2.5 text-sm outline-none sm:col-span-2"
          />
        </div>

        <p className="mb-1.5 mt-3 text-xs font-semibold text-neutral-600">Ukuran yang dipilih</p>
        <div className="flex flex-wrap gap-2">
          {AVAILABLE_SIZES.map((size) => {
            const checked = selectedSizes.includes(size);
            return (
              <label
                key={size}
                className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                  checked ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 text-neutral-700"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleSize(size)}
                  className="h-3.5 w-3.5 accent-neutral-900"
                />
                {size}
              </label>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleGenerateVariants}
          disabled={isGenerating}
          className="mt-3 flex w-full items-center justify-center gap-1 rounded-md bg-neutral-900 py-2 text-xs font-semibold text-white disabled:opacity-60"
        >
          <Wand2 className="h-3.5 w-3.5" />
          {isGenerating ? "Membuat varian..." : "Generate Varian"}
        </button>
        <p className="mt-2 text-[11px] text-neutral-500">
          Setiap ukuran yang dicentang otomatis dibuat sebagai varian terpisah dengan SKU {"`"}
          {skuPrefix || "SKU-Prefix"}-UKURAN{"`"} dan stok yang sama.
        </p>
      </div>

      {/* Dialog Konfirmasi Hapus Varian */}
      <ConfirmDialog
        open={Boolean(variantToDelete)}
        onClose={() => {
          if (!isDeleting) setVariantToDelete(null);
        }}
        title="Hapus Varian"
        description={
          variantToDelete ? (
            <div className="space-y-2">
              <p>Apakah Anda yakin ingin menghapus varian produk ini?</p>
              <div className="rounded-lg bg-neutral-50 p-2.5 text-xs text-neutral-600 border border-neutral-100 space-y-1">
                <p className="font-semibold text-neutral-800 text-sm">
                  {variantToDelete.ukuran} &middot; {variantToDelete.warna}
                </p>
                <div className="flex gap-3 text-neutral-500">
                  <span>
                    SKU: <strong className="text-neutral-700">{variantToDelete.sku}</strong>
                  </span>
                  <span>
                    Stok: <strong className="text-neutral-700">{variantToDelete.stok} unit</strong>
                  </span>
                </div>
              </div>
              <p className="text-xs text-red-600">
                Varian ini akan dihapus permanen dari produk. Tindakan ini tidak dapat dibatalkan.
              </p>
            </div>
          ) : ""
        }
        confirmLabel="Ya, Hapus"
        cancelLabel="Batal"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDeleteVariant}
      />
    </div>
  );
}
