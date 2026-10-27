"use client";

import { useEffect, useState } from "react";
import { isCancel } from "axios";
import { Ban, Loader2, RefreshCw, Search, X } from "lucide-react";
import { DataTable } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { userService, AdminCustomer, CustomerListMeta } from "@/services/userService";
import { useToastStore } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { formatDate } from "@/utils/formatDate";
import { cn } from "@/utils/cn";

// UPDATE — Banned User: badge status akun di tabel Manajemen User.
const STATUS_LABEL: Record<AdminCustomer["status"], string> = {
  aktif: "Aktif",
  banned: "Banned",
};

const STATUS_COLOR: Record<AdminCustomer["status"], string> = {
  aktif: "bg-emerald-50 text-emerald-700",
  banned: "bg-red-50 text-red-600",
};

// Contoh alasan banned yang bisa dipilih cepat oleh Admin (opsional, Admin tetap
// bisa mengetik alasan lain sendiri di textarea).
const REASON_SUGGESTIONS = [
  "Spam Review",
  "Menggunakan kata-kata tidak pantas",
  "Penipuan",
  "Melanggar aturan website",
  "Penyalahgunaan sistem",
];

// UPDATE 08 — Pencarian & pagination.
const PAGE_SIZE = 10;
const SEARCH_MAX_LENGTH = 100; // sama dengan batas validator backend
const SEARCH_DEBOUNCE_MS = 400;

/**
 * View Manajemen User — data dari User API sungguhan (GET /users, admin only).
 * UPDATE — Banned User: sekarang menampilkan Status Akun, Total Pesanan, Total
 * Review, dan tombol "Banned" (dengan modal alasan wajib) untuk tiap user.
 * Riwayat pengajuan unban ditangani di halaman terpisah "Permohonan Unban"
 * (lihat UnbanRequestManagementView).
 */
