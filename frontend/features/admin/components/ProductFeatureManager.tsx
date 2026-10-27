"use client";

import { useState, useRef, useEffect } from "react";
import { Pencil, Trash2, Check, X, ArrowUp, ArrowDown, Plus } from "lucide-react";
import { ProductFeature } from "@/types/product";
import { productService } from "@/services/productService";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToastStore } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { useFormDraft, DraftAlertBanner, DraftSaveIndicator } from "@/hooks/useFormDraft";

interface ProductFeatureManagerProps {
  productId: string;
  initialFeatures: ProductFeature[];
  onFeaturesChange?: (features: ProductFeature[]) => void;
}

interface EditableFields {
  deskripsi: string;
  file: File | null;
  previewUrl: string | null;
}

/**
 * Manajemen Fitur Produk dengan Gambar (UPDATE 4, layout & form direvisi UPDATE 6)
 * — dalam form produk Admin.
 *
 * Setiap fitur = satu baris di tabel `product_features` (gambar, deskripsi,
 * urutan). Admin bisa menambah (+ Tambah Fitur), mengedit, menghapus, dan
 * mengubah urutan lewat tombol naik/turun (project belum mendukung drag &
 * drop, jadi dipakai tombol sesuai instruksi).
 *
 * UPDATE 6 — Field Judul Fitur dihapus dari form karena tidak lagi
 * ditampilkan di frontend. Admin sekarang hanya mengisi Upload Gambar dan
 * Deskripsi untuk setiap fitur.
 *
 * Naik/turun bekerja dengan menukar nilai sortOrder dua fitur yang
 * bersebelahan lewat dua panggilan PUT /products/features/:featureId.
 */
