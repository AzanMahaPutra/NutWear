"use client";

import { useEffect, useRef, useState, KeyboardEvent } from "react";
import dynamic from "next/dynamic";
import { AlertTriangle, Ban, CheckCircle2, Clock, Package, Receipt, RotateCcw, TrendingUp, Wallet } from "lucide-react";
import { StatCard } from "@/features/admin/components/StatCard";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  transactionReportService,
  TransactionAnalytics,
  TransactionReportFilterParams,
} from "@/services/transactionReportService";
import { formatCurrency } from "@/utils/formatCurrency";
import { cn } from "@/utils/cn";

// Recharts berat -> di-lazy-load (pola yang sama dengan DashboardView).
const ChartSkeleton = () => <div className="h-64 animate-pulse rounded-lg bg-neutral-100" />;
const SalesChart = dynamic(() => import("@/features/admin/components/SalesChart").then((m) => m.SalesChart), {
  ssr: false,
  loading: ChartSkeleton,
});
const TransactionDistributionChart = dynamic(
  () => import("@/features/admin/components/TransactionDistributionChart").then((m) => m.TransactionDistributionChart),
  { ssr: false, loading: ChartSkeleton }
);

type Mode = "statistik" | "diagram" | "distribusi";
const MODES: { id: Mode; label: string }[] = [
  { id: "statistik", label: "Statistik" },
  { id: "diagram", label: "Diagram" },
  { id: "distribusi", label: "Distribusi" },
];

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "2026-10-21" -> "21 Okt"; "2026-10" -> "Okt 2026". Murni manipulasi teks (tanggal UTC dari backend, tanpa pergeseran zona waktu). */
export function formatBucketLabel(key: string): string {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(key);
  if (!m) return key;
  const month = MONTH_SHORT[Number(m[2]) - 1] ?? m[2];
  return m[3] ? `${Number(m[3])} ${month}` : `${month} ${m[1]}`;
}

