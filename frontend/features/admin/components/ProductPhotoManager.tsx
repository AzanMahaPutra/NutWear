"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Announcements,
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Check, ChevronLeft, ChevronRight, GripVertical, RotateCcw, Trash2 } from "lucide-react";
import { Product, ProductImage } from "@/types/product";
import { productService } from "@/services/productService";
import { useToastStore } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { GalleryPairingEditor } from "@/features/admin/components/GalleryPairingEditor";
import { applyGalleryOrder, isGalleryOrderChanged, moveId } from "@/utils/galleryOrder";
import { cn } from "@/utils/cn";

interface ProductPhotoManagerProps {
  productId: string;
  variants: Product["variants"];
  initialImages: ProductImage[];
  onImagesChange?: (images: ProductImage[]) => void;
  /**
   * Urutan galeri yang sedang diubah admin (daftar id, null = tidak ada perubahan). Dikontrol oleh
   * form induk supaya urutan ikut tersimpan saat produk disimpan. Kalau tidak diberikan, komponen
   * menyimpannya sendiri (tanpa persist).
   */
  galleryOrder?: string[] | null;
  onGalleryOrderChange?: (order: string[] | null) => void;
  /** true selama form sedang menyimpan: drag & tombol urutan dikunci. */
  reorderDisabled?: boolean;
}

interface SortableGalleryItemProps {
  image: ProductImage;
  index: number;
  total: number;
  productId: string;
  disabled: boolean;
  deleteDisabled: boolean;
  onRequestDelete: (image: ProductImage) => void;
  onMove: (from: number, to: number) => void;
  onPairCountChange: (imageId: string, count: number) => void;
}

/** Satu foto galeri yang bisa diurutkan. Hanya handle (⋮⋮) yang men-drag, tombol lain tetap aman diklik. */
function SortableGalleryItem({
  image,
  index,
  total,
  productId,
  disabled,
  deleteDisabled,
  onRequestDelete,
  onMove,
  onPairCountChange,
}: SortableGalleryItemProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: image.id,
    disabled,
  });
  const position = index + 1;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-gallery-item={image.id}
      className={cn("space-y-1.5", isDragging && "relative z-10 opacity-90 drop-shadow-lg")}
    >
      <div className="group relative aspect-square overflow-hidden rounded-md border border-neutral-200">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image.imageUrl} alt="Foto galeri" draggable={false} className="h-full w-full object-cover" />
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          disabled={disabled}
          aria-roledescription="item yang dapat diurutkan"
          aria-label={`Ubah urutan foto galeri posisi ${position} dari ${total}`}
          style={{ touchAction: "none" }}
          className={cn(
            "absolute left-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-neutral-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-neutral-900",
            disabled ? "cursor-not-allowed opacity-50" : "cursor-grab hover:text-neutral-900 active:cursor-grabbing"
          )}
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>
        <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-neutral-900/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
          {position}
        </span>
        <button
          type="button"
          onClick={() => onRequestDelete(image)}
          disabled={deleteDisabled}
          aria-label="Hapus foto"
          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-red-500 opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      {/* Kontrol alternatif (keyboard / tanpa drag): geser satu posisi. */}
      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => onMove(index, index - 1)}
          disabled={disabled || index === 0}
          aria-label={`Pindahkan foto posisi ${position} ke posisi sebelumnya`}
          className="rounded-md border border-neutral-200 p-1 text-neutral-600 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <span className="text-[11px] text-neutral-500">
          {position} / {total}
        </span>
        <button
          type="button"
          onClick={() => onMove(index, index + 1)}
          disabled={disabled || index === total - 1}
          aria-label={`Pindahkan foto posisi ${position} ke posisi berikutnya`}
          className="rounded-md border border-neutral-200 p-1 text-neutral-600 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
      <GalleryPairingEditor
        imageId={image.id}
        currentProductId={productId}
        initialHasPairs={Boolean(image.hasPairs)}
        onCountChange={onPairCountChange}
      />
    </div>
  );
}

