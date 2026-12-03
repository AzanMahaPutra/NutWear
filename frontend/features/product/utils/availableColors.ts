import { Product, ProductColor } from "@/types/product";
import { enrichProduct } from "@/utils/enrichProduct";

/**
 * Daftar warna unik dari varian produk — dipakai ProductShopView dan filter di search bar Navbar
 * supaya pilihan warna selalu sama. Dedupe tanpa membedakan huruf besar/kecil (konsisten dengan
 * logika filter warna di applyProductFilter), diurutkan numerik agar daftar stabil.
 */
export function deriveAvailableColors(products: Product[]): ProductColor[] {
  const map = new Map<string, ProductColor>();
  products.forEach((p) =>
    enrichProduct(p).colors?.forEach((c) => {
      const key = c.code.trim().toLowerCase();
      if (!map.has(key)) map.set(key, c);
    })
  );
  return Array.from(map.values()).sort((a, b) =>
    a.code.localeCompare(b.code, "id", { numeric: true, sensitivity: "base" })
  );
}
