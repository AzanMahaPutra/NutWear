"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, SearchX, X } from "lucide-react";
import { InventoryVariant, StockStatus } from "@/services/stockService";
import { cn } from "@/utils/cn";

/**
 * Filter & pencarian daftar varian — murni fungsi (tanpa state) supaya mudah diuji
 * dan dipakai ulang. Seluruh varian satu produk sudah ada di browser (dimuat
 * sekali saat modal dibuka), jadi tidak ada request ke server per ketikan.
 */
export interface VariantListFilter {
  search: string;
  status: StockStatus | "";
  warna: string;
  ukuran: string;
  /** true = hanya varian yang punya perubahan stok belum disimpan. */
  onlyChanged: boolean;
}

export const EMPTY_VARIANT_FILTER: VariantListFilter = {
  search: "",
  status: "",
  warna: "",
  ukuran: "",
  onlyChanged: false,
};

export function isVariantFilterActive(f: VariantListFilter) {
  return Boolean(f.search.trim() || f.status || f.warna || f.ukuran || f.onlyChanged);
}

/**
 * Search memakai field varian yang benar-benar ada: SKU, warna, ukuran.
 * Kata kunci dipecah per spasi dan SEMUA kata harus cocok (mis. "hitam xl"
 * -> warna Hitam + ukuran XL). Tidak peka huruf besar/kecil.
 * Filter status memakai status TERSIMPAN (bukan angka yang sedang diketik), supaya
 * baris tidak melompat/hilang saat admin sedang mengetik stok baru.
 * Search + semua filter digabung dengan AND.
 */
export function filterVariants(
  variants: InventoryVariant[],
  filter: VariantListFilter,
  isChanged: (variantId: string) => boolean
): InventoryVariant[] {
  const tokens = filter.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return variants.filter((v) => {
    if (filter.status && v.status !== filter.status) return false;
    if (filter.warna && v.warna !== filter.warna) return false;
    if (filter.ukuran && v.ukuran !== filter.ukuran) return false;
    if (filter.onlyChanged && !isChanged(v.variantId)) return false;
    if (tokens.length > 0) {
      const haystack = `${v.sku ?? ""} ${v.warna} ${v.ukuran}`.toLowerCase();
      if (!tokens.every((t) => haystack.includes(t))) return false;
    }
    return true;
  });
}

const STATUS_DOT: Record<StockStatus, string> = {
  aman: "bg-green-500",
  menipis: "bg-amber-500",
  habis: "bg-red-500",
};

const STATUS_LABEL: Record<StockStatus, string> = {
  aman: "Aman",
  menipis: "Menipis",
  habis: "Habis",
};

interface InventoryVariantStockListProps {
  variants: InventoryVariant[];
  /** Perubahan stok yang belum disimpan, per variantId (string supaya input kosong/ketikan setengah jadi tetap tersimpan). */
  drafts: Record<string, string>;
  /** variantId dengan draft yang tidak valid (kosong / bukan angka bulat >= 0). */
  invalidIds: Set<string>;
  /** Pesan error dari server per variantId (penyimpanan gagal). */
  errors: Record<string, string>;
  selectedId: string | null;
  isSaving: boolean;
  /** Berubah setiap kali parent meminta semua filter di-reset (mis. untuk menampilkan varian yang tidak valid). */
  resetSignal: number;
  onDraftChange: (variantId: string, value: string) => void;
  onSelect: (variantId: string) => void;
  onSave: () => void;
  onDiscardAll: () => void;
}

/** Apakah draft ini benar-benar berbeda dari stok tersimpan (atau tidak valid). */
export function isDraftChanged(draft: string | undefined, stok: number) {
  if (draft === undefined) return false;
  if (!/^\d+$/.test(draft)) return true; // kosong/tidak valid tetap dianggap "diubah" agar tidak hilang diam-diam
  return Number(draft) !== stok;
}

/**
 * Daftar varian dengan Search + Filter + input stok inline.
 *
 * - Perubahan stok disimpan di `drafts` milik parent (bukan di baris), jadi tetap
 *   ada walau baris tersembunyi oleh search/filter dan muncul lagi saat filter berubah.
 * - Tombol Simpan mengirim SEMUA perubahan (termasuk yang barisnya sedang
 *   tersembunyi), bukan hanya baris yang terlihat.
 */