export function CustomerManagementView() {
  // UPDATE 08 — pencarian username/email dilakukan backend (GET /users?search=&page=&limit=).
  // `searchInput` = isi kotak (langsung), `criteria` = query yang benar-benar dikirim: search
  // di-debounce lalu page di-reset ke 1 DALAM SATU pembaruan state, sehingga mengubah kata kunci
  // dari halaman > 1 hanya memicu satu request (bukan satu dengan halaman lama + satu lagi).
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput.trim(), SEARCH_DEBOUNCE_MS);
  const [criteria, setCriteria] = useState({ search: "", page: 1 });
  const [reloadKey, setReloadKey] = useState(0);

  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [meta, setMeta] = useState<CustomerListMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [banTarget, setBanTarget] = useState<AdminCustomer | null>(null);
  const [banReason, setBanReason] = useState("");
  const [isSubmittingBan, setIsSubmittingBan] = useState(false);
  const showToast = useToastStore((s) => s.showToast);

  useEffect(() => {
    setCriteria((prev) => (prev.search === debouncedSearch ? prev : { search: debouncedSearch, page: 1 }));
  }, [debouncedSearch]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setLoadError(null);

    userService
      .getCustomers({ search: criteria.search, page: criteria.page, limit: PAGE_SIZE, signal: controller.signal })
      .then(({ items, meta: nextMeta }) => {
        if (controller.signal.aborted) return; // respons usang dari query sebelumnya diabaikan
        setCustomers(items);
        setMeta(nextMeta);
        setIsLoading(false);
      })
      .catch((err) => {
        // Request usang yang dibatalkan (query/halaman sudah berganti) bukan error.
        if (controller.signal.aborted || isCancel(err)) return;
        const message = getApiErrorMessage(err, "Gagal memuat pelanggan");
        setCustomers([]);
        setMeta(null);
        setLoadError(message);
        setIsLoading(false);
        showToast(message, "error");
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [criteria, reloadKey]);

  // Halaman yang diminta melewati jumlah halaman sebenarnya (mis. data berkurang) -> mundur ke halaman terakhir.
  useEffect(() => {
    if (meta && meta.total > 0 && criteria.page > meta.totalPages) {
      setCriteria((prev) => ({ ...prev, page: meta.totalPages }));
    }
  }, [meta, criteria.page]);

  function reloadCustomers() {
    setReloadKey((k) => k + 1);
  }

  function clearSearch() {
    setSearchInput("");
    // Langsung terapkan (tanpa menunggu debounce) supaya tombol hapus terasa instan.
    setCriteria((prev) => (prev.search === "" ? prev : { search: "", page: 1 }));
  }

  function openBanModal(customer: AdminCustomer) {
    setBanTarget(customer);
    setBanReason("");
  }

  function closeBanModal() {
    if (isSubmittingBan) return;
    setBanTarget(null);
    setBanReason("");
  }

  async function handleConfirmBan() {
    if (!banTarget) return;
    if (!banReason.trim()) {
      showToast("Alasan banned wajib diisi", "error");
      return;
    }

    setIsSubmittingBan(true);
    try {
      await userService.banUser(banTarget.id, banReason.trim());
      showToast(`Akun ${banTarget.namaLengkap} berhasil dibanned`);
      setBanTarget(null);
      setBanReason("");
      reloadCustomers(); // muat ulang dengan pencarian & halaman yang sedang aktif
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal melakukan banned"), "error");
    } finally {
      setIsSubmittingBan(false);
    }
  }

  const hasSearch = criteria.search !== "";
  const showTable = !loadError && customers.length > 0;
  const rangeStart = meta && meta.total > 0 ? (meta.page - 1) * meta.limit + 1 : 0;
  const rangeEnd = meta ? Math.min(meta.page * meta.limit, meta.total) : 0;

  return (
    <div className="p-6">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="relative w-full max-w-sm">
          <label htmlFor="customer-search" className="mb-1 block text-xs font-medium text-neutral-500">
            Cari pelanggan
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              id="customer-search"
              type="text"
              value={searchInput}
              maxLength={SEARCH_MAX_LENGTH}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && searchInput) clearSearch();
              }}
              placeholder="Cari username atau email..."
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

        <p className="flex items-center gap-2 text-sm text-neutral-500" role="status" aria-live="polite">
          {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          {isLoading
            ? "Memuat..."
            : loadError
              ? ""
              : meta && meta.total > 0
                ? `Menampilkan ${rangeStart}–${rangeEnd} dari ${meta.total} pelanggan${hasSearch ? ` untuk "${criteria.search}"` : ""}`
                : ""}
        </p>
      </div>

      {loadError && !isLoading && (
        <div role="alert" className="rounded-xl border border-red-100 bg-red-50 px-5 py-8 text-center">
          <p className="text-sm font-semibold text-red-700">{loadError}</p>
          <button
            type="button"
            onClick={reloadCustomers}
            className="mt-4 inline-flex items-center gap-2 rounded-full border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Coba lagi
          </button>
        </div>
      )}

      {!loadError && !isLoading && customers.length === 0 && (
        <div className="rounded-xl border border-neutral-100 bg-white">
          <EmptyState
            title={hasSearch ? "Pelanggan tidak ditemukan" : "Belum ada pelanggan"}
            description={hasSearch ? `Tidak ada pelanggan dengan username atau email yang cocok dengan "${criteria.search}".` : undefined}
            action={
              hasSearch ? (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="rounded-full border border-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50"
                >
                  Hapus pencarian
                </button>
              ) : undefined
            }
          />
        </div>
      )}

      {!loadError && isLoading && customers.length === 0 && (
        <div className="rounded-xl border border-neutral-100 bg-white">
          <EmptyState title="Memuat..." />
        </div>
      )}

      {showTable && (
      <div className={cn("transition-opacity", isLoading && "pointer-events-none opacity-60")} aria-busy={isLoading}>
        <DataTable
          rowKey={(c) => c.id}
          data={customers}
          emptyTitle="Belum ada pelanggan"
          columns={[
            { key: "nama", header: "Nama", render: (c) => c.namaLengkap },
            { key: "email", header: "Email", render: (c) => c.email },
            { key: "bergabung", header: "Tanggal Bergabung", render: (c) => formatDate(c.joinedAt) },
            {
              key: "status",
              header: "Status Akun",
              render: (c) => (
                <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", STATUS_COLOR[c.status])}>
                  {STATUS_LABEL[c.status]}
                </span>
              ),
            },
            { key: "pesanan", header: "Total Pesanan", render: (c) => c.orderCount },
            { key: "review", header: "Total Review", render: (c) => c.reviewCount },
            {
              key: "aksi",
              header: "Aksi",
              render: (c) =>
                c.status === "banned" ? (
                  <span className="text-xs text-neutral-400">Sudah dibanned</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => openBanModal(c)}
                    className="flex items-center gap-1.5 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50"
                  >
                    <Ban className="h-3.5 w-3.5" /> Banned
                  </button>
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

      <Modal open={!!banTarget} onClose={closeBanModal} title="Banned User">
        <p className="mb-4 text-sm text-neutral-600">
          Anda akan melakukan banned terhadap akun <span className="font-semibold">{banTarget?.namaLengkap}</span>{" "}
          ({banTarget?.email}). Akun tetap bisa login, tetapi tidak dapat checkout, memberi ulasan, atau menambah
          wishlist/keranjang sampai permohonan unban-nya disetujui.
        </p>

        <label className="mb-1.5 block text-xs font-semibold text-neutral-600">
          Alasan Banned <span className="text-red-500">*</span>
        </label>
        <textarea
          value={banReason}
          onChange={(e) => setBanReason(e.target.value)}
          rows={4}
          placeholder="Contoh: Spam Review, Menggunakan kata-kata tidak pantas, Penipuan, dll."
          className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-neutral-900"
        />

        <div className="mt-2 flex flex-wrap gap-1.5">
          {REASON_SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => setBanReason(suggestion)}
              className="rounded-full border border-neutral-200 px-2.5 py-1 text-xs text-neutral-500 hover:border-neutral-400 hover:text-neutral-700"
            >
              {suggestion}
            </button>
          ))}
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={closeBanModal}
            disabled={isSubmittingBan}
            className="rounded-full border border-neutral-200 px-5 py-2.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleConfirmBan}
            disabled={isSubmittingBan}
            className="rounded-full bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            {isSubmittingBan ? "Memproses..." : "Konfirmasi"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