/**
 * Manajemen foto produk (Phase 2 — tiga peran foto terpisah):
 * - Galeri Produk (warna = null) — foto pelengkap: upload banyak foto, hapus, urutkan. TIDAK PERNAH jadi
 *   cover (tidak ada badge/kontrol cover di sini, urutan pertama bukan cover).
 * - Foto per Warna — 1 foto per warna (diambil dari daftar warna varian).
 *   Upload ulang otomatis MENGGANTI foto lama (bukan menambah baris baru).
 *   Foto ini yang berubah saat user memilih warna di halaman detail produk;
 *   foto warna lain & galeri umum tidak ikut berubah.
 * - Cover Produk — dipilih eksplisit admin lewat tombol "Jadikan Cover" pada salah satu Foto per Warna
 *   (single-select; memilih yang lain menggantikan yang lama). Disimpan lewat
 *   PATCH /products/:id/images/:imageId/cover (atomik di database); state diperbarui dari respons server,
 *   bukan optimistis, jadi kalau gagal tampilan tetap konsisten dengan server.
 * - Urutan galeri umum bisa diubah lewat drag & drop (@dnd-kit, mouse/sentuh/keyboard) atau tombol
 *   geser. Urutan disimpan di state form induk (`galleryOrder`) dan baru dikirim ke backend
 *   (PATCH /products/:id/images/reorder — hanya sort_order, tanpa upload ulang) saat produk disimpan.
 *   Foto per warna tidak ikut diurutkan.
 * - Pasangan Produk per foto (UPDATE 3) — setiap foto (galeri umum maupun foto
 *   utama per warna) bisa diatur pasangan produknya masing-masing lewat
 *   GalleryPairingEditor di bawah foto tsb.
 */
