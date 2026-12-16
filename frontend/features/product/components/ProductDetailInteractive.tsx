"use client";

import { useState } from "react";
import { Product } from "@/types/product";
import { ProductGallery } from "@/features/product/components/ProductGallery";
import { ProductPurchasePanel } from "@/features/product/components/ProductPurchasePanel";
import { getDefaultColor } from "@/utils/productCover";

/**
 * Menyatukan galeri foto (grid 2 kolom, foto utama berubah sesuai warna) di kolom
 * kiri, dengan panel pembelian (pemilih warna) di kolom kanan — keduanya perlu
 * berbagi state `selectedColor` yang sama, jadi diangkat ke sini.
 *
 * Warna awal = warna Cover Produk pilihan admin (supaya foto utama awal = cover); produk lama tanpa
 * cover memakai warna pertama seperti sebelumnya.
 */
export function ProductDetailInteractive({ product }: { product: Product }) {
  const [selectedColor, setSelectedColor] = useState(() =>
    getDefaultColor(
      product.images,
      (product.colors ?? []).map((c) => c.code)
    )
  );

  return (
    <>
      <ProductGallery
        images={product.images}
        productName={product.namaProduk}
        productSlug={product.slug}
        selectedColor={selectedColor}
      />
      <ProductPurchasePanel product={product} selectedColor={selectedColor} onSelectColor={setSelectedColor} />
    </>
  );
}
