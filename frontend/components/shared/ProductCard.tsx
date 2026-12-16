import Link from "next/link";
import Image from "next/image";
import { Product } from "@/types/product";
import { ROUTES } from "@/constants/routes";
import { formatCurrency } from "@/utils/formatCurrency";
import { formatSoldCount } from "@/utils/formatSoldCount";
import { getPromoPeriodLabel, isPromoActive } from "@/utils/promo";
import { RatingStars } from "@/components/ui/RatingStars";
import { cn } from "@/utils/cn";
import { enrichProduct } from "@/utils/enrichProduct";
import { getSizeRangeLabel } from "@/utils/sizeRange";
import { getGenderLabel, getPrimaryGender, shouldShowUniseksBadge } from "@/utils/gender";
import { getCoverUrl } from "@/utils/productCover";

interface ProductCardProps {
  product: Product;
  className?: string;
}

/**
 * Kartu produk reusable — dipakai di Beranda (rail), halaman Produk (grid),
 * Wishlist, dan Related Product di Detail Produk.
 * Field yang tidak ada di skema database (colors, fiturSingkat) di-derive lewat
 * enrichProduct/tampil kondisional supaya komponen tetap aman dipakai dengan
 * data API sungguhan maupun data yang belum lengkap. `rating`/`reviewCount`/
 * `totalTerjual` SUDAH dihitung backend (lihat productService.attachRatingAndSold)
 * dari data Review & Order yang sesungguhnya.
 *
 * UPDATE — Card Produk: Rating & Total Terjual, berguna bagi calon pembeli.
 *
 * UPDATE — Gender Produk jadi Multi Select. Info gender ("Pria | S-3XL", dst.)
 * dikembalikan ke Card Produk (bukan dihapus), digabung dengan rentang ukuran
 * di baris yang sama. Kalau Admin memilih lebih dari satu gender, baris ini
 * hanya menampilkan gender utama (prioritas Pria > Wanita > Uniseks, lihat
 * utils/gender.ts) supaya Card tetap ringkas; kalau produk juga ditandai
 * Uniseks selain Pria/Wanita, badge kecil "Uniseks" muncul di bawah harga.
 * Urutan tampilan: Gambar -> Pilihan Warna -> Gender | Ukuran -> Rating +
 * Total Terjual -> Nama Produk -> Harga (+ badge Uniseks bila ada).
 *
 * UPDATE 02 — Periode Promo & Klik Card.
 * - Periode promo (promoMulai/promoSelesai) tampil sebagai satu baris kecil tepat di
 *   bawah baris harga, karena informasinya berkaitan langsung dengan harga coret/promo.
 *   Teks dibentuk `getPromoPeriodLabel` (utils/promo.ts): hanya tampil kalau data valid,
 *   promo aktif atau belum dimulai; promo berakhir / tanpa periode tidak menampilkan apa-apa.
 *   Harga & status promo tetap memakai `isPromoActive` seperti sebelumnya (tidak berubah).
 * - Seluruh card adalah SATU <Link> Next.js (semantic anchor), jadi bisa dibuka dengan
 *   mouse, keyboard (Tab + Enter), dan touch. Tidak ada overlay/z-index/pointer-events yang
 *   menutupi link. Penyebab bug "card tidak bisa diklik mouse" BUKAN di sini melainkan di
 *   ProductSlider (lihat komentar di sana). Kalau suatu saat card diberi tombol aksi
 *   (mis. wishlist), tombol itu jangan ditaruh DI DALAM <Link> ini (nested interactive =
 *   HTML tidak valid); taruh sebagai elemen sibling absolut di wrapper luar.
 */
export function ProductCard({ product: rawProduct, className }: ProductCardProps) {
  const product = enrichProduct(rawProduct);
  const cover = getCoverUrl(product.images) ?? undefined;
  const colors = product.colors ?? [];
  const mainColor = colors[0];
  const sizeRangeLabel = getSizeRangeLabel(product.variants);
  const genderLabel = getGenderLabel(getPrimaryGender(product.genders));
  const genderSizeLabel = sizeRangeLabel ? `${genderLabel} | ${sizeRangeLabel}` : genderLabel;
  const showUniseksBadge = shouldShowUniseksBadge(product.genders);
  const rating = product.rating ?? 0;
  const totalTerjual = product.totalTerjual ?? 0;
  const promoPeriod = getPromoPeriodLabel(product);

  return (
    <Link
      href={ROUTES.produkDetail(product.slug)}
      className={cn(
        "group block rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-neutral-900",
        className
      )}
    >
      <div className="relative mb-3 aspect-[3/4] overflow-hidden rounded-lg bg-neutral-50">
        {cover && (
          <Image
            src={cover}
            alt={product.namaProduk}
            fill
            sizes="(min-width: 1024px) 25vw, 50vw"
            className="object-cover transition-transform duration-300 group-hover:scale-105"
          />
        )}
        {product.isNewArrival && (
          <span className="absolute left-2 top-2 rounded bg-neutral-900/90 px-2 py-1 text-[10px] font-semibold text-white">
            New Arrival
          </span>
        )}
        {product.isBestseller && (
          <span className="absolute bottom-2 left-2 rounded bg-white/90 px-2 py-1 text-[10px] font-semibold text-neutral-800">
            Best Seller
          </span>
        )}
      </div>

      {colors.length > 0 && (
        <div className="mb-1.5 flex items-center gap-1.5">
          {colors.slice(0, 8).map((color) => (
            <span
              key={color.code}
              className={cn(
                "h-3.5 w-3.5 rounded-full border",
                color.code === mainColor?.code ? "ring-1 ring-neutral-900 ring-offset-1" : "border-neutral-200"
              )}
              style={{ backgroundColor: color.hex }}
            />
          ))}
        </div>
      )}

      <p className="mb-1 text-xs text-neutral-500">{genderSizeLabel}</p>

      <div className="mb-1 flex min-w-0 items-center gap-1.5">
        <RatingStars rating={rating} size="sm" />
        <span className="text-xs text-neutral-300">•</span>
        <span className="truncate text-xs text-neutral-500">{formatSoldCount(totalTerjual)} Terjual</span>
      </div>

      <h3 className="mb-1 line-clamp-2 text-sm font-medium text-neutral-900">{product.namaProduk}</h3>

      <div className="flex items-center gap-2">
        {isPromoActive(product) && product.hargaPromo != null ? (
          <>
            <span className="text-xs text-neutral-400 line-through">{formatCurrency(product.harga)}</span>
            <span className="text-sm font-semibold" style={{ color: product.hargaPromoColor || "#dc2626" }}>
              {formatCurrency(product.hargaPromo)}
            </span>
          </>
        ) : (
          <span className="text-sm font-semibold text-neutral-900">{formatCurrency(product.harga)}</span>
        )}
      </div>

      {promoPeriod && (
        <p
          className={cn(
            "mt-0.5 text-[11px] leading-snug",
            promoPeriod.status === "active" ? "text-neutral-500" : "text-neutral-400"
          )}
        >
          {promoPeriod.text}
        </p>
      )}

      {showUniseksBadge && (
        <span className="mt-1.5 inline-flex w-fit items-center rounded-full border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[10px] font-medium text-neutral-600">
          Uniseks
        </span>
      )}
    </Link>
  );
}
