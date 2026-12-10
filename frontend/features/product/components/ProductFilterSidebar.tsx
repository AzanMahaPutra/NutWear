import { FilterCheckboxGroup } from "@/components/shared/FilterCheckboxGroup";
import { ColorFilterDropdown } from "@/features/product/components/ColorFilterDropdown";
import { AVAILABLE_SIZES, ProductFilterState } from "@/features/product/types/filter";
import { ProductColor, Category } from "@/types/product";
import { cn } from "@/utils/cn";

interface ProductFilterSidebarProps {
  filter: ProductFilterState;
  categories: Category[];
  availableColors: ProductColor[];
  onToggleKategori: (id: string) => void;
  onToggleUkuran: (value: string) => void;
  onToggleWarna: (value: string) => void;
  onToggleNewArrival: () => void;
  onReset: () => void;
  className?: string;
}

/**
 * Sidebar filter halaman Produk: Kategori, Ukuran, Warna, New Arrival.
 * Dipisah dari page.tsx supaya reusable & mudah diuji sendiri.
 */
export function ProductFilterSidebar({
  filter,
  categories,
  availableColors,
  onToggleKategori,
  onToggleUkuran,
  onToggleWarna,
  onToggleNewArrival,
  onReset,
  className,
}: ProductFilterSidebarProps) {
  return (
    <aside className={cn("w-full shrink-0 lg:w-64", className)}>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-base font-bold text-neutral-900">Filter</h3>
        <button type="button" onClick={onReset} className="text-xs font-medium text-neutral-500 hover:text-neutral-900">
          Reset
        </button>
      </div>

      <FilterCheckboxGroup
        title="Status"
        options={[{ value: "new_arrival", label: "New Arrival" }]}
        selected={filter.newArrival ? ["new_arrival"] : []}
        onChange={onToggleNewArrival}
      />

      <FilterCheckboxGroup
        title="Kategori"
        options={categories.map((c) => ({ value: c.id, label: c.namaKategori }))}
        selected={filter.kategoriIds}
        onChange={onToggleKategori}
      />

      <FilterCheckboxGroup
        title="Ukuran"
        options={AVAILABLE_SIZES.map((s) => ({ value: s, label: s }))}
        selected={filter.ukuran}
        onChange={onToggleUkuran}
      />

      <ColorFilterDropdown options={availableColors} selected={filter.warna} onToggle={onToggleWarna} />
    </aside>
  );
}
