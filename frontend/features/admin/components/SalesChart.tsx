"use client";

import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { formatCurrency } from "@/utils/formatCurrency";

interface SalesChartProps {
  data: object[];
  /** Judul kartu. Default: "Grafik Penjualan" (Dashboard Admin). */
  title?: string;
  /** Key sumbu X / nilai pada `data`. Default: "bulan" / "total" (bentuk data Dashboard). */
  xKey?: string;
  yKey?: string;
  /** Format nilai pada tooltip. Default: Rupiah. */
  formatValue?: (value: number) => string;
  /** Format label sumbu Y. Default: jutaan ("5jt") seperti sebelumnya. */
  formatTick?: (value: number) => string;
  /** Format label sumbu X / judul tooltip (mis. kunci tanggal -> "21 Okt"). Default: apa adanya. */
  formatLabel?: (label: string) => string;
  /** Nama seri pada tooltip. */
  seriesName?: string;
  /** true = tanpa pembungkus kartu & judul (dipakai di dalam panel lain). */
  embedded?: boolean;
  height?: number;
}

/**
 * Grafik garis di Dashboard Admin (penjualan bulanan) — UPDATE 07: dibuat bisa dipakai ulang
 * oleh panel analitik Laporan Transaksi lewat props opsional. Tanpa props tambahan, tampilan
 * dan perilakunya sama dengan sebelumnya.
 */
export function SalesChart({
  data,
  title = "Grafik Penjualan",
  xKey = "bulan",
  yKey = "total",
  formatValue = formatCurrency,
  formatTick = (v) => `${(v / 1000000).toFixed(0)}jt`,
  formatLabel,
  seriesName,
  embedded = false,
  height = 280,
}: SalesChartProps) {
  const chart = (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
        <XAxis
          dataKey={xKey}
          tick={{ fontSize: 12 }}
          stroke="#a3a3a3"
          tickFormatter={formatLabel}
          minTickGap={24}
        />
        <YAxis tick={{ fontSize: 12 }} stroke="#a3a3a3" tickFormatter={formatTick} width={56} allowDecimals={false} />
        <Tooltip
          formatter={(value: number) => [formatValue(value), seriesName ?? ""]}
          labelFormatter={(label) => (formatLabel ? formatLabel(String(label)) : String(label))}
        />
        <Line
          type="monotone"
          dataKey={yKey}
          name={seriesName}
          stroke="#111111"
          strokeWidth={2}
          dot={data.length <= 31 ? { r: 3 } : false}
          activeDot={{ r: 5 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );

  if (embedded) return chart;

  return (
    <div className="rounded-xl border border-neutral-100 bg-white p-5">
      <h3 className="mb-4 text-base font-bold text-neutral-900">{title}</h3>
      {chart}
    </div>
  );
}
