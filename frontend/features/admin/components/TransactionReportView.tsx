"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Eye, FileSpreadsheet, Search, X } from "lucide-react";
import { DataTable } from "@/components/shared/DataTable";
import { Pagination } from "@/components/ui/Pagination";
import { Modal } from "@/components/ui/Modal";
import { OrderStatusBadge } from "@/components/shared/OrderStatusBadge";
import { TransactionAnalyticsPanel } from "@/features/admin/components/TransactionAnalyticsPanel";
import { TransactionDetailView } from "@/features/admin/components/TransactionDetailView";
import {
  transactionReportService,
  CSV_EXPORT_MAX_ROWS,
  CSV_SELECTED_MAX_IDS,
  TransactionReportFilterType,
  TransactionReportListParams,
  TransactionReportMeta,
  TransactionSortBy,
  TransactionSortDir,
  TransactionStatusGroup,
} from "@/services/transactionReportService";
import { useToastStore } from "@/stores/toastStore";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { formatCurrency } from "@/utils/formatCurrency";
import { formatDate } from "@/utils/formatDate";
import { PAYMENT_TYPE_LABEL, PAYMENT_STATUS_LABEL } from "@/constants/order";
import { Order } from "@/types/user";

const PAGE_SIZE = 10;

const STATUS_GROUP_OPTIONS: { value: TransactionStatusGroup; label: string }[] = [
  { value: "paid", label: "Berhasil Dibayar" },
  { value: "pending", label: "Menunggu Pembayaran" },
  { value: "failed", label: "Gagal / Dibatalkan" },
  { value: "refund", label: "Refund" },
  { value: "all", label: "Semua Status" },
];

/**
 * UPDATE — Halaman Laporan Transaksi & Export Excel (Admin).
 *
 * Secara bawaan menampilkan transaksi yang pembayarannya SUDAH BERHASIL (Sudah Dibayar s.d.
 * Selesai — daftar status yang sama dengan Pendapatan Dashboard Admin, lihat
 * backend/src/repositories/dashboardRepository.js:PAID_ORDER_STATUSES).
 *
 * UPDATE 07:
 *  - Search (ID/nomor transaksi, nama/email/HP pelanggan) — server-side + debounce 400 ms.
 *  - Filter status (kelompok) & sorting (tanggal/total) — server-side, bersama filter tanggal & pagination.
 *  - Checkbox per baris + Ekspor CSV: "terpilih (halaman ini)" vs "seluruh hasil filter".
 *  - Area analitik tiga mode (Statistik / Diagram / Distribusi) menggantikan empat kartu ringkasan lama.
 *
 * Tabel, analitik, dan ekspor memakai filter tanggal yang SAMA. Seluruh data dihitung backend
 * (server-side pagination) — halaman ini tidak pernah memuat seluruh transaksi ke frontend.
 */
