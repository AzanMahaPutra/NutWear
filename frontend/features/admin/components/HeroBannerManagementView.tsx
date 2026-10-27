"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { SortableDataTable } from "@/components/shared/SortableDataTable";
import { RowActions } from "@/components/shared/RowActions";
import { StatusToggle } from "@/components/shared/StatusToggle";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HeroBannerForm } from "@/features/admin/components/HeroBannerForm";
import { useAdminHeroBannerStore } from "@/stores/adminHeroBannerStore";
import { useToastStore } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { HeroBanner } from "@/services/heroBannerService";
import { cn } from "@/utils/cn";

const LINK_TYPE_LABEL: Record<HeroBanner["link"]["type"], string> = {
  none: "Tidak ada",
  product: "Produk",
  category: "Kategori",
  custom: "Link Lain",
};

export function HeroBannerManagementView() {
  const heroBanners = useAdminHeroBannerStore((s) => s.heroBanners);
  const isLoading = useAdminHeroBannerStore((s) => s.isLoading);
  const fetchHeroBanners = useAdminHeroBannerStore((s) => s.fetchHeroBanners);
  const deleteHeroBanner = useAdminHeroBannerStore((s) => s.deleteHeroBanner);
  const toggleActive = useAdminHeroBannerStore((s) => s.toggleActive);
  const reorderHeroBanners = useAdminHeroBannerStore((s) => s.reorderHeroBanners);
  const isReordering = useAdminHeroBannerStore((s) => s.isReordering);
  const showToast = useToastStore((s) => s.showToast);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<HeroBanner | undefined>(undefined);

  // State konfirmasi Hapus Hero Banner & Update Status (Aktif/Nonaktif)
  const [heroBannerToDelete, setHeroBannerToDelete] = useState<HeroBanner | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [heroBannerToToggle, setHeroBannerToToggle] = useState<HeroBanner | null>(null);
  const [isToggling, setIsToggling] = useState(false);

  useEffect(() => {
    fetchHeroBanners();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleConfirmDelete() {
    if (!heroBannerToDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteHeroBanner(heroBannerToDelete.id);
      showToast("Hero banner berhasil dihapus");
      setHeroBannerToDelete(null);
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal menghapus hero banner"), "error");
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleConfirmToggle() {
    if (!heroBannerToToggle || isToggling) return;
    setIsToggling(true);
    try {
      await toggleActive(heroBannerToToggle.id, heroBannerToToggle.isActive);
      showToast(
        heroBannerToToggle.isActive
          ? `Hero banner "${heroBannerToToggle.title || "Hero Banner"}" berhasil dinonaktifkan`
          : `Hero banner "${heroBannerToToggle.title || "Hero Banner"}" berhasil diaktifkan`
      );
      setHeroBannerToToggle(null);
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal memperbarui status hero banner"), "error");
    } finally {
      setIsToggling(false);
    }
  }

  // Dipanggil sekali per drag & drop selesai (bukan tiap gerakan). Optimistic update
  // + rollback saat gagal ditangani store; di sini cukup umpan balik ke admin.
  async function handleReorder(orderedIds: string[]) {
    try {
      await reorderHeroBanners(orderedIds);
      showToast("Urutan hero banner disimpan");
    } catch (err) {
      showToast(getApiErrorMessage(err), "error");
    }
  }

  const sorted = [...heroBanners].sort((a, b) => a.sortOrder - b.sortOrder);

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
          <Plus className="h-4 w-4" /> Tambah Hero Banner
        </button>
      </div>

      <SortableDataTable
        rowKey={(b) => b.id}
        rowLabel={(b) => b.title || "Hero banner"}
        onReorder={handleReorder}
        isSaving={isReordering}
        data={sorted}
        emptyTitle={isLoading ? "Memuat..." : "Belum ada hero banner"}
        columns={[
          {
            key: "preview",
            header: "Preview",
            render: (b) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={b.imageUrl} alt={b.title ?? "Hero banner"} className="h-12 w-20 rounded-md object-cover" />
            ),
          },
          { key: "judul", header: "Judul", render: (b) => b.title || "-" },
          {
            key: "tujuan",
            header: "Link Tujuan",
            render: (b) => {
              const label = LINK_TYPE_LABEL[b.link.type];
              if (b.link.type === "product" && b.link.product) return `${label}: ${b.link.product.namaProduk}`;
              if (b.link.type === "category" && b.link.category) return `${label}: ${b.link.category.namaKategori}`;
              if (b.link.type === "custom" && b.link.customUrl) return `${label}: ${b.link.customUrl}`;
              return label;
            },
          },
          {
            key: "status",
            header: "Status",
            render: (b) => (
              <StatusToggle
                active={b.isActive}
                onToggle={() => setHeroBannerToToggle(b)}
                disabled={(isToggling && heroBannerToToggle?.id === b.id) || (isDeleting && heroBannerToDelete?.id === b.id)}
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
                onDelete={() => setHeroBannerToDelete(b)}
                disabled={(isDeleting && heroBannerToDelete?.id === b.id) || (isToggling && heroBannerToToggle?.id === b.id)}
              />
            ),
          },
        ]}
      />

      {/* Dialog Konfirmasi Hapus Hero Banner */}
      <ConfirmDialog
        open={Boolean(heroBannerToDelete)}
        onClose={() => {
          if (!isDeleting) setHeroBannerToDelete(null);
        }}
        title="Hapus Hero Banner"
        description={
          heroBannerToDelete ? (
            <div className="space-y-2">
              <p>Apakah Anda yakin ingin menghapus hero banner ini secara permanen?</p>
              <div className="rounded-lg bg-neutral-50 p-3 text-xs border border-neutral-100 flex items-center gap-3">
                <div className="flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded bg-neutral-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={heroBannerToDelete.imageUrl}
                    alt={heroBannerToDelete.title ?? "Hero banner"}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="space-y-0.5">
                  <p className="font-semibold text-neutral-850 text-sm">
                    {heroBannerToDelete.title || "Hero Banner (Tanpa Judul)"}
                  </p>
                  <p className="text-neutral-500">Tipe Link: {LINK_TYPE_LABEL[heroBannerToDelete.link.type]}</p>
                </div>
              </div>
              <p className="text-xs text-red-600">
                Hero banner ini akan dihapus dari slider utama beranda dan tidak dapat dipulihkan.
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

      {/* Dialog Konfirmasi Update Status Hero Banner */}
      <ConfirmDialog
        open={Boolean(heroBannerToToggle)}
        onClose={() => {
          if (!isToggling) setHeroBannerToToggle(null);
        }}
        title={heroBannerToToggle?.isActive ? "Nonaktifkan Hero Banner" : "Aktifkan Hero Banner"}
        description={
          heroBannerToToggle ? (
            <div className="space-y-2">
              <p>
                Konfirmasi perubahan status untuk hero banner <strong>&ldquo;{heroBannerToToggle.title || "Hero Banner"}&rdquo;</strong>:
              </p>
              <div className="rounded-lg bg-neutral-50 p-3 text-xs border border-neutral-100 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-neutral-500">Status saat ini:</span>
                  <span
                    className={cn(
                      "font-semibold rounded px-1.5 py-0.5",
                      heroBannerToToggle.isActive ? "bg-emerald-100 text-emerald-800" : "bg-neutral-200 text-neutral-700"
                    )}
                  >
                    {heroBannerToToggle.isActive ? "Aktif" : "Nonaktif"}
                  </span>
                  <span className="text-neutral-400">&rarr;</span>
                  <span
                    className={cn(
                      "font-semibold rounded px-1.5 py-0.5",
                      !heroBannerToToggle.isActive ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                    )}
                  >
                    {!heroBannerToToggle.isActive ? "Aktif" : "Nonaktif"}
                  </span>
                </div>
                <p className="text-neutral-600 pt-0.5">
                  {heroBannerToToggle.isActive
                    ? "Hero banner akan disembunyikan dari slider beranda dan tidak akan dilihat oleh pengunjung."
                    : "Hero banner akan ditampilkan kepada pengunjung di slider utama beranda."}
                </p>
              </div>
            </div>
          ) : ""
        }
        confirmLabel={heroBannerToToggle?.isActive ? "Ya, Nonaktifkan" : "Ya, Aktifkan"}
        cancelLabel="Batal"
        variant={heroBannerToToggle?.isActive ? "danger" : "default"}
        isLoading={isToggling}
        onConfirm={handleConfirmToggle}
      />

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "Edit Hero Banner" : "Tambah Hero Banner"}
        size="xl"
      >
        <HeroBannerForm key={editing ? `edit-${editing.id}` : "create"} initialData={editing} onSuccess={() => setFormOpen(false)} />
      </Modal>
    </div>
  );
}
