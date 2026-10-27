import { AxiosError } from "axios";
import { apiClient } from "@/lib/apiClient";
import { ApiResponse } from "@/lib/apiTypes";
import { Order } from "@/types/user";
import { OrderApiResponse, toOrder } from "@/services/orderService";

/**
 * UPDATE — Halaman Laporan Transaksi & Export Excel (Admin). Service baru, terpisah
 * dari orderService.ts (halaman Pesanan) tapi memakai ulang `OrderApiResponse`/`toOrder`
 * dari sana (lihat orderService.ts) supaya bentuk satu baris transaksi tetap konsisten
 * dengan tipe `Order` yang sudah dikenal di seluruh admin.
 */

/** 8 opsi filter sesuai dokumen — harus sinkron dengan REPORT_FILTER_TYPES di backend
 * (backend/src/validators/transactionReportValidator.js). Kosong/undefined berarti
 * "Semua Transaksi" (tanpa batas tanggal). */
export type TransactionReportFilterType =
  | ""
  | "today"
  | "yesterday"
  | "this_week"
  | "this_month"
  | "this_year"
  | "range"
  | "specific_month"
  | "specific_year";

export interface TransactionReportFilterParams {
  filterType?: TransactionReportFilterType;
  startDate?: string;
  endDate?: string;
  month?: string;
  year?: string;
}

/** UPDATE 07 — kelompok status pada tabel (sinkron dengan STATUS_GROUP_FILTERS di backend/src/constants/transactionReport.js). */
export type TransactionStatusGroup = "paid" | "pending" | "failed" | "refund" | "all";
export type TransactionSortBy = "tanggal" | "total";
export type TransactionSortDir = "asc" | "desc";

/** Filter tabel = filter tanggal + search + status + sorting. */
export interface TransactionReportListParams extends TransactionReportFilterParams {
  search?: string;
  statusGroup?: TransactionStatusGroup;
  sortBy?: TransactionSortBy;
  sortDir?: TransactionSortDir;
}

export interface TransactionReportMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  /** true bila kata kunci terlalu umum sehingga pencocokan identitas pelanggan terpotong di backend. */
  searchTruncated: boolean;
}

export interface TransactionReportResult {
  data: Order[];
  meta: TransactionReportMeta;
}

/** UPDATE 07 — data analitik (Statistik / Diagram / Distribusi). */
export interface TransactionAnalyticsKpi {
  revenue: number;
  paidCount: number;
  averageOrderValue: number;
  itemsSold: number;
  totalOrders: number;
  pendingCount: number;
  pendingAmount: number;
  failedCount: number;
  failedAmount: number;
  refundCount: number;
  refundAmount: number;
  successRate: number;
}

export interface TransactionTrendPoint {
  /** "YYYY-MM-DD" (granularity day) atau "YYYY-MM" (granularity month), tanggal UTC. */
  key: string;
  revenue: number;
  transactions: number;
}

export interface TransactionDistributionItem {
  key: string;
  label: string;
  count: number;
  amount: number;
}

export interface TransactionAnalytics {
  granularity: "day" | "month";
  kpi: TransactionAnalyticsKpi;
  trend: TransactionTrendPoint[];
  distribution: {
    byGroup: TransactionDistributionItem[];
    byStatus: (TransactionDistributionItem & { group: string | null })[];
    byPaymentMethod: TransactionDistributionItem[];
  };
}

/** Batas "ekspor semua hasil filter" — sinkron dengan CSV_EXPORT_MAX_ROWS di backend. */
export const CSV_EXPORT_MAX_ROWS = 10000;
/** Batas ID per ekspor "terpilih" — sinkron dengan CSV_SELECTED_MAX_IDS di backend. */
export const CSV_SELECTED_MAX_IDS = 100;

/** Menghapus key filter yang kosong supaya tidak ikut terkirim sebagai query string
 * (pola yang sama dengan cleanFilterParams di orderService.ts). */