export function TransactionReportView() {
  const showToast = useToastStore((s) => s.showToast);

  // --- filter ---
  const [filterType, setFilterType] = useState<TransactionReportFilterType>("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const search = useDebouncedValue(searchInput, 400).trim();
  const [statusGroup, setStatusGroup] = useState<TransactionStatusGroup>("paid");
  const [sortBy, setSortBy] = useState<TransactionSortBy>("tanggal");
  const [sortDir, setSortDir] = useState<TransactionSortDir>("desc");

  const dateFilters = useMemo(
    () => ({
      filterType,
      startDate: filterType === "range" ? startDate : undefined,
      endDate: filterType === "range" ? endDate : undefined,
    }),
    [filterType, startDate, endDate]
  );
  const listFilters: TransactionReportListParams = useMemo(
    () => ({ ...dateFilters, search: search || undefined, statusGroup, sortBy, sortDir }),
    [dateFilters, search, statusGroup, sortBy, sortDir]
  );
  const filterKey = JSON.stringify(listFilters);

  // Halaman otomatis kembali ke 1 saat filter berubah, TANPA fetch ganda: nomor halaman
  // "milik" filterKey tertentu; filterKey baru -> halaman dianggap 1.
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (p: number) => setPageState({ key: filterKey, page: p });

  // --- data ---
  const [orders, setOrders] = useState<Order[]>([]);
  const [meta, setMeta] = useState<TransactionReportMeta>({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 0, searchTruncated: false });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const requestId = useRef(0);

  // --- seleksi & ekspor ---
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState<"selected" | "filtered" | null>(null);

  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Filter Rentang Tanggal butuh kelengkapan input sebelum request dikirim (sinkron dengan validasi backend).
  const canFetch = filterType !== "range" || Boolean(startDate && endDate);

  useEffect(() => {
    if (!canFetch) return;
    const id = ++requestId.current;
    setIsLoading(true);
    setLoadError(null);
    transactionReportService
      .getReport(listFilters, page, PAGE_SIZE)
      .then((result) => {
        if (id !== requestId.current) return; // respons usang (filter sudah berubah lagi)
        setOrders(result.data);
        setMeta(result.meta);
      })
      .catch((err) => {
        if (id !== requestId.current) return;
        const message = getApiErrorMessage(err, "Gagal memuat laporan transaksi");
        setOrders([]);
        setMeta((m) => ({ ...m, total: 0, totalPages: 0, searchTruncated: false }));
        setLoadError(message);
        showToast(message, "error");
      })
      .finally(() => {
        if (id === requestId.current) setIsLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, page, canFetch, reloadKey]);

  // Pilihan hanya berlaku untuk halaman yang sedang tampil: dikosongkan saat halaman/filter/search/sort berubah.
  useEffect(() => {
    setSelectedIds(new Set());
  }, [filterKey, page, reloadKey]);

  const pageIds = orders.map((o) => o.id);
  const selectedCount = selectedIds.size;
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
  const somePageSelected = selectedCount > 0 && !allPageSelected;
  const headerCheckboxRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headerCheckboxRef.current) headerCheckboxRef.current.indeterminate = somePageSelected;
  }, [somePageSelected]);

  function toggleRow(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePage() {
    setSelectedIds(allPageSelected ? new Set() : new Set(pageIds));
  }

  function toggleSort(column: TransactionSortBy) {
    if (sortBy === column) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(column);
      setSortDir("desc");
    }
  }

  function resetAll() {
    setStartDate("");
    setEndDate("");
    setFilterType("");
    setSearchInput("");
    setStatusGroup("paid");
    setSortBy("tanggal");
    setSortDir("desc");
  }

  async function handleCsvExport(mode: "selected" | "filtered") {
    setExporting(mode);
    try {
      if (mode === "selected") {
        const ids = [...selectedIds];
        await transactionReportService.exportCsv({ mode: "selected", ids });
        showToast(`${ids.length} transaksi terpilih diekspor ke CSV`);
      } else {
        await transactionReportService.exportCsv({ mode: "filtered", filters: listFilters });
        showToast(`${meta.total} transaksi (seluruh hasil filter) diekspor ke CSV`);
      }
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal mengekspor CSV"), "error");
    } finally {
      setExporting(null);
    }
  }

  async function handleExport(scope: "filtered" | "all") {
    setIsExporting(true);
    try {
      await transactionReportService.exportExcel(dateFilters, scope);
      showToast("File Excel berhasil diunduh");
      setExportModalOpen(false);
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal mengekspor laporan"), "error");
    } finally {
      setIsExporting(false);
    }
  }

  const hasActiveFilter = Boolean(startDate || endDate || searchInput || statusGroup !== "paid");
  const filteredExportDisabled = meta.total === 0 || meta.total > CSV_EXPORT_MAX_ROWS || exporting !== null || isLoading;
  const numberFmt = new Intl.NumberFormat("id-ID");

  // Fungsi biasa (bukan komponen) supaya tombol tidak di-remount tiap render.
  function sortHeader(column: TransactionSortBy, label: string) {
    const active = sortBy === column;
    const Icon = !active ? ArrowUpDown : sortDir === "asc" ? ArrowUp : ArrowDown;
    return (
      <button
        type="button"
        onClick={() => toggleSort(column)}
        aria-label={`Urutkan berdasarkan ${label}${active ? (sortDir === "asc" ? ", saat ini menaik" : ", saat ini menurun") : ""}`}
        className="inline-flex items-center gap-1 font-medium hover:text-neutral-900"
      >
        {label}
        <Icon className={`h-3.5 w-3.5 ${active ? "text-neutral-900" : "text-neutral-400"}`} />
      </button>
    );
  }

  return (
    <div className="p-6">
      {/* Area visualisasi: Statistik / Diagram / Distribusi (menu di kanan atas) */}
      <TransactionAnalyticsPanel filters={dateFilters} className="mb-6" />

      {/* Filter Laporan */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="trx-search" className="mb-1 block text-xs font-medium text-neutral-500">
              Cari Transaksi
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                id="trx-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                maxLength={100}
                placeholder="ID transaksi, nama, email, HP"
                className="w-80 max-w-full rounded-md border border-neutral-200 py-2 pl-9 pr-8 text-sm"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-neutral-400 hover:text-neutral-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          <div>
            <label htmlFor="trx-status" className="mb-1 block text-xs font-medium text-neutral-500">
              Status
            </label>
            <select
              id="trx-status"
              value={statusGroup}
              onChange={(e) => setStatusGroup(e.target.value as TransactionStatusGroup)}
              className="rounded-md border border-neutral-200 bg-white px-3 py-2 text-sm"
            >
              {STATUS_GROUP_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="trx-start" className="mb-1 block text-xs font-medium text-neutral-500">Tanggal Awal</label>
            <input
              id="trx-start"
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value && endDate) setFilterType("range");
                else setFilterType("");
              }}
              className="rounded-md border border-neutral-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="trx-end" className="mb-1 block text-xs font-medium text-neutral-500">Tanggal Akhir</label>
            <input
              id="trx-end"
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => {
                setEndDate(e.target.value);
                if (startDate && e.target.value) setFilterType("range");
                else setFilterType("");
              }}
              className="rounded-md border border-neutral-200 px-3 py-2 text-sm"
            />
          </div>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetAll}
              className="mb-1 text-xs text-neutral-500 hover:text-neutral-700 underline"
            >
              Reset
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExportModalOpen(true)}
          className="flex items-center gap-2 rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800"
        >
          <FileSpreadsheet className="h-4 w-4" /> Export Excel
        </button>
      </div>

      {/* Ekspor CSV: transaksi terpilih (halaman ini) vs seluruh hasil filter */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-100 bg-white px-4 py-3 text-sm">
        <p aria-live="polite" data-testid="selection-summary" className="text-neutral-600">
          {selectedCount > 0 ? (
            <>
              <strong className="text-neutral-900">{selectedCount}</strong> dari {orders.length} transaksi di halaman ini dipilih
              <button type="button" onClick={() => setSelectedIds(new Set())} className="ml-2 text-xs underline hover:text-neutral-900">
                Batalkan pilihan
              </button>
            </>
          ) : (
            <>Centang transaksi untuk mengekspornya, atau ekspor seluruh hasil filter.</>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={selectedCount === 0 || selectedCount > CSV_SELECTED_MAX_IDS || exporting !== null}
            onClick={() => handleCsvExport("selected")}
            className="inline-flex items-center gap-2 rounded-full border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting === "selected" ? "Mengekspor..." : `Ekspor CSV terpilih (${selectedCount})`}
          </button>
          <button
            type="button"
            disabled={filteredExportDisabled}
            onClick={() => handleCsvExport("filtered")}
            title={meta.total > CSV_EXPORT_MAX_ROWS ? `Maksimal ${numberFmt.format(CSV_EXPORT_MAX_ROWS)} transaksi per ekspor — persempit filter` : undefined}
            className="inline-flex items-center gap-2 rounded-full border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-800 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting === "filtered" ? "Mengekspor..." : `Ekspor CSV semua hasil filter (${numberFmt.format(meta.total)})`}
          </button>
        </div>
      </div>
      {meta.total > CSV_EXPORT_MAX_ROWS && (
        <p className="mb-3 text-xs text-amber-700">
          Hasil filter melebihi {numberFmt.format(CSV_EXPORT_MAX_ROWS)} transaksi — persempit filter untuk mengekspor semuanya sekaligus.
        </p>
      )}
      {meta.searchTruncated && (
        <p role="status" className="mb-3 text-xs text-amber-700">
          Kata kunci terlalu umum — pencocokan nama/email/HP dibatasi, hasil bisa belum lengkap. Gunakan kata kunci yang lebih spesifik.
        </p>
      )}

      {loadError && (
        <div role="alert" className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="rounded-full border border-red-200 bg-white px-3 py-1 text-xs font-semibold hover:bg-red-100"
          >
            Coba lagi
          </button>
        </div>
      )}

      <DataTable
        rowKey={(o) => o.id}
        data={orders}
        emptyTitle={
          isLoading
            ? "Memuat..."
            : loadError
              ? "Data tidak dapat dimuat"
              : search
                ? `Tidak ada transaksi yang cocok dengan “${search}”`
                : "Belum ada transaksi yang sesuai dengan filter"
        }
        columns={[
          {
            key: "pilih",
            header: (
              <input
                ref={headerCheckboxRef}
                type="checkbox"
                checked={allPageSelected}
                onChange={togglePage}
                disabled={orders.length === 0}
                aria-label="Pilih semua transaksi di halaman ini"
                className="h-4 w-4 cursor-pointer accent-neutral-900"
              />
            ),
            render: (o) => (
              <input
                type="checkbox"
                checked={selectedIds.has(o.id)}
                onChange={() => toggleRow(o.id)}
                aria-label={`Pilih transaksi #${o.id.slice(0, 8).toUpperCase()}`}
                className="h-4 w-4 cursor-pointer accent-neutral-900"
              />
            ),
            className: "w-10",
          },
          { key: "id", header: "Order ID", render: (o) => `#${o.id.slice(0, 8).toUpperCase()}` },
          { key: "customer", header: "Nama Customer", render: (o) => o.customer?.namaLengkap ?? "-" },
          { key: "email", header: "Email Customer", render: (o) => o.customer?.email ?? "-" },
          { key: "phone", header: "Nomor Telepon", render: (o) => o.customer?.noHp ?? "-" },
          { key: "tanggal", header: sortHeader("tanggal", "Tanggal Transaksi"), render: (o) => formatDate(o.createdAt) },
          {
            key: "metode",
            header: "Metode Pembayaran",
            render: (o) =>
              o.payment?.paymentType ? (PAYMENT_TYPE_LABEL[o.payment.paymentType] ?? o.payment.paymentType) : "-",
          },
          {
            key: "statusPembayaran",
            header: "Status Pembayaran",
            render: (o) =>
              o.payment?.transactionStatus
                ? (PAYMENT_STATUS_LABEL[o.payment.transactionStatus] ?? o.payment.transactionStatus)
                : "-",
          },
          { key: "statusPesanan", header: "Status Pesanan", render: (o) => <OrderStatusBadge status={o.status} /> },
          { key: "totalItem", header: "Total Item", render: (o) => o.items.length },
          { key: "totalBelanja", header: sortHeader("total", "Total Belanja"), render: (o) => formatCurrency(o.grandTotal) },
          {
            key: "aksi",
            header: "Aksi",
            render: (o) => (
              <button
                type="button"
                onClick={() => setDetailOrder(o)}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-neutral-200 text-neutral-600 hover:bg-neutral-100"
                aria-label="Lihat Detail"
              >
                <Eye className="h-3.5 w-3.5" />
              </button>
            ),
          },
        ]}
      />

      <Pagination currentPage={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />

      <Modal
        open={Boolean(detailOrder)}
        onClose={() => setDetailOrder(null)}
        title={detailOrder ? `Detail Transaksi #${detailOrder.id.slice(0, 8).toUpperCase()}` : "Detail Transaksi"}
        size="xl"
      >
        {detailOrder && <TransactionDetailView order={detailOrder} />}
      </Modal>

      <Modal open={exportModalOpen} onClose={() => setExportModalOpen(false)} title="Export Excel" size="md">
        <div className="space-y-4 text-sm">
          <p className="text-neutral-600">Pilih data transaksi yang ingin diekspor ke file Excel:</p>
          <div className="space-y-2">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExport("filtered")}
              className="w-full rounded-lg border border-neutral-200 p-3 text-left hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <p className="font-semibold text-neutral-900">Data Sesuai Filter Tanggal</p>
              <p className="text-xs text-neutral-500">
                {filterType === "range" ? `Dari ${formatDate(startDate)} s.d. ${formatDate(endDate)}` : "Semua tanggal"} — transaksi
                berhasil dibayar (pencarian & filter status tidak dipakai)
              </p>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExport("all")}
              className="w-full rounded-lg border border-neutral-200 p-3 text-left hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <p className="font-semibold text-neutral-900">Seluruh Transaksi Berhasil Dibayar</p>
              <p className="text-xs text-neutral-500">Mengabaikan filter yang sedang aktif</p>
            </button>
          </div>
          {isExporting && <p className="text-center text-xs text-neutral-400">Menyiapkan file Excel...</p>}
        </div>
      </Modal>
    </div>
  );
}