export function InventoryVariantStockList({
  variants,
  drafts,
  invalidIds,
  errors,
  selectedId,
  isSaving,
  resetSignal,
  onDraftChange,
  onSelect,
  onSave,
  onDiscardAll,
}: InventoryVariantStockListProps) {
  const [filter, setFilter] = useState<VariantListFilter>(EMPTY_VARIANT_FILTER);

  useEffect(() => {
    if (resetSignal > 0) setFilter(EMPTY_VARIANT_FILTER);
  }, [resetSignal]);

  const warnaList = useMemo(() => Array.from(new Set(variants.map((v) => v.warna))), [variants]);
  const ukuranList = useMemo(() => Array.from(new Set(variants.map((v) => v.ukuran))), [variants]);

  const changedIds = useMemo(() => {
    const ids = new Set<string>();
    variants.forEach((v) => {
      if (isDraftChanged(drafts[v.variantId], v.stok)) ids.add(v.variantId);
    });
    return ids;
  }, [variants, drafts]);

  const visible = useMemo(
    () => filterVariants(variants, filter, (id) => changedIds.has(id)),
    [variants, filter, changedIds]
  );

  const filterActive = isVariantFilterActive(filter);
  const hiddenChanged = Array.from(changedIds).filter((id) => !visible.some((v) => v.variantId === id)).length;

  function patch(p: Partial<VariantListFilter>) {
    setFilter((prev) => ({ ...prev, ...p }));
  }

  function handleInput(variantId: string, raw: string) {
    // Hanya digit (sama seperti modal Edit Stok) — mencegah huruf/simbol/negatif sejak pengetikan.
    if (raw === "" || /^\d+$/.test(raw)) onDraftChange(variantId, raw);
  }

  return (
    <section aria-label="Cari dan edit stok variant" className="space-y-3 rounded-lg border border-neutral-100 p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[200px] flex-1">
          <label htmlFor="variant-search" className="mb-1 block text-xs font-medium text-neutral-500">
            Cari Variant
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              id="variant-search"
              type="text"
              value={filter.search}
              onChange={(e) => patch({ search: e.target.value })}
              placeholder="SKU, warna, atau ukuran (mis. hitam xl)"
              className="w-full rounded-md border border-neutral-200 py-2 pl-9 pr-9 text-sm outline-none focus:border-neutral-400"
            />
            {filter.search && (
              <button
                type="button"
                onClick={() => patch({ search: "" })}
                aria-label="Bersihkan pencarian variant"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="variant-filter-status" className="mb-1 block text-xs font-medium text-neutral-500">
            Status Stok
          </label>
          <select
            id="variant-filter-status"
            value={filter.status}
            onChange={(e) => patch({ status: e.target.value as StockStatus | "" })}
            className="rounded-md border border-neutral-200 px-3 py-2 text-sm"
          >
            <option value="">Semua</option>
            <option value="aman">Stok Aman</option>
            <option value="menipis">Stok Menipis</option>
            <option value="habis">Stok Habis</option>
          </select>
        </div>

        <div>
          <label htmlFor="variant-filter-warna" className="mb-1 block text-xs font-medium text-neutral-500">
            Warna
          </label>
          <select
            id="variant-filter-warna"
            value={filter.warna}
            onChange={(e) => patch({ warna: e.target.value })}
            className="rounded-md border border-neutral-200 px-3 py-2 text-sm"
          >
            <option value="">Semua</option>
            {warnaList.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="variant-filter-ukuran" className="mb-1 block text-xs font-medium text-neutral-500">
            Ukuran
          </label>
          <select
            id="variant-filter-ukuran"
            value={filter.ukuran}
            onChange={(e) => patch({ ukuran: e.target.value })}
            className="rounded-md border border-neutral-200 px-3 py-2 text-sm"
          >
            <option value="">Semua</option>
            {ukuranList.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>

        <label className="flex cursor-pointer items-center gap-2 pb-2 text-sm text-neutral-700">
          <input
            type="checkbox"
            checked={filter.onlyChanged}
            onChange={(e) => patch({ onlyChanged: e.target.checked })}
            className="h-4 w-4 rounded border-neutral-300"
          />
          Belum disimpan
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
        <p role="status" aria-live="polite">
          Menampilkan {visible.length} dari {variants.length} variant
          {hiddenChanged > 0 && (
            <span className="ml-1 font-medium text-amber-700">
              · {hiddenChanged} perubahan tersembunyi oleh filter (tetap ikut disimpan)
            </span>
          )}
        </p>
        {filterActive && (
          <button
            type="button"
            onClick={() => setFilter(EMPTY_VARIANT_FILTER)}
            className="font-semibold text-neutral-600 underline hover:text-neutral-900"
          >
            Reset pencarian &amp; filter
          </button>
        )}
      </div>

      {visible.length === 0 ? (
        <div role="status" className="flex flex-col items-center gap-2 rounded-lg bg-neutral-50 py-8 text-center">
          <SearchX className="h-6 w-6 text-neutral-300" />
          <p className="text-sm font-medium text-neutral-700">Tidak ada variant yang sesuai</p>
          <p className="text-xs text-neutral-500">Ubah kata kunci atau filter untuk melihat variant lain.</p>
          <button
            type="button"
            onClick={() => setFilter(EMPTY_VARIANT_FILTER)}
            className="mt-1 rounded-full border border-neutral-200 bg-white px-4 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
          >
            Reset pencarian &amp; filter
          </button>
        </div>
      ) : (
        <div className="max-h-72 overflow-y-auto rounded-lg border border-neutral-100">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-neutral-50 text-xs text-neutral-500">
              <tr>
                <th className="px-3 py-2 font-medium">SKU</th>
                <th className="px-3 py-2 font-medium">Warna</th>
                <th className="px-3 py-2 font-medium">Ukuran</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 text-right font-medium">Stok Tersimpan</th>
                <th className="px-3 py-2 font-medium">Stok Baru</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((v) => {
                const draft = drafts[v.variantId];
                const changed = changedIds.has(v.variantId);
                const invalid = invalidIds.has(v.variantId);
                const serverError = errors[v.variantId];
                return (
                  <tr
                    key={v.variantId}
                    data-variant-id={v.variantId}
                    onClick={() => onSelect(v.variantId)}
                    className={cn(
                      "cursor-pointer border-t border-neutral-100 hover:bg-neutral-50",
                      selectedId === v.variantId && "bg-neutral-50",
                      changed && "bg-amber-50/60"
                    )}
                  >
                    <td className="break-all px-3 py-2 font-medium text-neutral-900">{v.sku || "(tanpa SKU)"}</td>
                    <td className="px-3 py-2">{v.warna}</td>
                    <td className="px-3 py-2">{v.ukuran}</td>
                    <td className="px-3 py-2">
                      <span className="flex items-center gap-1.5 text-xs text-neutral-600">
                        <span className={cn("h-2 w-2 rounded-full", STATUS_DOT[v.status])} />
                        {STATUS_LABEL[v.status]}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-semibold">{v.stok}</td>
                    <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={draft ?? String(v.stok)}
                        disabled={isSaving}
                        onChange={(e) => handleInput(v.variantId, e.target.value)}
                        onFocus={() => onSelect(v.variantId)}
                        aria-label={`Stok baru ${v.sku || ""} ${v.warna} ${v.ukuran}`.replace(/\s+/g, " ").trim()}
                        aria-invalid={invalid || undefined}
                        className={cn(
                          "w-24 rounded-md border px-2 py-1.5 text-sm outline-none focus:border-neutral-400 disabled:opacity-50",
                          invalid ? "border-red-400 bg-red-50" : "border-neutral-200"
                        )}
                      />
                      {invalid && <p className="mt-1 text-[11px] text-red-600">Stok wajib diisi (angka bulat ≥ 0)</p>}
                      {serverError && <p className="mt-1 text-[11px] text-red-600">{serverError}</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-neutral-500">
          {changedIds.size > 0
            ? `${changedIds.size} variant diubah, belum disimpan`
            : "Belum ada perubahan stok"}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onDiscardAll}
            disabled={isSaving || changedIds.size === 0}
            className="rounded-full border border-neutral-200 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-40"
          >
            Batalkan Perubahan
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={isSaving || changedIds.size === 0}
            className="rounded-full bg-neutral-900 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-40"
          >
            {isSaving ? "Menyimpan..." : `Simpan Perubahan${changedIds.size > 0 ? ` (${changedIds.size})` : ""}`}
          </button>
        </div>
      </div>
    </section>
  );
}