/** 1500000 -> "1,5 jt"; 250000 -> "250 rb" — label sumbu Y yang tetap terbaca untuk nilai kecil. */
export function formatCompactRupiah(value: number): string {
  const abs = Math.abs(value);
  const fmt = (n: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(n);
  if (abs >= 1e9) return `${fmt(value / 1e9)} mi`;
  if (abs >= 1e6) return `${fmt(value / 1e6)} jt`;
  if (abs >= 1e3) return `${fmt(value / 1e3)} rb`;
  return String(value);
}

// Warna kelompok status (selalu didampingi label + angka pada daftar di sebelahnya).
const GROUP_COLOR: Record<string, string> = {
  paid: "#008300",
  pending: "#eda100",
  failed: "#e34948",
  refund: "#6250d6",
};

interface TransactionAnalyticsPanelProps {
  /** Filter tanggal yang SAMA dengan tabel & ekspor. */
  filters: TransactionReportFilterParams;
  /** Dipanggil agar parent tahu analitik sedang dipakai/tidak (tidak wajib). */
  className?: string;
}

/**
 * UPDATE 07 — Area visualisasi Laporan Transaksi dengan tiga menu di kanan atas:
 *  - Statistik : KPI & ringkasan angka
 *  - Diagram   : tren pendapatan / jumlah transaksi
 *  - Distribusi: komposisi status (dan metode pembayaran)
 * Semua data dari GET /transaction-reports/analytics (data aktual, satu fetch untuk ketiga mode),
 * mengikuti filter tanggal. Pendapatan = transaksi berhasil dibayar saja; menunggu pembayaran,
 * gagal/dibatalkan, dan refund ditampilkan terpisah dan TIDAK ikut pendapatan.
 */
export function TransactionAnalyticsPanel({ filters, className }: TransactionAnalyticsPanelProps) {
  const [mode, setMode] = useState<Mode>("statistik");
  const [metric, setMetric] = useState<"revenue" | "transactions">("revenue");
  const [distView, setDistView] = useState<"status" | "metode">("status");
  const [data, setData] = useState<TransactionAnalytics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const requestId = useRef(0);
  const tabRefs = useRef<Record<Mode, HTMLButtonElement | null>>({ statistik: null, diagram: null, distribusi: null });

  const filterKey = JSON.stringify([filters.filterType ?? "", filters.startDate ?? "", filters.endDate ?? ""]);

  useEffect(() => {
    // Rentang tanggal belum lengkap -> backend akan menolak (422); parent hanya mengirim filter lengkap.
    const id = ++requestId.current;
    setIsLoading(true);
    setError(null);
    transactionReportService
      .getAnalytics(filters)
      .then((result) => {
        if (id === requestId.current) setData(result);
      })
      .catch((err) => {
        if (id !== requestId.current) return;
        setData(null);
        setError(err?.response?.data?.message ?? "Gagal memuat analitik transaksi");
      })
      .finally(() => {
        if (id === requestId.current) setIsLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, reloadKey]);

  function onTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (e.key === "ArrowRight") next = (index + 1) % MODES.length;
    else if (e.key === "ArrowLeft") next = (index - 1 + MODES.length) % MODES.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = MODES.length - 1;
    else return;
    e.preventDefault();
    setMode(MODES[next].id);
    tabRefs.current[MODES[next].id]?.focus();
  }

  const kpi = data?.kpi;
  const isEmpty = !isLoading && !error && (!kpi || kpi.totalOrders === 0);

  return (
    <section className={cn("rounded-xl border border-neutral-100 bg-white p-5", className)} aria-label="Visualisasi transaksi">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-neutral-900">Analitik Transaksi</h2>
          <p className="text-xs text-neutral-500">
            Mengikuti filter tanggal. Pendapatan hanya dari transaksi berhasil dibayar.
          </p>
        </div>
        <div role="tablist" aria-label="Mode visualisasi" className="flex rounded-full bg-neutral-100 p-1">
          {MODES.map((m, i) => (
            <button
              key={m.id}
              ref={(el) => {
                tabRefs.current[m.id] = el;
              }}
              type="button"
              role="tab"
              id={`analytics-tab-${m.id}`}
              aria-selected={mode === m.id}
              aria-controls="analytics-tabpanel"
              tabIndex={mode === m.id ? 0 : -1}
              onClick={() => setMode(m.id)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
              className={cn(
                "rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
                mode === m.id ? "bg-neutral-900 text-white" : "text-neutral-600 hover:text-neutral-900"
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div id="analytics-tabpanel" role="tabpanel" aria-labelledby={`analytics-tab-${mode}`} aria-busy={isLoading}>
        {isLoading && <AnalyticsSkeleton mode={mode} />}

        {!isLoading && error && (
          <div role="alert" className="flex flex-col items-center gap-3 rounded-lg bg-red-50 p-6 text-center text-sm text-red-700">
            <AlertTriangle className="h-5 w-5" />
            <p>{error}</p>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="rounded-full border border-red-200 bg-white px-4 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              Coba lagi
            </button>
          </div>
        )}

        {!isLoading && !error && kpi && data && (
          <>
            {mode === "statistik" && <StatistikView kpi={kpi} isEmpty={isEmpty} />}
            {mode === "diagram" &&
              (isEmpty ? (
                <EmptyState title="Belum ada transaksi pada periode ini" />
              ) : (
                <DiagramView data={data} metric={metric} onMetricChange={setMetric} />
              ))}
            {mode === "distribusi" &&
              (isEmpty ? (
                <EmptyState title="Belum ada transaksi pada periode ini" />
              ) : (
                <DistribusiView data={data} view={distView} onViewChange={setDistView} />
              ))}
          </>
        )}
      </div>
    </section>
  );
}

function AnalyticsSkeleton({ mode }: { mode: Mode }) {
  if (mode === "statistik") {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="analytics-loading">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-xl bg-neutral-100" />
        ))}
      </div>
    );
  }
  return (
    <div data-testid="analytics-loading">
      <ChartSkeleton />
    </div>
  );
}

function StatistikView({ kpi, isEmpty }: { kpi: NonNullable<TransactionAnalytics["kpi"]>; isEmpty: boolean }) {
  return (
    <div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Pendapatan" value={formatCurrency(kpi.revenue)} icon={Wallet} hint="Dari transaksi berhasil dibayar" />
        <StatCard label="Transaksi Berhasil" value={String(kpi.paidCount)} icon={Receipt} hint={`dari ${kpi.totalOrders} transaksi`} />
        <StatCard label="Rata-rata Nilai Transaksi" value={formatCurrency(kpi.averageOrderValue)} icon={TrendingUp} />
        <StatCard label="Produk Terjual" value={String(kpi.itemsSold)} icon={Package} hint="Unit pada transaksi berhasil" />
        <StatCard label="Menunggu Pembayaran" value={String(kpi.pendingCount)} icon={Clock} hint={`${formatCurrency(kpi.pendingAmount)} · belum jadi pendapatan`} />
        <StatCard label="Gagal / Dibatalkan" value={String(kpi.failedCount)} icon={Ban} hint={`${formatCurrency(kpi.failedAmount)} · tidak dihitung`} />
        <StatCard label="Refund" value={String(kpi.refundCount)} icon={RotateCcw} hint={`${formatCurrency(kpi.refundAmount)} · nilai transaksi, tidak dihitung`} />
        <StatCard label="Tingkat Keberhasilan" value={`${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(kpi.successRate)}%`} icon={CheckCircle2} hint="Berhasil dibayar / semua transaksi" />
      </div>
      {isEmpty && <p className="mt-4 text-center text-xs text-neutral-500">Belum ada transaksi pada periode ini.</p>}
    </div>
  );
}

function DiagramView({
  data,
  metric,
  onMetricChange,
}: {
  data: TransactionAnalytics;
  metric: "revenue" | "transactions";
  onMetricChange: (m: "revenue" | "transactions") => void;
}) {
  const isRevenue = metric === "revenue";
  const total = data.trend.reduce((s, p) => s + (isRevenue ? p.revenue : p.transactions), 0);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-neutral-200 p-0.5 text-xs" role="group" aria-label="Metrik tren">
          {(
            [
              ["revenue", "Pendapatan"],
              ["transactions", "Jumlah Transaksi"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={metric === id}
              onClick={() => onMetricChange(id)}
              className={cn("rounded-md px-3 py-1.5 font-medium", metric === id ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100")}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-neutral-500">
          Per {data.granularity === "day" ? "hari" : "bulan"} (tanggal UTC) · total {isRevenue ? formatCurrency(total) : `${total} transaksi`}
        </p>
      </div>

      <div role="img" aria-label={`Tren ${isRevenue ? "pendapatan" : "jumlah transaksi"} per ${data.granularity === "day" ? "hari" : "bulan"}`}>
        <SalesChart
          embedded
          data={data.trend}
          xKey="key"
          yKey={metric}
          seriesName={isRevenue ? "Pendapatan" : "Transaksi berhasil"}
          formatLabel={formatBucketLabel}
          formatValue={isRevenue ? formatCurrency : (v) => `${v} transaksi`}
          formatTick={isRevenue ? formatCompactRupiah : (v) => String(v)}
          height={300}
        />
      </div>

      <details className="mt-3 text-xs text-neutral-600">
        <summary className="cursor-pointer font-medium text-neutral-700">Lihat sebagai tabel</summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-neutral-100">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-neutral-50 text-neutral-500">
              <tr>
                <th className="px-3 py-2 font-medium">Periode</th>
                <th className="px-3 py-2 text-right font-medium">Transaksi berhasil</th>
                <th className="px-3 py-2 text-right font-medium">Pendapatan</th>
              </tr>
            </thead>
            <tbody>
              {data.trend.map((p) => (
                <tr key={p.key} className="border-t border-neutral-50">
                  <td className="px-3 py-1.5">{formatBucketLabel(p.key)}</td>
                  <td className="px-3 py-1.5 text-right">{p.transactions}</td>
                  <td className="px-3 py-1.5 text-right">{formatCurrency(p.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function DistribusiView({
  data,
  view,
  onViewChange,
}: {
  data: TransactionAnalytics;
  view: "status" | "metode";
  onViewChange: (v: "status" | "metode") => void;
}) {
  const groups = data.distribution.byGroup.map((g) => ({ ...g, color: GROUP_COLOR[g.key] ?? "#737373" }));
  const totalOrders = data.kpi.totalOrders;
  const methods = data.distribution.byPaymentMethod.map((m) => ({ ...m, color: "#2a78d6" }));

  return (
    <div>
      <div className="mb-4 inline-flex rounded-lg border border-neutral-200 p-0.5 text-xs" role="group" aria-label="Jenis distribusi">
        {(
          [
            ["status", "Status Transaksi"],
            ["metode", "Metode Pembayaran"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => onViewChange(id)}
            className={cn("rounded-md px-3 py-1.5 font-medium", view === id ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100")}
          >
            {label}
          </button>
        ))}
      </div>

      {view === "status" ? (
        <div className="flex flex-col items-center gap-6 md:flex-row md:items-start">
          <TransactionDistributionChart data={groups} variant="donut" />
          <div className="w-full flex-1 overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="distribution-status-table">
              <thead className="text-xs text-neutral-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 text-right font-medium">Transaksi</th>
                  <th className="py-2 pr-3 text-right font-medium">Porsi</th>
                  <th className="py-2 text-right font-medium">Nilai</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={g.key} className="border-t border-neutral-100">
                    <td className="py-2 pr-3">
                      <span className="mr-2 inline-block h-3 w-3 rounded-sm align-middle" style={{ backgroundColor: g.color }} aria-hidden />
                      {g.label}
                    </td>
                    <td className="py-2 pr-3 text-right font-medium">{g.count}</td>
                    <td className="py-2 pr-3 text-right text-neutral-500">
                      {totalOrders > 0 ? `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format((g.count / totalOrders) * 100)}%` : "0%"}
                    </td>
                    <td className="py-2 text-right">{formatCurrency(g.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-neutral-500">
              Hanya <strong>Berhasil Dibayar</strong> yang dihitung sebagai pendapatan. Nilai refund adalah nilai transaksi, bukan nominal dana yang dikembalikan.
            </p>
            {data.distribution.byStatus.length > 0 && (
              <p className="mt-2 text-xs text-neutral-500">
                Rincian:{" "}
                {data.distribution.byStatus.map((s) => `${s.label} ${s.count}`).join(" · ")}
              </p>
            )}
          </div>
        </div>
      ) : methods.length === 0 ? (
        <EmptyState title="Belum ada transaksi berhasil dibayar pada periode ini" />
      ) : (
        <div>
          <TransactionDistributionChart data={methods} variant="bar" />
          <p className="mt-2 text-xs text-neutral-500">Hanya transaksi berhasil dibayar. “Tidak tercatat” = status diubah manual tanpa data pembayaran.</p>
        </div>
      )}
    </div>
  );
}
