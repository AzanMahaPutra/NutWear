"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { Product, ProductImage } from "@/types/product";
import { productService } from "@/services/productService";
import { useToastStore } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { GalleryPairingEditor } from "@/features/admin/components/GalleryPairingEditor";

interface ProductPhotoManagerProps {
  productId: string;
  variants: Product["variants"];
  initialImages: ProductImage[];
  onImagesChange?: (images: ProductImage[]) => void;
}

/**
 * Manajemen foto produk:
 * - Galeri umum (warna = null) — perilaku lama: upload banyak foto, hapus kapan saja.
 * - Foto utama per warna — 1 foto per warna (diambil dari daftar warna varian).
 *   Upload ulang otomatis MENGGANTI foto lama (bukan menambah baris baru).
 *   Foto ini yang berubah saat user memilih warna di halaman detail produk;
 *   foto warna lain & galeri umum tidak ikut berubah.
 * - Pasangan Produk per foto (UPDATE 3) — setiap foto (galeri umum maupun foto
 *   utama per warna) bisa diatur pasangan produknya masing-masing lewat
 *   GalleryPairingEditor di bawah foto tsb.
 */
export function ProductPhotoManager({ productId, variants, initialImages, onImagesChange }: ProductPhotoManagerProps) {
  const [images, setImages] = useState(initialImages);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);

  // Sync state images saat initialImages dari server/parent diperbarui
  useEffect(() => {
    setImages(initialImages);
  }, [initialImages]);

  // State konfirmasi Hapus Foto
  const [imageToDelete, setImageToDelete] = useState<ProductImage | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const showToast = useToastStore((s) => s.showToast);

  // Lindungi proses upload ke server jika admin merefresh atau menutup browser
  useEffect(() => {
    if (!uploadingKey) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Proses upload foto ke server sedang berlangsung. Jika Anda merefresh atau menutup halaman, proses upload akan gagal.";
      return e.returnValue;
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (uploadAbortRef.current) {
        uploadAbortRef.current.abort();
      }
    };
  }, [uploadingKey]);

  const uniqueColors = useMemo(() => Array.from(new Set(variants.map((v) => v.warna))), [variants]);
  const galleryImages = images.filter((img) => !img.warna).sort((a, b) => a.sortOrder - b.sortOrder);
  const colorImage = (warna: string) => images.find((img) => img.warna === warna);

  async function handleUploadGallery(file: File | null) {
    if (!file) return;
    setUploadingKey("gallery");
    const abortCtrl = new AbortController();
    uploadAbortRef.current = abortCtrl;
    try {
      const nextSortOrder = galleryImages.length;
      const image = await productService.uploadImage(productId, file, {
        sortOrder: nextSortOrder,
        signal: abortCtrl.signal,
      });
      const next = [...images, image];
      setImages(next);
      onImagesChange?.(next);
      showToast("Foto galeri berhasil diupload");
    } catch (err: any) {
      if (err?.name === "CanceledError" || err?.name === "AbortError") {
        showToast("Proses upload foto dibatalkan", "error");
      } else {
        showToast(getApiErrorMessage(err), "error");
      }
    } finally {
      setUploadingKey(null);
      uploadAbortRef.current = null;
    }
  }

  async function handleUploadColorPhoto(warna: string, file: File | null) {
    if (!file) return;
    setUploadingKey(warna);
    const abortCtrl = new AbortController();
    uploadAbortRef.current = abortCtrl;
    try {
      const image = await productService.uploadImage(productId, file, {
        warna,
        signal: abortCtrl.signal,
      });
      const next = [...images.filter((img) => img.warna !== warna), image];
      setImages(next);
      onImagesChange?.(next);
      showToast(`Foto utama warna ${warna} berhasil disimpan`);
    } catch (err: any) {
      if (err?.name === "CanceledError" || err?.name === "AbortError") {
        showToast("Proses upload foto dibatalkan", "error");
      } else {
        showToast(getApiErrorMessage(err), "error");
      }
    } finally {
      setUploadingKey(null);
      uploadAbortRef.current = null;
    }
  }

  async function handleConfirmRemoveImage() {
    if (!imageToDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await productService.removeImage(imageToDelete.id);
      const next = images.filter((img) => img.id !== imageToDelete.id);
      setImages(next);
      onImagesChange?.(next);
      showToast("Foto berhasil dihapus");
      setImageToDelete(null);
    } catch (err: any) {
      const message = getApiErrorMessage(err, "Gagal menghapus foto");
      // Jika gambar memang sudah tidak ada di server (404), bersihkan otomatis dari tampilan lokal
      if (err?.response?.status === 404 || message.toLowerCase().includes("tidak ditemukan")) {
        const next = images.filter((img) => img.id !== imageToDelete.id);
        setImages(next);
        onImagesChange?.(next);
        showToast("Foto sudah tidak ada di server dan telah dibersihkan dari tampilan");
        setImageToDelete(null);
      } else {
        showToast(message, "error");
      }
    } finally {
      setIsDeleting(false);
    }
  }

  function handlePairCountChange(imageId: string, count: number) {
    setImages((prev) => prev.map((img) => (img.id === imageId ? { ...img, hasPairs: count > 0 } : img)));
  }

  return (
    <div className="space-y-4">
      {uploadingKey && (
        <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 animate-pulse">
          <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping shrink-0" />
          <div>
            <p className="font-semibold">
              Sedang mengirim {uploadingKey === "gallery" ? "foto galeri" : `foto warna ${uploadingKey}`} ke server...
            </p>
            <p className="text-[11px] text-amber-700">
              Mohon jangan menutup modal atau merefresh halaman agar proses upload tidak gagal.
            </p>
          </div>
        </div>
      )}
      <div>
        <h4 className="mb-2 text-sm font-semibold text-neutral-800">Galeri Produk</h4>
        <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {galleryImages.map((img) => (
            <div key={img.id} className="space-y-1.5">
              <div className="group relative aspect-square overflow-hidden rounded-md border border-neutral-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.imageUrl} alt="Foto galeri" className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => setImageToDelete(img)}
                  disabled={isDeleting && imageToDelete?.id === img.id}
                  aria-label="Hapus foto"
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-red-500 opacity-0 transition-opacity group-hover:opacity-100 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <GalleryPairingEditor
                imageId={img.id}
                currentProductId={productId}
                initialHasPairs={Boolean(img.hasPairs)}
                onCountChange={handlePairCountChange}
              />
            </div>
          ))}
        </div>
        <input
          type="file"
          accept="image/*"
          disabled={uploadingKey === "gallery"}
          onChange={(e) => handleUploadGallery(e.target.files?.[0] ?? null)}
          className="w-full text-xs text-neutral-500"
        />
        {uploadingKey === "gallery" && (
          <p className="mt-1 text-xs text-amber-600 font-medium">Sedang mengunggah foto galeri ke server...</p>
        )}
      </div>

      {uniqueColors.length > 0 && (
        <div>
          <h4 className="mb-2 text-sm font-semibold text-neutral-800">Foto Utama per Warna</h4>
          <p className="mb-2 text-xs text-neutral-500">
            Foto ini yang berubah saat user memilih warna di halaman detail produk.
          </p>
          <div className="space-y-2">
            {uniqueColors.map((warna) => {
              const existing = colorImage(warna);
              return (
                <div key={warna} className="space-y-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3">
                  <div className="flex items-center gap-3">
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md border border-neutral-200 bg-white">
                      {existing ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={existing.imageUrl} alt={warna} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] text-neutral-400">
                          Belum ada
                        </div>
                      )}
                    </div>
                    <div className="flex-1">
                      <p className="mb-1 text-xs font-semibold text-neutral-800">{warna}</p>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingKey === warna}
                        onChange={(e) => handleUploadColorPhoto(warna, e.target.files?.[0] ?? null)}
                        className="w-full text-xs text-neutral-500"
                      />
                      {uploadingKey === warna && (
                        <p className="mt-1 text-xs text-amber-600 font-medium">Sedang mengunggah foto warna {warna} ke server...</p>
                      )}
                    </div>
                    {existing && (
                      <button
                        type="button"
                        onClick={() => setImageToDelete(existing)}
                        disabled={isDeleting && imageToDelete?.id === existing.id}
                        aria-label={`Hapus foto warna ${warna}`}
                        className="rounded-md border border-red-200 p-1.5 text-red-500 hover:bg-white disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {existing && (
                    <GalleryPairingEditor
                      imageId={existing.id}
                      currentProductId={productId}
                      initialHasPairs={Boolean(existing.hasPairs)}
                      onCountChange={handlePairCountChange}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Dialog Konfirmasi Hapus Foto */}
      <ConfirmDialog
        open={Boolean(imageToDelete)}
        onClose={() => {
          if (!isDeleting) setImageToDelete(null);
        }}
        title="Hapus Foto Produk"
        description={
          imageToDelete ? (
            <div className="space-y-2">
              <p>Apakah Anda yakin ingin menghapus foto ini dari produk?</p>
              <div className="rounded-lg bg-neutral-50 p-2.5 text-xs text-neutral-600 border border-neutral-100 flex items-center gap-3">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded border border-neutral-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imageToDelete.imageUrl} alt="Foto produk" className="h-full w-full object-cover" />
                </div>
                <div>
                  <p className="font-semibold text-neutral-800">
                    {imageToDelete.warna ? `Foto Utama Warna: ${imageToDelete.warna}` : "Foto Galeri Produk"}
                  </p>
                  <p className="text-neutral-500">Foto akan dihapus dari server.</p>
                </div>
              </div>
              <p className="text-xs text-red-600">
                Tindakan ini permanen dan tidak dapat dibatalkan.
              </p>
            </div>
          ) : ""
        }
        confirmLabel="Ya, Hapus"
        cancelLabel="Batal"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmRemoveImage}
      />
    </div>
  );
}
