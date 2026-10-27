"use client";

import { useEffect, useRef, useState } from "react";
import { isCancel, isAxiosError } from "axios";
import { Check, Loader2, RefreshCw, Search, X } from "lucide-react";
import { DataTable } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { RowActions } from "@/components/shared/RowActions";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Pagination } from "@/components/ui/Pagination";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  unbanRequestService,
  UnbanRequest,
  UnbanRequestListMeta,
  UnbanRequestStatus,
} from "@/services/unbanRequestService";
import { useToastStore } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { formatDate } from "@/utils/formatDate";
import { cn } from "@/utils/cn";

const STATUS_LABEL: Record<UnbanRequestStatus, string> = {
  menunggu: "Menunggu",
  disetujui: "Disetujui",
  ditolak: "Ditolak",
};

const STATUS_COLOR: Record<UnbanRequestStatus, string> = {
  menunggu: "bg-amber-50 text-amber-700",
  disetujui: "bg-emerald-50 text-emerald-700",
  ditolak: "bg-red-50 text-red-600",
};

// UPDATE 09 — Search, filter status, pagination.
const PAGE_SIZE = 10;
const SEARCH_MAX_LENGTH = 100; // sama dengan batas validator backend
const SEARCH_DEBOUNCE_MS = 400;

/**
 * View Admin — Permohonan Unban. Menampilkan riwayat pengajuan pembukaan blokir akun dari user
 * yang dibanned, lengkap dengan tombol Setujui/Tolak untuk permohonan "Menunggu".
 *
 * UPDATE 09: pencarian nama/username & email (server-side, debounce), filter status, pagination,
 * dan hapus permohonan (hanya yang sudah diproses) dengan dialog konfirmasi. Menghapus hanya
 * menghapus baris permohonan — akun pengguna dan transaksi tidak terpengaruh.
 */