function cleanParams(params: Record<string, unknown>) {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== "" && value !== null);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** Mengunduh Blob lewat link sementara (tanpa menahan data mentahnya di state React). */
function downloadBlob(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

/**
 * Request dengan responseType "blob" membuat body error JSON (mis. 400/404/422) ikut menjadi
 * Blob, sehingga getApiErrorMessage tidak bisa membaca `message`-nya. Fungsi ini mengubahnya
 * kembali menjadi objek JSON biasa lalu melempar ulang error aslinya.
 */
async function rethrowWithReadableBody(error: unknown): Promise<never> {
  if (error instanceof AxiosError && error.response?.data instanceof Blob) {
    try {
      error.response.data = JSON.parse(await error.response.data.text());
    } catch {
      /* body bukan JSON — biarkan apa adanya */
    }
  }
  throw error;
}

export const transactionReportService = {
  /** Data tabel Laporan Transaksi — server-side pagination (tidak pernah memuat seluruh
   * transaksi ke frontend, lihat dokumen "Performa"). UPDATE 07: + search, status, sorting. */
  async getReport(filters: TransactionReportListParams, page: number, limit: number): Promise<TransactionReportResult> {
    const { data } = await apiClient.get<ApiResponse<OrderApiResponse[]>>("/transaction-reports", {
      params: cleanParams({ ...filters, page, limit }),
    });
    const meta = (data.meta ?? {}) as unknown as TransactionReportMeta;
    return {
      data: data.data.map(toOrder),
      meta: {
        page: meta.page,
        limit: meta.limit,
        total: meta.total,
        totalPages: meta.totalPages,
        searchTruncated: Boolean(meta.searchTruncated),
      },
    };
  },

  /** UPDATE 07 — data Statistik/Diagram/Distribusi untuk periode (filter tanggal) yang sama dengan tabel. */
  async getAnalytics(filters: TransactionReportFilterParams): Promise<TransactionAnalytics> {
    const { data } = await apiClient.get<ApiResponse<TransactionAnalytics>>("/transaction-reports/analytics", {
      params: cleanParams({ ...filters }),
    });
    return data.data;
  },

  /**
   * UPDATE 07 — Ekspor CSV lewat endpoint admin (POST; hanya membaca data).
   * `selected`: transaksi yang dicentang (ID divalidasi ulang di backend).
   * `filtered`: SELURUH hasil filter aktif (bukan hanya halaman saat ini).
   */
  async exportCsv(
    request: { mode: "selected"; ids: string[] } | { mode: "filtered"; filters: TransactionReportListParams }
  ): Promise<void> {
    const body =
      request.mode === "selected"
        ? { mode: "selected", ids: request.ids }
        : { mode: "filtered", filters: cleanParams({ ...request.filters }) ?? {} };

    try {
      const response = await apiClient.post<Blob>("/transaction-reports/export-csv", body, { responseType: "blob" });
      const disposition = response.headers?.["content-disposition"] as string | undefined;
      const match = disposition?.match(/filename="?([^"]+)"?/);
      const filename = match?.[1] ?? `transaksi-${new Date().toISOString().slice(0, 10)}.csv`;
      downloadBlob(new Blob([response.data], { type: "text/csv;charset=utf-8" }), filename);
    } catch (error) {
      await rethrowWithReadableBody(error);
    }
  },

  /**
   * Export Excel — `scope: "all"` mengekspor SELURUH transaksi yang sudah berhasil
   * dibayar (mengabaikan filter tanggal aktif), `scope: "filtered"` mengikuti filter
   * yang sedang aktif. Backend meng-stream file .xlsx (lihat transactionReportService.js
   * di backend) — di sini responsenya diambil sebagai blob lalu di-download lewat link
   * sementara, tanpa pernah menahan data mentahnya di state React.
   */
  async exportExcel(filters: TransactionReportFilterParams, scope: "filtered" | "all") {
    const response = await apiClient.get<Blob>("/transaction-reports/export", {
      params: cleanParams({ ...filters, scope }),
      responseType: "blob",
    });

    const disposition = response.headers?.["content-disposition"] as string | undefined;
    const match = disposition?.match(/filename="?([^"]+)"?/);
    const filename = match?.[1] ?? `laporan-transaksi-${new Date().toISOString().slice(0, 10)}.xlsx`;

    const blob = new Blob([response.data], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    downloadBlob(blob, filename);
  },
};
