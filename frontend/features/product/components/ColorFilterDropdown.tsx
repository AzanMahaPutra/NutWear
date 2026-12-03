"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { ProductColor } from "@/types/product";
import { matchesColorQuery } from "@/utils/colorFilter";
import { cn } from "@/utils/cn";

interface ColorFilterDropdownProps {
  options: ProductColor[];
  /** Nilai warna terpilih (ProductColor.code). Disimpan oleh pemanggil, bukan di komponen ini. */
  selected: string[];
  onToggle: (value: string) => void;
}

/**
 * Filter warna berbentuk dropdown berisi checkbox (multi-select) + kolom pencarian
 * berdasarkan nama warna atau color ID (kode angka di depan nama, mis. "65").
 *
 * - Pencarian hanya menyaring daftar pilihan; warna yang sudah dicentang tidak dihapus.
 * - State terpilih ada di pemanggil, jadi tetap utuh saat dropdown dibuka/ditutup.
 * - Panel mengembang di alur layout (bukan absolute) agar tidak terpotong di Modal filter mobile.
 */
export function ColorFilterDropdown({ options, selected, onToggle }: ColorFilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const visibleOptions = useMemo(
    () => options.filter((c) => matchesColorQuery(c.code, query)),
    [options, query]
  );

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div className="border-b border-neutral-100 py-5" ref={rootRef}>
      <h4 className="mb-3 text-sm font-semibold text-neutral-900">Warna</h4>

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-center justify-between rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-700 hover:border-neutral-400"
      >
        <span className="truncate">
          {selected.length > 0 ? `${selected.length} warna dipilih` : "Pilih warna"}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-neutral-500 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div id={panelId} className="mt-2 rounded-md border border-neutral-200 bg-white p-2 shadow-sm">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama atau ID warna"
              aria-label="Cari warna berdasarkan nama atau ID"
              className="w-full rounded-md border border-neutral-300 py-1.5 pl-8 pr-2 text-sm text-neutral-800 outline-none focus:border-neutral-900"
            />
          </div>

          {options.length === 0 ? (
            <p className="px-2 py-3 text-center text-sm text-neutral-500">Belum ada warna tersedia.</p>
          ) : visibleOptions.length === 0 ? (
            <p className="px-2 py-3 text-center text-sm text-neutral-500" role="status">
              Warna &ldquo;{query.trim()}&rdquo; tidak ditemukan.
            </p>
          ) : (
            <ul className="max-h-56 space-y-1 overflow-y-auto pr-1">
              {visibleOptions.map((color) => {
                const isChecked = selected.includes(color.code);
                return (
                  <li key={color.code}>
                    <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-neutral-700 hover:bg-neutral-50">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => onToggle(color.code)}
                        className="h-4 w-4 rounded border-neutral-300 accent-neutral-900"
                      />
                      <span
                        className={cn("h-4 w-4 shrink-0 rounded-full border", isChecked && "ring-1 ring-neutral-900 ring-offset-1")}
                        style={{ backgroundColor: color.hex }}
                      />
                      <span className="flex-1 truncate">{color.code}</span>
                      {isChecked && <Check className="h-3.5 w-3.5 shrink-0 text-neutral-900" />}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