export function UnbanRequestManagementView() {
  // `searchInput` = isi kotak (langsung). `criteria` = query yang benar-benar dikirim: search
  // di-debounce, lalu search/status/page diubah dalam SATU pembaruan state, sehingga perubahan
  // kata kunci atau status dari halaman > 1 hanya memicu satu request (selalu kembali ke halaman 1).
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput.trim(), SEARCH_DEBOUNCE_MS);
  const [criteria, setCriteria] = useState<{ search: string; status: UnbanRequestStatus | ""; page: number }>({
    search: "",
    status: "",
    page: 1,
  });
  const [reloadKey, setReloadKey] = useState(0);

  const [requests, setRequests] = useState<UnbanRequest[]>([]);
  const [meta, setMeta] = useState<UnbanRequestListMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<UnbanRequest | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteLock = useRef(false); // pencegah submit ganda yang tidak menunggu render ulang
  const showToast = useToastStore((s) => s.showToast);

  useEffect(() => {
    setCriteria((prev) => (prev.search === debouncedSearch ? prev : { ...prev, search: debouncedSearch, page: 1 }));
  }, [debouncedSearch]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setLoadError(null);

    unbanRequestService
      .getRequests({
        search: criteria.search,
        status: criteria.status || undefined,
        page: criteria.page,
        limit: PAGE_SIZE,
        signal: controller.signal,
      })
      .then(({ items, meta: nextMeta }) => {
        if (controller.signal.aborted) return; // respons usang dari query sebelumnya diabaikan
        setRequests(items);
        setMeta(nextMeta);
        setIsLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || isCancel(err)) return;
        const message = getApiErrorMessage(err, "Gagal memuat permohonan unban");
        setRequests([]);
        setMeta(null);
        setLoadError(message);
        setIsLoading(false);
        showToast(message, "error");
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [criteria, reloadKey]);

  // Halaman yang diminta melewati jumlah halaman sebenarnya (mis. baris terakhir halaman dihapus) -> mundur.
  useEffect(() => {
    if (meta && meta.total > 0 && criteria.page > meta.totalPages) {
      setCriteria((prev) => ({ ...prev, page: meta.totalPages }));
    }
  }, [meta, criteria.page]);

  function reloadRequests() {
    setReloadKey((k) => k + 1);
  }

  function clearSearch() {
    setSearchInput("");
    setCriteria((prev) => (prev.search === "" ? prev : { ...prev, search: "", page: 1 }));
  }

  async function handleApprove(request: UnbanRequest) {
    setProcessingId(request.id);
    try {
      await unbanRequestService.approve(request.id);
      showToast(`Permohonan ${request.namaUser ?? "user"} disetujui, akun kembali aktif`);
      reloadRequests(); // muat ulang dengan search/filter/halaman aktif (baris bisa keluar dari filter status)
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal menyetujui permohonan"), "error");
    } finally {
      setProcessingId(null);
    }
  }

  async function handleReject(request: UnbanRequest) {
    setProcessingId(request.id);
    try {
      await unbanRequestService.reject(request.id);
      showToast(`Permohonan ${request.namaUser ?? "user"} ditolak`);
      reloadRequests();
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal menolak permohonan"), "error");
    } finally {
      setProcessingId(null);
    }
  }

  function openDelete(request: UnbanRequest) {
    setDeleteError(null);
    setDeleteTarget(request);
  }

  function closeDelete() {
    if (isDeleting) return;
    setDeleteTarget(null);
    setDeleteError(null);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleteLock.current) return;
    deleteLock.current = true;
    setIsDeleting(true);
    setDeleteError(null);
    const target = deleteTarget;
    try {
      await unbanRequestService.remove(target.id);
      showToast(`Permohonan unban ${target.namaUser ?? "user"} berhasil dihapus`);
      setDeleteTarget(null);
      reloadRequests();
    } catch (err) {
      // Gagal: data di tabel TIDAK diubah; dialog tetap terbuka supaya bisa dicoba lagi atau dibatalkan.
      const message = getApiErrorMessage(err, "Gagal menghapus permohonan");
      setDeleteError(message);
      showToast(message, "error");
      // 404 = permohonan sudah tidak ada (mis. dihapus admin lain) -> sinkronkan daftar.
      if (isAxiosError(err) && err.response?.status === 404) reloadRequests();
    } finally {
      deleteLock.current = false;
      setIsDeleting(false);
    }
  }

  const hasSearch = criteria.search !== "";
  const hasFilter = hasSearch || criteria.status !== "";
  const showTable = !loadError && requests.length > 0;
  const rangeStart = meta && meta.total > 0 ? (meta.page - 1) * meta.limit + 1 : 0;
  const rangeEnd = meta ? Math.min(meta.page * meta.limit, meta.total) : 0;

  return (
    <div className="p-6">
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-end">
          <div className="relative w-full max-w-sm">
            <label htmlFor="unban-search" className="mb-1 block text-xs font-medium text-neutral-500">
              Cari permohonan
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                id="unban-search"
                type="text"
                value={searchInput}
                maxLength={SEARCH_MAX_LENGTH}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && searchInput) clearSearch();
                }}
                placeholder="Cari nama/username atau email..."
                autoComplete="off"
                className="w-full rounded-md border border-neutral-200 py-2 pl-9 pr-9 text-sm outline-none focus:border-neutral-900"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Bersihkan pencarian"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="unban-status" className="mb-1 block text-xs font-medium text-neutral-500">
              Status
            </label>
            <select
              id="unban-status"
              value={criteria.status}
              onChange={(e) =>
                setCriteria((prev) => ({ ...prev, status: e.target.value as UnbanRequestStatus | "", page: 1 }))
              }
              className="w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-sm outline-none focus:border-neutral-900 sm:w-44"
            >
              <option value="">Semua Status</option>
              <option value="menunggu">Menunggu</option>
              <option value="disetujui">Disetujui</option>
              <option value="ditolak">Ditolak</option>
            </select>
          </div>
        </div>

        <p className="flex shrink-0 items-center gap-2 text-sm text-neutral-500" role="status" aria-live="polite">
          {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          {isLoading
            ? "Memuat..."
            : loadError
              ? ""
              : meta && meta.total > 0
                ? `Menampilkan ${rangeStart}–${rangeEnd} dari ${meta.total} permohonan${hasSearch ? ` untuk "${criteria.search}"` : ""}`
                : ""}
        </p>
      </div>

      {loadError && !isLoading && (
        <div role="alert" className="rounded-xl border border-red-100 bg-red-50 px-5 py-8 text-center">
          <p className="text-sm font-semibold text-red-700">{loadError}</p>
          <button
            type="button"
            onClick={reloadRequests}
            className="mt-4 inline-flex items-center gap-2 rounded-full border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Coba lagi
          </button>
        </div>
      )}

      {!loadError && !isLoading && requests.length === 0 && (
        <div className="rounded-xl border border-neutral-100 bg-white">
          <EmptyState
            title={hasFilter ? "Permohonan tidak ditemukan" : "Belum ada permohonan unban"}
            description={
              hasSearch
                ? `Tidak ada permohonan dengan nama/username atau email yang cocok dengan "${criteria.search}"${criteria.status ? ` berstatus ${STATUS_LABEL[criteria.status]}` : ""}.`
                : criteria.status
                  ? `Tidak ada permohonan berstatus ${STATUS_LABEL[criteria.status]}.`
                  : undefined
            }
            action={
              hasFilter ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    setCriteria({ search: "", status: "", page: 1 });
                  }}
                  className="rounded-full border border-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50"
                >
                  Reset pencarian & filter
                </button>
              ) : undefined
            }
          />
        </div>
      )}

      {!loadError && isLoading && requests.length === 0 && (
        <div className="rounded-xl border border-neutral-100 bg-white">
          <EmptyState title="Memuat..." />
        </div>
      )}

      {showTable && (
        <div className={cn("transition-opacity", isLoading && "pointer-events-none opacity-60")} aria-busy={isLoading}>
          <DataTable
            rowKey={(r) => r.id}
            data={requests}
            emptyTitle="Belum ada permohonan unban"
            columns={[
              { key: "nama", header: "Nama User", render: (r) => r.namaUser ?? "-" },
              { key: "email", header: "Email", render: (r) => r.email ?? "-" },
              { key: "tanggal", header: "Tanggal Permohonan", render: (r) => formatDate(r.createdAt) },
              {
                key: "alasanBanned",
                header: "Alasan Banned",
                render: (r) => <span className="line-clamp-2 max-w-xs">{r.bannedReason ?? "-"}</span>,
              },
              {
                key: "alasanUnban",
                header: "Alasan Permohonan Unban",
                render: (r) => <span className="line-clamp-2 max-w-xs">{r.requestReason}</span>,
              },
              {
                key: "status",
                header: "Status Permohonan",
                render: (r) => (
                  <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", STATUS_COLOR[r.status])}>
                    {STATUS_LABEL[r.status]}
                  </span>
                ),
              },
              {
                key: "aksi",
                header: "Aksi",
                render: (r) =>
                  r.status !== "menunggu" ? (
                    // Sudah diproses: boleh dihapus dari daftar (permohonan "menunggu" harus diproses dulu).
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-neutral-400">Sudah diproses</span>
                      <RowActions onDelete={() => openDelete(r)} disabled={isDeleting} />
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleApprove(r)}
                        disabled={processingId === r.id}
                        className="flex items-center gap-1.5 rounded-md border border-emerald-200 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" /> Setujui
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReject(r)}
                        disabled={processingId === r.id}
                        className="flex items-center gap-1.5 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" /> Tolak
                      </button>
                    </div>
                  ),
              },
            ]}
          />
        </div>
      )}

      {meta && !loadError && (
        <Pagination
          currentPage={criteria.page}
          totalPages={meta.totalPages}
          onPageChange={(page) => setCriteria((prev) => ({ ...prev, page }))}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={closeDelete}
        onConfirm={handleConfirmDelete}
        isLoading={isDeleting}
        title="Hapus Permohonan Unban"
        confirmLabel="Ya, Hapus"
        description={
          deleteTarget ? (
            <div className="space-y-3">
              <p>Apakah Anda yakin ingin menghapus permohonan unban berikut dari daftar?</p>
              <dl className="space-y-1 rounded-lg border border-neutral-100 bg-neutral-50 p-3 text-xs">
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 text-neutral-500">Nama</dt>
                  <dd className="font-semibold text-neutral-800">{deleteTarget.namaUser ?? "-"}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 text-neutral-500">Email</dt>
                  <dd className="break-all text-neutral-800">{deleteTarget.email ?? "-"}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 text-neutral-500">Tanggal</dt>
                  <dd className="text-neutral-800">{formatDate(deleteTarget.createdAt)}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 text-neutral-500">Status</dt>
                  <dd className="text-neutral-800">{STATUS_LABEL[deleteTarget.status]}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 text-neutral-500">Alasan</dt>
                  <dd className="text-neutral-800">{deleteTarget.requestReason}</dd>
                </div>
              </dl>
              <p className="text-xs text-neutral-500">
                Hanya data permohonan ini yang dihapus. Akun pengguna dan data transaksinya tidak terpengaruh.
                Tindakan ini tidak dapat dibatalkan.
              </p>
              {deleteError && (
                <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">
                  {deleteError}
                </p>
              )}
            </div>
          ) : (
            ""
          )
        }
      />
    </div>
  );
}