export function ProductFeatureManager({ productId, initialFeatures, onFeaturesChange }: ProductFeatureManagerProps) {
  const [features, setFeatures] = useState(
    [...initialFeatures].sort((a, b) => a.sortOrder - b.sortOrder)
  );

  // Sync state features saat initialFeatures dari server/parent diperbarui
  useEffect(() => {
    setFeatures([...initialFeatures].sort((a, b) => a.sortOrder - b.sortOrder));
  }, [initialFeatures]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<EditableFields | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState<string | null>(null);
  const [featureToDelete, setFeatureToDelete] = useState<ProductFeature | null>(null);
  const [isReordering, setIsReordering] = useState(false);

  const [newDeskripsi, setNewDeskripsi] = useState("");
  const [newFile, setNewFile] = useState<File | null>(null);
  const [newPreviewUrl, setNewPreviewUrl] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const addAbortRef = useRef<AbortController | null>(null);

  const {
    hasDraft,
    draftEnvelope,
    restoredFiles,
    isSaving: isDraftSaving,
    lastSaved,
    saveDraft,
    clearDraft,
    discardDraft,
  } = useFormDraft<{ deskripsi: string }>({
    entity: "product-feature",
    formType: "create",
    itemId: productId,
    onRestore: (draftData, files) => {
      if (typeof draftData?.deskripsi === "string") {
        setNewDeskripsi(draftData.deskripsi);
      }
      if (files?.featureImage) {
        setNewFile(files.featureImage);
        setNewPreviewUrl(URL.createObjectURL(files.featureImage));
      }
    },
    onDiscard: () => {
      setNewDeskripsi("");
      setNewFile(null);
      setNewPreviewUrl(null);
    },
  });

  const showToast = useToastStore((s) => s.showToast);

  // Lindungi proses pengiriman ke server jika admin merefresh atau menutup browser
  useEffect(() => {
    if (!isAdding) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Proses penambahan fitur sedang berlangsung ke server. Jika Anda merefresh atau menutup halaman, proses akan gagal.";
      return e.returnValue;
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (addAbortRef.current) {
        addAbortRef.current.abort();
      }
    };
  }, [isAdding]);

  function handleNewFileChange(file: File | null) {
    setNewFile(file);
    setNewPreviewUrl(file ? URL.createObjectURL(file) : null);
    saveDraft({ deskripsi: newDeskripsi }, { featureImage: file });
  }

  function handleNewDeskripsiChange(val: string) {
    setNewDeskripsi(val);
    saveDraft({ deskripsi: val });
  }

  async function handleAddFeature() {
    if (!newFile) {
      showToast("Gambar fitur wajib diupload", "error");
      return;
    }
    if (!newDeskripsi.trim()) {
      showToast("Deskripsi fitur wajib diisi", "error");
      return;
    }
    setIsAdding(true);
    const abortCtrl = new AbortController();
    addAbortRef.current = abortCtrl;
    try {
      const feature = await productService.addFeature(productId, {
        file: newFile,
        deskripsi: newDeskripsi.trim(),
        sortOrder: features.length,
        signal: abortCtrl.signal,
      });
      const next = [...features, feature];
      setFeatures(next);
      onFeaturesChange?.(next);
      clearDraft();
      setNewDeskripsi("");
      setNewFile(null);
      setNewPreviewUrl(null);
      showToast("Fitur produk berhasil ditambahkan");
    } catch (err: any) {
      if (err?.name === "CanceledError" || err?.name === "AbortError") {
        showToast("Proses upload fitur dibatalkan", "error");
      } else {
        showToast(getApiErrorMessage(err), "error");
      }
    } finally {
      setIsAdding(false);
      addAbortRef.current = null;
    }
  }

  function startEdit(feature: ProductFeature) {
    setEditingId(feature.id);
    setEditValues({ deskripsi: feature.deskripsi, file: null, previewUrl: null });
  }

  function cancelEdit() {
    setEditingId(null);
    setEditValues(null);
  }

  async function handleSaveEdit(featureId: string) {
    if (!editValues) return;
    if (!editValues.deskripsi.trim()) {
      showToast("Deskripsi fitur wajib diisi", "error");
      return;
    }
    setIsSaving(true);
    try {
      const updated = await productService.updateFeature(featureId, {
        deskripsi: editValues.deskripsi.trim(),
        file: editValues.file ?? undefined,
      });
      const next = features.map((f) => (f.id === featureId ? updated : f));
      setFeatures(next);
      onFeaturesChange?.(next);
      showToast("Fitur produk berhasil diperbarui");
      cancelEdit();
    } catch (err) {
      showToast(getApiErrorMessage(err), "error");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleConfirmDeleteFeature() {
    if (!featureToDelete || isDeleting) return;
    setIsDeleting(featureToDelete.id);
    try {
      await productService.removeFeature(featureToDelete.id);
      const next = features.filter((f) => f.id !== featureToDelete.id);
      setFeatures(next);
      onFeaturesChange?.(next);
      showToast("Fitur produk berhasil dihapus");
      setFeatureToDelete(null);
    } catch (err: any) {
      const status = err?.response?.status;
      const msg = getApiErrorMessage(err, "Gagal menghapus fitur");
      if (status === 404 || /tidak ditemukan|not found/i.test(msg)) {
        const next = features.filter((f) => f.id !== featureToDelete.id);
        setFeatures(next);
        onFeaturesChange?.(next);
        showToast("Fitur produk sudah terhapus di server, tampilan disinkronkan.");
        setFeatureToDelete(null);
      } else {
        showToast(msg, "error");
      }
    } finally {
      setIsDeleting(null);
    }
  }

  async function handleMove(index: number, direction: "up" | "down") {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= features.length) return;

    setIsReordering(true);
    const current = features[index];
    const target = features[targetIndex];
    try {
      const [updatedCurrent, updatedTarget] = await Promise.all([
        productService.updateFeature(current.id, { sortOrder: target.sortOrder }),
        productService.updateFeature(target.id, { sortOrder: current.sortOrder }),
      ]);
      const next = [...features];
      next[index] = updatedTarget;
      next[targetIndex] = updatedCurrent;
      const sorted = next.sort((a, b) => a.sortOrder - b.sortOrder);
      setFeatures(sorted);
      onFeaturesChange?.(sorted);
    } catch (err) {
      showToast(getApiErrorMessage(err), "error");
    } finally {
      setIsReordering(false);
    }
  }

  return (
    <div>
      <h4 className="mb-2 text-sm font-semibold text-neutral-800">Fitur Produk (Gambar, Deskripsi)</h4>

      {features.length > 0 && (
        <div className="mb-3 space-y-2">
          {features.map((feature, index) => {
            const isEditing = editingId === feature.id;
            return (
              <div key={feature.id} className="rounded-md bg-neutral-50 p-2.5 text-xs">
                {isEditing && editValues ? (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md border border-neutral-200 bg-white">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={editValues.previewUrl ?? feature.imageUrl}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="flex-1 space-y-1.5">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0] ?? null;
                            setEditValues({
                              ...editValues,
                              file,
                              previewUrl: file ? URL.createObjectURL(file) : null,
                            });
                          }}
                          className="w-full text-[11px] text-neutral-500"
                        />
                        <textarea
                          value={editValues.deskripsi}
                          onChange={(e) => setEditValues({ ...editValues, deskripsi: e.target.value })}
                          placeholder="Deskripsi fitur"
                          rows={2}
                          className="w-full rounded-md border border-neutral-200 px-2 py-1.5 outline-none"
                        />
                      </div>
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
                        onClick={() => handleSaveEdit(feature.id)}
                        disabled={isSaving}
                        className="flex items-center gap-1 rounded-md bg-neutral-900 px-2 py-1 font-semibold text-white disabled:opacity-60"
                      >
                        <Check className="h-3 w-3" /> Simpan
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5">
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md border border-neutral-200 bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={feature.imageUrl} alt="" className="h-full w-full object-cover" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-neutral-700">{feature.deskripsi}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-center gap-1">
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => handleMove(index, "up")}
                          disabled={index === 0 || isReordering}
                          aria-label="Naikkan urutan"
                          className="rounded-md border border-neutral-200 p-1 text-neutral-600 hover:bg-white disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMove(index, "down")}
                          disabled={index === features.length - 1 || isReordering}
                          aria-label="Turunkan urutan"
                          className="rounded-md border border-neutral-200 p-1 text-neutral-600 hover:bg-white disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(feature)}
                          aria-label="Edit fitur"
                          className="rounded-md border border-neutral-200 p-1 text-neutral-600 hover:bg-white"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeatureToDelete(feature)}
                          disabled={isDeleting === feature.id}
                          aria-label="Hapus fitur"
                          className="rounded-md border border-red-200 p-1 text-red-500 hover:bg-white disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="rounded-lg border border-neutral-200 p-3">
        {isAdding && (
          <div className="mb-3 flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-800 animate-pulse">
            <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping" />
            <p className="font-semibold">
              Sedang mengunggah fitur dan gambar ke server... Mohon jangan menutup modal atau merefresh halaman agar proses tidak gagal.
            </p>
          </div>
        )}

        <DraftAlertBanner
          hasDraft={hasDraft}
          savedAt={draftEnvelope?.savedAt}
          onDiscard={discardDraft}
          hasRestoredFiles={Boolean(restoredFiles?.featureImage || newFile)}
        />
        <div className="mb-2 flex items-center justify-between">
          <h5 className="text-xs font-bold text-neutral-900">Tambah Fitur Baru</h5>
          <DraftSaveIndicator isSaving={isDraftSaving} lastSaved={lastSaved} hasDraft={hasDraft} />
        </div>
        <div className="flex gap-2">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-md border border-neutral-200 bg-neutral-50">
            {newPreviewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={newPreviewUrl} alt="Preview fitur baru" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[10px] text-neutral-400">
                Preview
              </div>
            )}
          </div>
          <div className="flex-1 space-y-1.5">
            <input
              type="file"
              accept="image/*"
              onChange={(e) => handleNewFileChange(e.target.files?.[0] ?? null)}
              className="w-full text-[11px] text-neutral-500"
            />
            <textarea
              value={newDeskripsi}
              onChange={(e) => handleNewDeskripsiChange(e.target.value)}
              placeholder="Deskripsi fitur"
              rows={2}
              className="w-full rounded-md border border-neutral-200 px-2 py-1.5 text-xs outline-none"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={handleAddFeature}
          disabled={isAdding}
          className="mt-2 flex w-full items-center justify-center gap-1 rounded-md bg-neutral-900 py-2 text-xs font-semibold text-white disabled:opacity-60"
        >
          <Plus className="h-3.5 w-3.5" />
          {isAdding ? "Menambahkan..." : "+ Tambah Fitur"}
        </button>
      </div>

      {/* Dialog Konfirmasi Hapus Fitur Produk */}
      <ConfirmDialog
        open={Boolean(featureToDelete)}
        onClose={() => {
          if (!isDeleting) setFeatureToDelete(null);
        }}
        title="Hapus Fitur Produk"
        description={
          featureToDelete ? (
            <div className="space-y-2">
              <p>Apakah Anda yakin ingin menghapus fitur produk ini?</p>
              <div className="rounded-lg bg-neutral-50 p-2.5 text-xs text-neutral-600 border border-neutral-100 flex items-center gap-3">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded border border-neutral-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={featureToDelete.imageUrl} alt="" className="h-full w-full object-cover" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-neutral-800 font-medium">{featureToDelete.deskripsi}</p>
                </div>
              </div>
              <p className="text-xs text-red-600">
                Fitur ini akan dihapus permanen dari produk. Tindakan ini tidak dapat dibatalkan.
              </p>
            </div>
          ) : ""
        }
        confirmLabel="Ya, Hapus"
        cancelLabel="Batal"
        variant="danger"
        isLoading={Boolean(isDeleting)}
        onConfirm={handleConfirmDeleteFeature}
      />
    </div>
  );
}
