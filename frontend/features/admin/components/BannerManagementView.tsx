"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { SortableDataTable } from "@/components/shared/SortableDataTable";
import { RowActions } from "@/components/shared/RowActions";
import { StatusToggle } from "@/components/shared/StatusToggle";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { BannerForm } from "@/features/admin/components/BannerForm";
import { useAdminBannerStore } from "@/stores/adminBannerStore";
import { useToastStore } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { Banner } from "@/services/bannerService";
import { formatCurrency } from "@/utils/formatCurrency";
import { cn } from "@/utils/cn";

export function BannerManagementView() {
  const banners = useAdminBannerStore((s) => s.banners);
  const isLoading = useAdminBannerStore((s) => s.isLoading);
  const fetchBanners = useAdminBannerStore((s) => s.fetchBanners);
  const deleteBanner = useAdminBannerStore((s) => s.deleteBanner);
  const toggleActive = useAdminBannerStore((s) => s.toggleActive);
  const reorderBanners = useAdminBannerStore((s) => s.reorderBanners);
  const isReordering = useAdminBannerStore((s) => s.isReordering);
  const showToast = useToastStore((s) => s.showToast);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Banner | undefined>(undefined);

  // State konfirmasi Hapus Banner & Update Status (Aktif/Nonaktif)
  const [bannerToDelete, setBannerToDelete] = useState<Banner | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [bannerToToggle, setBannerToToggle] = useState<Banner | null>(null);
  const [isToggling, setIsToggling] = useState(false);

  useEffect(() => {
    fetchBanners();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleConfirmDelete() {
    if (!bannerToDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteBanner(bannerToDelete.id);
      showToast("Banner berhasil dihapus");
      setBannerToDelete(null);
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal menghapus banner"), "error");
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleConfirmToggle() {
    if (!bannerToToggle || isToggling) return;
    setIsToggling(true);
    try {
      await toggleActive(bannerToToggle.id, bannerToToggle.isActive);
      showToast(
        bannerToToggle.isActive
          ? `Banner "${bannerToToggle.title.text}" berhasil dinonaktifkan`
          : `Banner "${bannerToToggle.title.text}" berhasil diaktifkan`
      );
      setBannerToToggle(null);
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal memperbarui status banner"), "error");
    } finally {
      setIsToggling(false);
    }
  }

  // Dipanggil sekali per drag & drop selesai (bukan tiap gerakan). Optimistic update
  // + rollback saat gagal ditangani store; di sini cukup umpan balik ke admin.
  async function handleReorder(orderedIds: string[]) {
    try {
      await reorderBanners(orderedIds);
      showToast("Urutan banner disimpan");
    } catch (err) {
      showToast(getApiErrorMessage(err), "error");
    }
  }

  const sorted = [...banners].sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className="p-6">
      <div className="mb-4 flex items-center justify-between gap-4">
        <p className="text-sm text-neutral-500">
          Tahan ikon <span aria-hidden="true">⋮⋮</span> di kiri lalu geser untuk mengatur urutan. Urutan tersimpan otomatis.
        </p>
        <button
          type="button"
          onClick={() => {
            setEditing(undefined);
            setFormOpen(true);
          }}
          className="flex items-center gap-2 rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-semibold text-white"
        >
          <Plus className="h-4 w-4" /> Tambah Banner
        </button>
      </div>

      <SortableDataTable
        rowKey={(b) => b.id}
        rowLabel={(b) => b.title.text}
        onReorder={handleReorder}
        isSaving={isReordering}
        data={sorted}
        emptyTitle={isLoading ? "Memuat..." : "Belum ada banner"}
        columns={[
          {
            key: "preview",
            header: "Preview",
            render: (b) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={b.backgroundImageUrl} alt={b.title.text} className="h-12 w-20 rounded-md object-cover" />
            ),
          },
          { key: "judul", header: "Judul", render: (b) => b.title.text },
          { key: "harga", header: "Harga Normal", render: (b) => formatCurrency(b.priceNormal.value) },
          {
            key: "status",
            header: "Status",
            render: (b) => (
              <StatusToggle
                active={b.isActive}
                onToggle={() => setBannerToToggle(b)}
                disabled={(isToggling && bannerToToggle?.id === b.id) || (isDeleting && bannerToDelete?.id === b.id)}
              />
            ),
          },
          {
            key: "aksi",
            header: "Aksi",
            render: (b) => (
              <RowActions
                onEdit={() => {
                  setEditing(b);
                  setFormOpen(true);
                }}
                onDelete={() => setBannerToDelete(b)}
                disabled={(isDeleting && bannerToDelete?.id === b.id) || (isToggling && bannerToToggle?.id === b.id)}
              />
            ),
          },
        ]}
      />

      {/* Dialog Konfirmasi Hapus Banner */}
      <ConfirmDialog
        open={Boolean(bannerToDelete)}
        onClose={() => {
          if (!isDeleting) setBannerToDelete(null);
        }}
        title="Hapus Banner"
        description={
          bannerToDelete ? (
            <div className="space-y-2">
              <p>Apakah Anda yakin ingin menghapus banner promo ini secara permanen?</p>
              <div className="rounded-lg bg-neutral-50 p-3 text-xs border border-neutral-100 flex items-center gap-3">
                <div className="flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded bg-neutral-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={bannerToDelete.backgroundImageUrl}
                    alt={bannerToDelete.title.text}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="space-y-0.5">
                  <p className="font-semibold text-neutral-850 text-sm">{bannerToDelete.title.text}</p>
                  <p className="text-neutral-500">Harga: {formatCurrency(bannerToDelete.priceNormal.value)}</p>
                </div>
              </div>
              <p className="text-xs text-red-600">
                Banner ini akan dihapus dari sistem dan tidak dapat dipulihkan.
              </p>
            </div>
          ) : ""
        }
        confirmLabel="Ya, Hapus"
        cancelLabel="Batal"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
      />

      {/* Dialog Konfirmasi Update Status Banner */}
      <ConfirmDialog
        open={Boolean(bannerToToggle)}
        onClose={() => {
          if (!isToggling) setBannerToToggle(null);
        }}
        title={bannerToToggle?.isActive ? "Nonaktifkan Banner" : "Aktifkan Banner"}
        description={
          bannerToToggle ? (
            <div className="space-y-2">
              <p>
                Konfirmasi perubahan status untuk banner <strong>&ldquo;{bannerToToggle.title.text}&rdquo;</strong>:
              </p>
              <div className="rounded-lg bg-neutral-50 p-3 text-xs border border-neutral-100 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-neutral-500">Status saat ini:</span>
                  <span
                    className={cn(
                      "font-semibold rounded px-1.5 py-0.5",
                      bannerToToggle.isActive ? "bg-emerald-100 text-emerald-800" : "bg-neutral-200 text-neutral-700"
                    )}
                  >
                    {bannerToToggle.isActive ? "Aktif" : "Nonaktif"}
                  </span>
                  <span className="text-neutral-400">&rarr;</span>
                  <span
                    className={cn(
                      "font-semibold rounded px-1.5 py-0.5",
                      !bannerToToggle.isActive ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                    )}
                  >
                    {!bannerToToggle.isActive ? "Aktif" : "Nonaktif"}
                  </span>
                </div>
                <p className="text-neutral-600 pt-0.5">
                  {bannerToToggle.isActive
                    ? "Banner akan disembunyikan dari halaman promo dan tidak dapat dilihat oleh pelanggan."
                    : "Banner akan ditampilkan kepada pelanggan di halaman promo."}
                </p>
              </div>
            </div>
          ) : ""
        }
        confirmLabel={bannerToToggle?.isActive ? "Ya, Nonaktifkan" : "Ya, Aktifkan"}
        cancelLabel="Batal"
        variant={bannerToToggle?.isActive ? "danger" : "default"}
        isLoading={isToggling}
        onConfirm={handleConfirmToggle}
      />

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? "Edit Banner" : "Tambah Banner"} size="2xl">
        <BannerForm key={editing ? `edit-${editing.id}` : "create"} initialData={editing} onSuccess={() => setFormOpen(false)} />
      </Modal>
    </div>
  );
}