export function ProductPhotoManager({
  productId,
  variants,
  initialImages,
  onImagesChange,
  galleryOrder,
  onGalleryOrderChange,
  reorderDisabled = false,
}: ProductPhotoManagerProps) {
  const [images, setImages] = useState(initialImages);
  // Dipakai hanya bila form induk tidak mengontrol urutan (galleryOrder === undefined).
  const [localOrder, setLocalOrder] = useState<string[] | null>(null);
  const order = galleryOrder !== undefined ? galleryOrder : localOrder;
  const dndId = useId();
  const sensors = useSensors(
    // distance: klik biasa pada handle tidak dianggap drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  // Phase 2 — id foto warna yang sedang dijadikan cover (request berjalan); mengunci tombol cover lain.
  const [coverPendingId, setCoverPendingId] = useState<string | null>(null);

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
  const galleryImages = useMemo(() => applyGalleryOrder(images, order), [images, order]);
  const galleryIds = useMemo(() => galleryImages.map((img) => img.id), [galleryImages]);
  const isOrderDirty = isGalleryOrderChanged(images, order);
  const reorderLocked = reorderDisabled || uploadingKey !== null || isDeleting;
  const coverLocked = coverPendingId !== null || uploadingKey !== null || isDeleting;

  function commitOrder(next: string[]) {
    // Kembali persis ke urutan tersimpan -> bukan perubahan (tidak ada yang perlu disimpan).
    const value = isGalleryOrderChanged(images, next) ? next : null;
    if (galleryOrder === undefined) setLocalOrder(value);
    onGalleryOrderChange?.(value);
  }

  function handleMove(from: number, to: number) {
    if (reorderLocked) return;
    commitOrder(moveId(galleryIds, from, to));
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (reorderLocked || !over || active.id === over.id) return;
    const from = galleryIds.indexOf(String(active.id));
    const to = galleryIds.indexOf(String(over.id));
    if (from === -1 || to === -1) return;
    commitOrder(moveId(galleryIds, from, to));
  }

  const positionOf = (id: string | number | undefined) => galleryIds.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Foto galeri diangkat dari posisi ${positionOf(active.id)} dari ${galleryIds.length}.`,
    onDragOver: ({ over }) => (over ? `Foto berada di posisi ${positionOf(over.id)} dari ${galleryIds.length}.` : undefined),
    onDragEnd: ({ over }) =>
      over ? `Foto dijatuhkan di posisi ${positionOf(over.id)} dari ${galleryIds.length}.` : "Foto dijatuhkan, urutan tidak berubah.",
    onDragCancel: () => "Dibatalkan. Foto kembali ke posisi semula.",
  };
  const colorImage = (warna: string) => images.find((img) => img.warna === warna);

  /** Phase 2 — jadikan foto per warna sebagai Cover Produk. State diganti dari respons server (tanpa optimistic update). */
  async function handleSetCover(image: ProductImage) {
    if (coverLocked || image.isCover || !image.warna) return;
    setCoverPendingId(image.id);
    try {
      const serverImages = await productService.setCoverImage(productId, image.id);
      // Respons server = sumber kebenaran (cover lama otomatis tergantikan). hasPairs dibawa dari state
      // lokal bila server tidak mengirimnya, supaya ikon pasangan tidak hilang.
      const hadPairs = new Map(images.map((img) => [img.id, img.hasPairs]));
      const next = serverImages.map((img) => ({ ...img, hasPairs: img.hasPairs ?? hadPairs.get(img.id) ?? false }));
      setImages(next);
      onImagesChange?.(next);
      showToast(`Foto warna ${image.warna} dijadikan cover produk`);
    } catch (err) {
      // Tidak ada perubahan state lokal sebelumnya, jadi UI tetap menunjukkan cover yang benar di server.
      showToast(getApiErrorMessage(err, "Gagal menjadikan foto sebagai cover"), "error");
    } finally {
      setCoverPendingId(null);
    }
  }

  async function handleUploadGallery(file: File | null) {
    if (!file) return;
    setUploadingKey("gallery");
    const abortCtrl = new AbortController();
    uploadAbortRef.current = abortCtrl;
    try {
      // max + 1 (bukan jumlah foto): menghapus foto di tengah lalu mengunggah lagi tidak boleh
      // menghasilkan sort_order ganda yang membuat urutan tersimpan ambigu.
      const nextSortOrder = images.reduce((max, img) => (!img.warna ? Math.max(max, img.sortOrder + 1) : max), 0);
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
      // Upload ulang menimpa foto lama pada baris yang sama di server (id, isCover, pasangan tetap) —
      // jadi status cover & ikon pasangan dibawa dari foto yang diganti.
      const previous = images.find((img) => img.warna === warna);
      const merged: ProductImage = {
        ...image,
        isCover: image.isCover || Boolean(previous?.isCover),
        hasPairs: image.hasPairs || Boolean(previous?.hasPairs),
      };
      const next = [...images.filter((img) => img.warna !== warna), merged];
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
      // Flag cover ada di baris foto itu sendiri, jadi ikut hilang — tidak ada metadata cover yang tertinggal.
      showToast(
        imageToDelete.isCover
          ? "Foto cover dihapus. Pilih cover baru dari Foto per Warna (sementara tampilan memakai foto pengganti otomatis)."
          : "Foto berhasil dihapus"
      );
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
        <h4 className="mb-1 text-sm font-semibold text-neutral-800">Galeri Produk</h4>
        {galleryImages.length > 1 && (
          <p className="mb-2 text-xs text-neutral-500">
            Seret ikon pegangan pada foto atau pakai tombol panah untuk mengubah urutan. Galeri hanya foto pelengkap
            dan tidak menjadi cover produk.
          </p>
        )}
        {isOrderDirty && (
          <div
            role="status"
            data-testid="gallery-order-pending"
            className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
          >
            <span>
              Urutan galeri sudah diubah tetapi <strong>belum disimpan</strong>. Klik &quot;Simpan Perubahan&quot; atau
              &quot;Selesai&quot; untuk menyimpannya.
            </span>
            <button
              type="button"
              onClick={() => {
                if (galleryOrder === undefined) setLocalOrder(null);
                onGalleryOrderChange?.(null);
              }}
              disabled={reorderLocked}
              className="flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-1 font-semibold text-amber-900 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" /> Batalkan perubahan urutan
            </button>
          </div>
        )}
        <DndContext
          id={dndId}
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
          accessibility={{
            announcements,
            screenReaderInstructions: {
              draggable:
                "Tekan Spasi atau Enter untuk mengangkat foto. Gunakan tombol panah untuk memindahkan, Spasi atau Enter untuk menjatuhkan, Escape untuk membatalkan.",
            },
          }}
        >
          <SortableContext items={galleryIds} strategy={rectSortingStrategy}>
            <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {galleryImages.map((img, index) => (
                <SortableGalleryItem
                  key={img.id}
                  image={img}
                  index={index}
                  total={galleryImages.length}
                  productId={productId}
                  disabled={reorderLocked}
                  deleteDisabled={isDeleting && imageToDelete?.id === img.id}
                  onRequestDelete={setImageToDelete}
                  onMove={handleMove}
                  onPairCountChange={handlePairCountChange}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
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
          <h4 className="mb-2 text-sm font-semibold text-neutral-800">Foto per Warna</h4>
          <p className="mb-2 text-xs text-neutral-500">
            Foto ini yang berubah saat user memilih warna di halaman detail produk. Pilih satu foto sebagai{" "}
            <strong>Cover Produk</strong> (tampil di kartu produk &amp; foto utama awal). Foto galeri tidak bisa dijadikan
            cover.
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
                    {existing &&
                      (existing.isCover ? (
                        <span
                          data-testid={`cover-badge-${existing.id}`}
                          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-neutral-900 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          <Check className="h-3 w-3" /> Cover Produk
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSetCover(existing)}
                          disabled={coverLocked}
                          aria-label={`Jadikan foto warna ${warna} sebagai cover produk`}
                          className="shrink-0 rounded-full border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-neutral-800 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {coverPendingId === existing.id ? "Menyimpan..." : "Jadikan Cover"}
                        </button>
                      ))}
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
