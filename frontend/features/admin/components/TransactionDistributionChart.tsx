"use client";

import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts";
import { formatCurrency } from "@/utils/formatCurrency";

export interface DistributionDatum {
  key: string;
  label: string;
  count: number;
  amount: number;
  color: string;
}

/**
 * UPDATE 07 — Grafik mode "Distribusi" Laporan Transaksi (dipisah dari panel supaya Recharts
 * ikut di-lazy-load, sama seperti SalesChart di Dashboard).
 * - variant "donut": komposisi jumlah transaksi per status (angka total di tengah).
 * - variant "bar": jumlah transaksi per metode pembayaran (horizontal).
 * Identitas tidak hanya lewat warna: legenda/daftar di panel selalu memuat label + angka.
 */
export function TransactionDistributionChart({ data, variant }: { data: DistributionDatum[]; variant: "donut" | "bar" }) {
  const total = data.reduce((sum, d) => sum + d.count, 0);

  if (variant === "donut") {
    return (
      <div className="relative h-56 w-56 shrink-0" role="img" aria-label={`Komposisi ${total} transaksi berdasarkan status`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data.filter((d) => d.count > 0)}
              dataKey="count"
              nameKey="label"
              innerRadius={64}
              outerRadius={100}
              paddingAngle={2}
              stroke="#ffffff"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {data
                .filter((d) => d.count > 0)
                .map((d) => (
                  <Cell key={d.key} fill={d.color} />
                ))}
            </Pie>
            <Tooltip
              formatter={(value: number, _name, item) => [
                `${value} transaksi · ${formatCurrency((item.payload as DistributionDatum).amount)}`,
                (item.payload as DistributionDatum).label,
              ]}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold text-neutral-900">{total}</span>
          <span className="text-xs text-neutral-500">transaksi</span>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full" role="img" aria-label="Jumlah transaksi berhasil per metode pembayaran">
      <ResponsiveContainer width="100%" height={Math.max(160, data.length * 44 + 24)}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} stroke="#a3a3a3" />
          <YAxis type="category" dataKey="label" width={170} tick={{ fontSize: 12 }} stroke="#a3a3a3" interval={0} />
          <Tooltip
            cursor={{ fill: "#f5f5f5" }}
            formatter={(value: number, _name, item) => [
              `${value} transaksi · ${formatCurrency((item.payload as DistributionDatum).amount)}`,
              "",
            ]}
          />
          <Bar dataKey="count" fill="#2a78d6" radius={[0, 4, 4, 0]} barSize={18} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
