import type { Metadata } from "next";
import { Container } from "@/components/ui/Container";
import { CategoryGrid } from "@/features/home/components/CategoryGrid";
import { ProductShopView } from "@/features/product/components/ProductShopView";
import { productService } from "@/services/productService";
import { categoryService } from "@/services/categoryService";
import { parseFilterFromRecord } from "@/features/product/utils/filterQuery";

export const metadata: Metadata = {
  title: "Produk",
  description: "Jelajahi seluruh koleksi produk NutWear dengan filter kategori, ukuran, warna, dan harga.",
};

interface ProdukPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ProdukPage({ searchParams }: ProdukPageProps) {
  const rawParams = await searchParams;
  const rawSearch = rawParams.search;
  const search = (Array.isArray(rawSearch) ? rawSearch[0] : rawSearch)?.trim() || undefined;
  // Filter (kategori, ukuran, warna, newArrival) dibaca dari URL — skema yang sama dengan
  // filter di search bar Navbar (lihat features/product/utils/filterQuery.ts).
  const urlFilter = parseFilterFromRecord(rawParams);

  const [{ items: products }, categories] = await Promise.all([
    productService.getAll({ pageSize: 100, search }),
    categoryService.getAll().catch(() => []),
  ]);

  return (
    <>
      <CategoryGrid />
      <Container className="pb-2 pt-2">
        {/* key = keyword + filter dari URL: saat user mencari/menerapkan filter lagi dari Navbar,
            state filter di dalam ProductShopView diinisialisasi ulang dari URL baru
            (sebelumnya keyword lama tertinggal di state karena hanya dipakai sebagai nilai awal). */}
        <ProductShopView
          key={JSON.stringify([search ?? "", urlFilter])}
          products={products}
          categories={categories}
          initialSearch={search ?? ""}
          initialKategoriIds={urlFilter.kategoriIds}
          initialUkuran={urlFilter.ukuran}
          initialWarna={urlFilter.warna}
          initialNewArrival={urlFilter.newArrival}
          itemAlign="start"
          syncFiltersToUrl
        />
      </Container>
    </>
  );
}
