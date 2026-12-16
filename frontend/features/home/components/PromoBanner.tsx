import Link from "next/link";
import Image from "next/image";
import { Banner, HeadingLevel, SizeOption } from "@/services/bannerService";
import { formatCurrency } from "@/utils/formatCurrency";
import { formatDate } from "@/utils/formatDate";
import { getBannerImageStyle, normalizeOverlayOpacity } from "@/utils/bannerImage";
import { ROUTES } from "@/constants/routes";

const HEADING_TEXT_SIZE: Record<HeadingLevel, string> = {
  h1: "text-3xl sm:text-4xl md:text-5xl lg:text-6xl",
  h2: "text-2xl sm:text-3xl md:text-4xl lg:text-5xl",
  h3: "text-xl sm:text-2xl md:text-3xl lg:text-4xl",
  h4: "text-lg sm:text-xl md:text-2xl lg:text-3xl",
  h5: "text-base sm:text-lg md:text-xl",
  h6: "text-sm md:text-base",
};

const WEIGHT_CLASS: Record<string, string> = {
  normal: "font-normal",
  medium: "font-medium",
  semibold: "font-semibold",
  bold: "font-bold",
};

const LOGO_SIZE_PX: Record<SizeOption, number> = { small: 32, medium: 48, large: 72 };
const CTA_SIZE_CLASS: Record<SizeOption, string> = {
  small: "px-4 py-2 text-xs",
  medium: "px-6 py-3 text-sm",
  large: "px-8 py-4 text-base",
};

/** Data minimum yang dibutuhkan tampilan banner (Banner dari API, atau draft form admin). */
export type PromoBannerData = Pick<
  Banner,
  | "backgroundImageUrl"
  | "imageAdjustment"
  | "overlayOpacity"
  | "brand"
  | "title"
  | "subtitle"
  | "priceNormal"
  | "priceBeforeDiscount"
  | "pricePromo"
  | "limitedOffer"
  | "ctaEnabled"
  | "cta"
>;

/**
 * Tampilan visual banner (tanpa link). Satu-satunya implementasi — dipakai oleh
 * PromoBanner di Beranda dan oleh preview realtime di modal admin, sehingga
 * struktur, posisi gambar, dan zoom selalu sama.
 */
export function PromoBannerView({ banner }: { banner: PromoBannerData }) {
  const { title, subtitle, brand, priceNormal, priceBeforeDiscount, pricePromo, limitedOffer, cta } = banner;
  const overlayOpacity = normalizeOverlayOpacity(banner.overlayOpacity);

  return (
    <div className="relative isolate min-h-[440px] w-full overflow-hidden bg-neutral-800 sm:min-h-[520px] md:min-h-[600px] lg:min-h-[700px] xl:min-h-[780px]">
      <Image
        src={banner.backgroundImageUrl}
        alt={title.text}
        fill
        sizes="100vw"
        className="object-cover"
        style={getBannerImageStyle(banner.imageAdjustment)}
        // blob: = file yang baru dipilih admin di form (preview sebelum disimpan).
        unoptimized={banner.backgroundImageUrl.startsWith("blob:")}
      />
      {/* Overlay peredup: di atas gambar, di bawah teks (teks tetap tajam). */}
      {overlayOpacity > 0 && (
        <div
          aria-hidden="true"
          data-testid="banner-overlay"
          className="pointer-events-none absolute inset-0 z-[1] h-full w-full bg-black"
          style={{ opacity: overlayOpacity / 100 }}
        />
      )}
      <div
        className="relative z-[2] flex min-h-[440px] w-full flex-col justify-center gap-3 px-5 py-10 text-white sm:min-h-[520px] sm:px-8 sm:py-16 md:min-h-[600px] md:px-16 lg:min-h-[700px] xl:min-h-[780px]"
        style={{
          maxWidth: title.maxWidth ? `min(100%, ${title.maxWidth}px)` : "min(100%, 480px)",
        }}
      >
        {brand.logoUrl ? (
          <Image
            src={brand.logoUrl}
            alt={brand.name ?? "Brand"}
            width={LOGO_SIZE_PX[brand.logoSize]}
            height={LOGO_SIZE_PX[brand.logoSize]}
            className="object-contain"
          />
        ) : (
          brand.name && <span className="text-sm font-semibold uppercase tracking-wide text-white/80">{brand.name}</span>
        )}

        <span
          className={`${HEADING_TEXT_SIZE[title.heading]} ${WEIGHT_CLASS[title.weight]}`}
          style={{ color: title.color }}
        >
          {title.text}
        </span>

        {subtitle.text && subtitle.heading && subtitle.weight && (
          <span
            className={`${HEADING_TEXT_SIZE[subtitle.heading]} ${WEIGHT_CLASS[subtitle.weight]}`}
            style={{ color: subtitle.color ?? undefined }}
          >
            {subtitle.text}
          </span>
        )}

        {(() => {
          const mainPrice =
            pricePromo && pricePromo.value > 0 && pricePromo.value !== priceNormal.value
              ? pricePromo
              : priceNormal;

          return (
            <div className="flex items-baseline gap-3">
              <span className={`${HEADING_TEXT_SIZE[mainPrice.heading]} font-bold`} style={{ color: mainPrice.color }}>
                {formatCurrency(mainPrice.value)}
              </span>
              {priceBeforeDiscount && priceBeforeDiscount.value > 0 && (
                <span
                  className={`${HEADING_TEXT_SIZE[priceBeforeDiscount.heading]} line-through`}
                  style={{ color: priceBeforeDiscount.color }}
                >
                  {formatCurrency(priceBeforeDiscount.value)}
                </span>
              )}
            </div>
          );
        })()}

        {limitedOffer && (
          <span className={`${HEADING_TEXT_SIZE[limitedOffer.heading]} font-medium`} style={{ color: limitedOffer.color }}>
            Berlaku {formatDate(limitedOffer.startDate)} – {formatDate(limitedOffer.endDate)}
          </span>
        )}

        {banner.ctaEnabled !== false && (
          <span
            className={`mt-2 w-fit font-semibold transition-transform hover:scale-105 ${CTA_SIZE_CLASS[cta.size]}`}
            style={{ backgroundColor: cta.bgColor, color: cta.textColor, borderRadius: cta.radius }}
          >
            {cta.text}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Banner promo di Beranda — kontennya berasal sepenuhnya dari Banner Builder API
 * (brand, judul/sub judul, harga normal/sebelum diskon/promo, limited offer, CTA).
 */
export function PromoBanner({ banner }: { banner: Banner }) {
  const content = <PromoBannerView banner={banner} />;
  // CTA ON: seluruh banner mengarah ke link CTA (perilaku lama). CTA OFF: link CTA tidak dipakai;
  // banner mengarah ke Produk Tujuan bila dipilih admin.
  const productHref = banner.targetProduct?.slug ? ROUTES.produkDetail(banner.targetProduct.slug) : null;
  const href = banner.ctaEnabled !== false ? banner.cta.link : productHref;
  return href ? <Link href={href}>{content}</Link> : content;
}
