"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, UseFormRegisterReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { FormInput } from "@/components/ui/FormInput";
import { Banner, BannerFormPayload } from "@/services/bannerService";
import { useAdminBannerStore } from "@/stores/adminBannerStore";
import { useAdminProductStore } from "@/stores/adminProductStore";
import { useToastStore } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { cn } from "@/utils/cn";
import { BannerPreview } from "@/features/admin/components/BannerPreview";
import type { PromoBannerData } from "@/features/home/components/PromoBanner";
import {
  DEFAULT_IMAGE_ADJUSTMENT,
  DEFAULT_OVERLAY_OPACITY,
  IMAGE_ADJUSTMENT_LIMITS,
  OVERLAY_OPACITY_LIMITS,
  normalizeImageAdjustment,
  normalizeOverlayOpacity,
} from "@/utils/bannerImage";
import { detectImageBrightness } from "@/utils/imageBrightness";
import { useFormDraft, DraftAlertBanner, DraftSaveIndicator } from "@/hooks/useFormDraft";

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;
const WEIGHTS = ["normal", "medium", "semibold", "bold"] as const;
const SIZES = ["small", "medium", "large"] as const;

const HEADING_LABEL: Record<(typeof HEADINGS)[number], string> = {
  h1: "H1 — Sangat Besar",
  h2: "H2 — Besar",
  h3: "H3 — Sedang Besar",
  h4: "H4 — Sedang",
  h5: "H5 — Kecil",
  h6: "H6 — Sangat Kecil",
};
const WEIGHT_LABEL: Record<(typeof WEIGHTS)[number], string> = {
  normal: "Normal",
  medium: "Medium",
  semibold: "Semibold",
  bold: "Bold",
};
const SIZE_LABEL: Record<(typeof SIZES)[number], string> = {
  small: "Small",
  medium: "Medium",
  large: "Large",
};

const bannerFieldsSchema = z.object({
  brandName: z.string().optional(),
  brandLogoSize: z.enum(SIZES).optional(),

  titleText: z.string().min(1, "Judul wajib diisi"),
  titleColor: z.string().optional(),
  titleHeading: z.enum(HEADINGS).optional(),
  titleWeight: z.enum(WEIGHTS).optional(),
  titleMaxWidth: z.coerce.number().min(300).max(1200).optional(),

  subtitleText: z.string().optional(),
  subtitleColor: z.string().optional(),
  subtitleHeading: z.enum(HEADINGS).optional(),
  subtitleWeight: z.enum(WEIGHTS).optional(),

  priceNormal: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.coerce.number({
      required_error: "Harga normal wajib diisi",
      invalid_type_error: "Harga normal wajib diisi",
    }).min(0, "Harga tidak boleh negatif")
  ),
  priceNormalColor: z.string().optional(),
  priceNormalHeading: z.enum(HEADINGS).optional(),

  priceBeforeDiscount: z.union([z.coerce.number().min(0), z.literal("")]).optional(),
  priceBeforeDiscountColor: z.string().optional(),
  priceBeforeDiscountHeading: z.enum(HEADINGS).optional(),

  pricePromo: z.union([z.coerce.number().min(0), z.literal("")]).optional(),
  pricePromoColor: z.string().optional(),
  pricePromoHeading: z.enum(HEADINGS).optional(),

  offerStartDate: z.string().optional(),
  offerEndDate: z.string().optional(),
  offerColor: z.string().optional(),
  offerHeading: z.enum(HEADINGS).optional(),

  ctaBgColor: z.string().optional(),
  ctaTextColor: z.string().optional(),
  ctaRadius: z.coerce.number().optional(),
  ctaSize: z.enum(SIZES).optional(),

  isActive: z.boolean().optional(),

  /** Pengaturan tampilan gambar latar (posisi % & zoom) — file gambar asli tidak diubah. */
  imagePositionX: z.coerce.number().min(0).max(100).optional(),
  imagePositionY: z.coerce.number().min(0).max(100).optional(),
  imageScale: z.coerce.number().min(1).max(3).optional(),
  /** Kegelapan overlay (peredup background), 0–100 (%). */
  overlayOpacity: z.coerce.number().min(0).max(100).optional(),

  /** Produk tujuan saat banner diklik user di Hero Banner Beranda. Kosong = tidak ada aksi klik. */
  productId: z.string().optional(),
});

/**
 * Aturan CTA dipisah lalu di-intersection supaya errornya tampil bersamaan dengan error field lain
 * (superRefine pada satu objek baru berjalan setelah semua field lain valid).
 */
const ctaSchema = z
  .object({
    ctaEnabled: z.boolean(),
    ctaText: z.string().optional(),
    ctaLink: z.string().optional(),
    ctaRadius: z.coerce.number().optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.ctaEnabled) return;
    const fail = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    if (!v.ctaText?.trim()) fail("ctaText", "Teks tombol wajib diisi");
    if (!v.ctaLink?.trim()) fail("ctaLink", "Link tombol wajib diisi");
    if ((v.ctaRadius ?? 0) < 0) fail("ctaRadius", "Radius tidak boleh negatif");
  });

const bannerSchema = z.intersection(bannerFieldsSchema, ctaSchema);

type BannerFormValues = z.infer<typeof bannerSchema>;

/**
 * Warna teks harga:
 * - Jika ada diskon (Harga Sebelum Diskon terisi): merah #dc2626 (rgb 220, 38, 38).
 * - Jika tidak ada diskon (Harga Sebelum Diskon kosong): putih #ffffff (rgb 255, 255, 255).
 * - Harga Sebelum Diskon (coret) default: #737373.
 */
const COLOR_PRICE_RED = "#dc2626"; // rgb(220, 38, 38)
const COLOR_PRICE_WHITE = "#ffffff"; // rgb(255, 255, 255)
const DEFAULT_BEFORE_DISCOUNT_COLOR = "#737373";

const hasPriceValue = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== "";

function defaultsFrom(initialData?: Banner): Partial<BannerFormValues> {
  if (!initialData) {
    return {
      brandLogoSize: "medium",
      titleColor: "#ffffff",
      titleHeading: "h2",
      titleWeight: "bold",
      titleMaxWidth: 480,
      subtitleColor: "#404040",
      subtitleHeading: "h5",
      subtitleWeight: "normal",
      priceNormalColor: COLOR_PRICE_WHITE,
      priceNormalHeading: "h4",
      priceBeforeDiscountColor: DEFAULT_BEFORE_DISCOUNT_COLOR,
      priceBeforeDiscountHeading: "h5",
      pricePromoColor: COLOR_PRICE_WHITE,
      pricePromoHeading: "h3",
      offerColor: "#dc2626",
      offerHeading: "h6",
      ctaEnabled: true,
      ctaText: "Belanja Sekarang",
      ctaBgColor: "#111111",
      ctaTextColor: "#ffffff",
      ctaRadius: 9999,
      ctaSize: "medium",
      isActive: true,
      productId: "",
      imagePositionX: DEFAULT_IMAGE_ADJUSTMENT.positionX,
      imagePositionY: DEFAULT_IMAGE_ADJUSTMENT.positionY,
      imageScale: DEFAULT_IMAGE_ADJUSTMENT.scale,
      overlayOpacity: DEFAULT_OVERLAY_OPACITY,
    };
  }

  // Banner lama tanpa pengaturan -> default (tampilan sama seperti sebelumnya).
  const adjustment = normalizeImageAdjustment(initialData.imageAdjustment);

  // Jika pricePromo sama dengan priceNormal, kosongkan di form supaya edit priceNormal tidak tertimpa pricePromo lama.
  const hasDistinctPromo =
    initialData.pricePromo &&
    initialData.pricePromo.value > 0 &&
    initialData.pricePromo.value !== initialData.priceNormal.value;

  const hasDiscount = hasPriceValue(initialData.priceBeforeDiscount?.value);
  const defaultCalculatedColor = hasDiscount ? COLOR_PRICE_RED : COLOR_PRICE_WHITE;

  return {
    imagePositionX: adjustment.positionX,
    imagePositionY: adjustment.positionY,
    imageScale: adjustment.scale,
    overlayOpacity: normalizeOverlayOpacity(initialData.overlayOpacity),
    brandName: initialData.brand.name ?? "",
    brandLogoSize: initialData.brand.logoSize,
    titleText: initialData.title.text,
    titleColor: initialData.title.color,
    titleHeading: initialData.title.heading,
    titleWeight: initialData.title.weight,
    titleMaxWidth: initialData.title.maxWidth ?? 480,
    subtitleText: initialData.subtitle.text ?? "",
    subtitleColor: initialData.subtitle.color ?? "#404040",
    subtitleHeading: initialData.subtitle.heading ?? "h5",
    subtitleWeight: initialData.subtitle.weight ?? "normal",
    priceNormal: initialData.priceNormal.value,
    priceNormalColor: initialData.priceNormal.color || defaultCalculatedColor,
    priceNormalHeading: initialData.priceNormal.heading,
    priceBeforeDiscount: initialData.priceBeforeDiscount?.value ?? "",
    priceBeforeDiscountColor: initialData.priceBeforeDiscount?.color ?? DEFAULT_BEFORE_DISCOUNT_COLOR,
    priceBeforeDiscountHeading: initialData.priceBeforeDiscount?.heading ?? "h5",
    pricePromo: hasDistinctPromo ? initialData.pricePromo.value : "",
    pricePromoColor: initialData.pricePromo.color || defaultCalculatedColor,
    pricePromoHeading: initialData.pricePromo.heading,
    offerStartDate: initialData.limitedOffer?.startDate ?? "",
    offerEndDate: initialData.limitedOffer?.endDate ?? "",
    offerColor: initialData.limitedOffer?.color ?? "#dc2626",
    offerHeading: initialData.limitedOffer?.heading ?? "h6",
    ctaEnabled: initialData.ctaEnabled !== false,
    ctaText: initialData.cta.text ?? "",
    ctaLink: initialData.cta.link ?? "",
    ctaBgColor: initialData.cta.bgColor,
    ctaTextColor: initialData.cta.textColor,
    ctaRadius: initialData.cta.radius,
    ctaSize: initialData.cta.size,
    isActive: initialData.isActive,
    productId: initialData.targetProduct?.id ?? "",
  };
}

/**
 * Susun data banner untuk preview dari nilai form saat ini. Aturan fallback
 * disamakan dengan onSubmit + PromoBanner (promo kosong = Harga Normal, dst).
 */
function buildPreviewBanner(
  v: BannerFormValues,
  backgroundImageUrl: string,
  logoUrl: string | null
): PromoBannerData {
  const num = (x: unknown) => (x === "" || x === undefined || x === null || Number.isNaN(Number(x)) ? null : Number(x));
  const priceNormal = num(v.priceNormal) ?? 0;
  const pricePromo = num(v.pricePromo);
  const before = num(v.priceBeforeDiscount);

  return {
    backgroundImageUrl,
    imageAdjustment: normalizeImageAdjustment({
      positionX: v.imagePositionX,
      positionY: v.imagePositionY,
      scale: v.imageScale,
    }),
    overlayOpacity: normalizeOverlayOpacity(v.overlayOpacity),
    brand: { name: v.brandName || null, logoUrl, logoSize: v.brandLogoSize ?? "medium" },
    title: {
      text: v.titleText || "Judul banner",
      color: v.titleColor ?? "#111111",
      heading: v.titleHeading ?? "h2",
      weight: v.titleWeight ?? "bold",
      maxWidth: v.titleMaxWidth ? Number(v.titleMaxWidth) : 480,
    },
    subtitle: {
      text: v.subtitleText || null,
      color: v.subtitleColor ?? null,
      heading: v.subtitleHeading ?? "h5",
      weight: v.subtitleWeight ?? "normal",
    },
    priceNormal: {
      value: priceNormal,
      color: v.priceNormalColor || (hasPriceValue(v.priceBeforeDiscount) ? COLOR_PRICE_RED : COLOR_PRICE_WHITE),
      heading: v.priceNormalHeading ?? "h4",
    },
    priceBeforeDiscount:
      before === null
        ? null
        : {
            value: before,
            color: v.priceBeforeDiscountColor ?? DEFAULT_BEFORE_DISCOUNT_COLOR,
            heading: v.priceBeforeDiscountHeading ?? "h5",
          },
    pricePromo: {
      value: pricePromo ?? priceNormal,
      color: v.pricePromoColor || (hasPriceValue(v.priceBeforeDiscount) ? COLOR_PRICE_RED : COLOR_PRICE_WHITE),
      heading: v.pricePromoHeading ?? "h3",
    },
    limitedOffer:
      v.offerStartDate && v.offerEndDate
        ? {
            startDate: v.offerStartDate,
            endDate: v.offerEndDate,
            color: v.offerColor ?? "#dc2626",
            heading: v.offerHeading ?? "h6",
          }
        : null,
    ctaEnabled: v.ctaEnabled !== false,
    cta: {
      text: v.ctaText || "Belanja Sekarang",
      link: "", // di preview tidak perlu bisa diklik
      bgColor: v.ctaBgColor ?? "#111111",
      textColor: v.ctaTextColor ?? "#ffffff",
      radius: Number(v.ctaRadius ?? 9999),
      size: v.ctaSize ?? "medium",
    },
  };
}

function SliderField({
  label,
  valueLabel,
  register,
  min,
  max,
  step,
}: {
  label: string;
  valueLabel: string;
  register: UseFormRegisterReturn;
  min: number;
  max: number;
  step: number;
}) {
  return (
    <div className="w-full">
      <div className="mb-1 flex items-center justify-between">
        <label className="text-xs font-semibold text-neutral-600">{label}</label>
        <span className="text-xs tabular-nums text-neutral-500">{valueLabel}</span>
      </div>
      <input type="range" min={min} max={max} step={step} {...register} className="w-full cursor-pointer accent-neutral-900" />
    </div>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-neutral-200 p-4">
      <h4 className="mb-3 text-sm font-bold text-neutral-900">{title}</h4>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

function SelectField({
  label,
  register,
  options,
  labels,
}: {
  label: string;
  register: UseFormRegisterReturn;
  options: readonly string[];
  labels: Record<string, string>;
}) {
  return (
    <div className="w-full">
      <label className="mb-1 block text-xs font-semibold text-neutral-600">{label}</label>
      <select {...register} className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900">
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {labels[opt]}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ColorField({
  label,
  register,
}: {
  label: string;
  register: UseFormRegisterReturn;
}) {
  return (
    <div className="w-full">
      <label className="mb-1 block text-xs font-semibold text-neutral-600">{label}</label>
      <input type="color" {...register} className="h-9 w-full cursor-pointer rounded-lg border border-neutral-200 p-1" />
    </div>
  );
}

function ImagePicker({
  label,
  previewUrl,
  onPick,
  onRemove,
  required,
}: {
  label: string;
  previewUrl: string | null;
  onPick: (file: File | null) => void;
  onRemove?: () => void;
  required?: boolean;
}) {
  return (
    <div className="w-full">
      <label className="mb-1 block text-xs font-semibold text-neutral-600">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      <div className="flex items-center gap-3">
        {previewUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt={label} className="h-16 w-16 rounded-lg border border-neutral-200 object-cover" />
        )}
        <div className="flex flex-1 flex-col gap-1">
          <input
            type="file"
            accept="image/*"
            onChange={(e) => onPick(e.target.files?.[0] ?? null)}
            className="w-full text-xs text-neutral-500"
          />
          {previewUrl && onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="flex w-fit items-center gap-1 text-xs font-medium text-red-500 hover:underline"
            >
              <Trash2 className="h-3 w-3" /> Hapus gambar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function BannerForm({ initialData, onSuccess }: { initialData?: Banner; onSuccess: () => void }) {
  const addBanner = useAdminBannerStore((s) => s.addBanner);
  const updateBanner = useAdminBannerStore((s) => s.updateBanner);
  const showToast = useToastStore((s) => s.showToast);

  // Daftar produk untuk dropdown "Produk Tujuan" — diambil dari database produk
  // yang sama dengan halaman Manajemen Produk (di-cache di store, jadi tidak
  // fetch ulang kalau admin sudah pernah membuka halaman Produk).
  const products = useAdminProductStore((s) => s.products);
  const fetchProducts = useAdminProductStore((s) => s.fetchProducts);
  useEffect(() => {
    if (products.length === 0) fetchProducts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [backgroundImage, setBackgroundImage] = useState<File | null>(null);
  const [brandLogo, setBrandLogo] = useState<File | null>(null);
  const [removeBrandLogo, setRemoveBrandLogo] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BannerFormValues>({
    resolver: zodResolver(bannerSchema),
    defaultValues: defaultsFrom(initialData),
  });

  const itemId = initialData ? String(initialData.id) : "new";
  const formType = initialData ? "edit" : "create";

  const {
    hasDraft,
    draftEnvelope,
    restoredFiles,
    isSaving: isDraftSaving,
    lastSaved,
    saveDraft,
    clearDraft,
    discardDraft,
  } = useFormDraft<BannerFormValues>({
    entity: "banner",
    formType,
    itemId,
    onRestore: (draftData, files) => {
      reset({
        ...defaultsFrom(initialData),
        ...draftData,
      });
      if (files?.backgroundImage) {
        setBackgroundImage(files.backgroundImage);
      }
      if (files?.brandLogo) {
        setBrandLogo(files.brandLogo);
        setRemoveBrandLogo(false);
      }
    },
    onDiscard: () => {
      reset(defaultsFrom(initialData));
      setBackgroundImage(null);
      setBrandLogo(null);
      setRemoveBrandLogo(false);
    },
  });

  // Autosave saat form berubah
  useEffect(() => {
    const subscription = watch((value) => {
      saveDraft(value as BannerFormValues);
    });
    return () => subscription.unsubscribe();
  }, [watch, saveDraft]);

  // Deteksi kecerahan foto saat upload -> atur overlay otomatis (admin tetap bebas mengubahnya).
  const [autoOverlayNote, setAutoOverlayNote] = useState<string | null>(null);
  const detectTokenRef = useRef(0);

  async function autoAdjustOverlay(file: File) {
    const token = ++detectTokenRef.current;
    try {
      const result = await detectImageBrightness(file);
      if (token !== detectTokenRef.current) return; // admin sudah memilih file lain / mengubah manual
      setValue("overlayOpacity", result.suggestedOverlay, { shouldDirty: true, shouldTouch: true });
      setAutoOverlayNote(result.isBright ? "Otomatis disesuaikan karena foto terang" : null);
    } catch {
      // Gagal membaca gambar (format tak didukung dsb): biarkan nilai overlay apa adanya.
    }
  }

  function handlePickBackgroundImage(file: File | null) {
    setBackgroundImage(file);
    if (file) {
      saveDraft(watch(), { backgroundImage: file });
      void autoAdjustOverlay(file);
    }
  }

  function handlePickBrandLogo(file: File | null) {
    setBrandLogo(file);
    if (file) {
      setRemoveBrandLogo(false);
      saveDraft(watch(), { brandLogo: file });
    }
  }

  function handleRemoveBrandLogo() {
    setBrandLogo(null);
    setRemoveBrandLogo(true);
    saveDraft(watch(), { brandLogo: null });
  }

  // Lindungi proses pengiriman ke server jika admin merefresh atau menutup browser
  useEffect(() => {
    if (!isSubmitting) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Proses upload banner sedang berlangsung ke server. Jika Anda merefresh atau menutup halaman, proses upload akan gagal.";
      return e.returnValue;
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isSubmitting]);

  // Object URL dibuat sekali per file (bukan tiap render) — kalau tidak, setiap
  // gerakan slider membuat URL baru dan gambar preview akan berkedip/reload.
  const backgroundBlobUrl = useMemo(() => (backgroundImage ? URL.createObjectURL(backgroundImage) : null), [backgroundImage]);
  const logoBlobUrl = useMemo(() => (brandLogo ? URL.createObjectURL(brandLogo) : null), [brandLogo]);
  useEffect(() => () => { if (backgroundBlobUrl) URL.revokeObjectURL(backgroundBlobUrl); }, [backgroundBlobUrl]);
  useEffect(() => () => { if (logoBlobUrl) URL.revokeObjectURL(logoBlobUrl); }, [logoBlobUrl]);

  const backgroundPreview = backgroundBlobUrl ?? initialData?.backgroundImageUrl ?? null;
  const logoPreview = logoBlobUrl ?? (removeBrandLogo ? null : initialData?.brand.logoUrl ?? null);

  // watch() tanpa argumen = semua field; form re-render tiap perubahan -> preview realtime.
  const watched = watch();
  const adjustment = normalizeImageAdjustment({
    positionX: watched.imagePositionX,
    positionY: watched.imagePositionY,
    scale: watched.imageScale,
  });
  const overlayOpacity = normalizeOverlayOpacity(watched.overlayOpacity);
  const previewBanner = backgroundPreview ? buildPreviewBanner(watched, backgroundPreview, logoPreview) : null;

  /**
   * Otomatis ubah warna teks Harga Promo & Harga Normal:
   * - Saat diisi -> merah #dc2626 (rgb 220, 38, 38)
   * - Saat dikosongkan lagi -> putih #ffffff (rgb 255, 255, 255)
   */
  function syncBeforeDiscountColor(e: { target: { value: string } }) {
    const filledNow = hasPriceValue(e.target.value);
    const targetColor = filledNow ? COLOR_PRICE_RED : COLOR_PRICE_WHITE;
    setValue("pricePromoColor", targetColor, { shouldDirty: true });
    setValue("priceNormalColor", targetColor, { shouldDirty: true });
  }

  function syncPromoPriceColor(e: { target: { value: string } }) {
    const filledNow = hasPriceValue(e.target.value);
    const hasDiscount = hasPriceValue(watched.priceBeforeDiscount);
    const targetColor = filledNow || hasDiscount ? COLOR_PRICE_RED : COLOR_PRICE_WHITE;
    setValue("pricePromoColor", targetColor, { shouldDirty: true });
  }

  function setPosition(x: number, y: number) {
    setValue("imagePositionX", x, { shouldDirty: true, shouldTouch: true });
    setValue("imagePositionY", y, { shouldDirty: true, shouldTouch: true });
  }

  function setScale(scale: number) {
    setValue("imageScale", scale, { shouldDirty: true, shouldTouch: true });
  }

  /** Perubahan manual (slider/preset/reset) membatalkan keterangan "otomatis" & hasil deteksi yang masih berjalan. */
  function setOverlay(value: number) {
    detectTokenRef.current++;
    setAutoOverlayNote(null);
    setValue("overlayOpacity", value, { shouldDirty: true, shouldTouch: true });
  }

  function resetImageAdjustment() {
    setOverlay(DEFAULT_OVERLAY_OPACITY);
    setValue("imagePositionX", DEFAULT_IMAGE_ADJUSTMENT.positionX, { shouldDirty: true, shouldTouch: true });
    setValue("imagePositionY", DEFAULT_IMAGE_ADJUSTMENT.positionY, { shouldDirty: true, shouldTouch: true });
    setValue("imageScale", DEFAULT_IMAGE_ADJUSTMENT.scale, { shouldDirty: true, shouldTouch: true });
  }

  async function onSubmit(values: BannerFormValues) {
    try {
      const pricePromoValue =
        values.pricePromo === "" || values.pricePromo === undefined ? values.priceNormal : Number(values.pricePromo);

      const payload: Partial<BannerFormPayload> = {
        ...values,
        pricePromo: pricePromoValue,
        priceBeforeDiscount: values.priceBeforeDiscount === "" ? null : Number(values.priceBeforeDiscount),
        backgroundImage,
        brandLogo,
        removeBrandLogo,
      };
      // CTA OFF: radius yang tidak valid jangan sampai ditolak backend (field-nya terkunci).
      if (!values.ctaEnabled && !(Number.isInteger(values.ctaRadius) && Number(values.ctaRadius) >= 0)) {
        delete payload.ctaRadius;
      }

      if (initialData) {
        await updateBanner(initialData.id, payload);
        showToast("Banner berhasil diperbarui");
      } else {
        if (!backgroundImage) {
          showToast("Gambar latar banner wajib diupload", "error");
          return;
        }
        await addBanner(payload as BannerFormPayload);
        showToast("Banner berhasil ditambahkan");
      }
      clearDraft();
      onSuccess();
    } catch (err) {
      showToast(getApiErrorMessage(err), "error");
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* Preview realtime: di layar lebar menempel di kanan saat form di-scroll, di mobile tampil di atas. */}
      <div className="order-1 lg:order-2 lg:sticky lg:top-0 lg:self-start">
        {previewBanner ? (
          <BannerPreview banner={previewBanner} />
        ) : (
          <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-neutral-300 px-4 text-center text-sm text-neutral-500">
            Upload Gambar Latar untuk melihat preview banner.
          </div>
        )}
      </div>

      <div className="order-2 lg:order-1 space-y-4">
        {isSubmitting && (
          <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 animate-pulse">
            <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping" />
            <p className="font-semibold">
              Sedang mengunggah banner dan file gambar ke server... Mohon jangan menutup modal atau merefresh halaman agar proses tidak gagal.
            </p>
          </div>
        )}

        <DraftAlertBanner
          hasDraft={hasDraft}
          savedAt={draftEnvelope?.savedAt}
          onDiscard={discardDraft}
          hasRestoredFiles={Boolean(restoredFiles?.backgroundImage || restoredFiles?.brandLogo || backgroundImage || brandLogo)}
        />
      <Section title="Background Banner">
        <ImagePicker
          label="Gambar Latar"
          previewUrl={backgroundPreview}
          onPick={handlePickBackgroundImage}
          required={!initialData}
        />
      </Section>

      <Section title="Pengaturan Tampilan Gambar">
        <p className="text-xs text-neutral-500">
          Atur bagian gambar yang ditampilkan di banner. Preview di samping/atas akan berubah langsung secara realtime.
        </p>

        {/* Tombol Cepat Posisi */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-neutral-600">Preset Posisi Cepat</label>
          <div className="grid grid-cols-3 gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setPosition(0, 0)}
              className={cn(
                "rounded border px-2 py-1 text-center font-medium transition-colors",
                adjustment.positionX === 0 && adjustment.positionY === 0
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"
              )}
            >
              Kiri Atas
            </button>
            <button
              type="button"
              onClick={() => setPosition(50, 0)}
              className={cn(
                "rounded border px-2 py-1 text-center font-medium transition-colors",
                adjustment.positionX === 50 && adjustment.positionY === 0
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"
              )}
            >
              Tengah Atas
            </button>
            <button
              type="button"
              onClick={() => setPosition(100, 0)}
              className={cn(
                "rounded border px-2 py-1 text-center font-medium transition-colors",
                adjustment.positionX === 100 && adjustment.positionY === 0
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"
              )}
            >
              Kanan Atas
            </button>
            <button
              type="button"
              onClick={() => setPosition(0, 50)}
              className={cn(
                "rounded border px-2 py-1 text-center font-medium transition-colors",
                adjustment.positionX === 0 && adjustment.positionY === 50
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"
              )}
            >
              Kiri Tengah
            </button>
            <button
              type="button"
              onClick={() => setPosition(50, 50)}
              className={cn(
                "rounded border px-2 py-1 text-center font-medium transition-colors",
                adjustment.positionX === 50 && adjustment.positionY === 50
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"
              )}
            >
              Tengah
            </button>
            <button
              type="button"
              onClick={() => setPosition(100, 50)}
              className={cn(
                "rounded border px-2 py-1 text-center font-medium transition-colors",
                adjustment.positionX === 100 && adjustment.positionY === 50
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"
              )}
            >
              Kanan Tengah
            </button>
            <button
              type="button"
              onClick={() => setPosition(0, 100)}
              className={cn(
                "rounded border px-2 py-1 text-center font-medium transition-colors",
                adjustment.positionX === 0 && adjustment.positionY === 100
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"
              )}
            >
              Kiri Bawah
            </button>
            <button
              type="button"
              onClick={() => setPosition(50, 100)}
              className={cn(
                "rounded border px-2 py-1 text-center font-medium transition-colors",
                adjustment.positionX === 50 && adjustment.positionY === 100
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"
              )}
            >
              Tengah Bawah
            </button>
            <button
              type="button"
              onClick={() => setPosition(100, 100)}
              className={cn(
                "rounded border px-2 py-1 text-center font-medium transition-colors",
                adjustment.positionX === 100 && adjustment.positionY === 100
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"
              )}
            >
              Kanan Bawah
            </button>
          </div>
        </div>

        <SliderField
          label="Posisi Horizontal (X)"
          valueLabel={`${adjustment.positionX}%`}
          register={register("imagePositionX")}
          {...IMAGE_ADJUSTMENT_LIMITS.position}
        />
        <SliderField
          label="Posisi Vertikal (Y)"
          valueLabel={`${adjustment.positionY}%`}
          register={register("imagePositionY")}
          {...IMAGE_ADJUSTMENT_LIMITS.position}
        />
        
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-semibold text-neutral-600">Preset Zoom</label>
            <div className="flex gap-1">
              {[1, 1.25, 1.5, 2].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setScale(s)}
                  className={cn(
                    "rounded border px-2 py-0.5 text-xs font-medium transition-colors",
                    Math.abs(adjustment.scale - s) < 0.01
                      ? "border-neutral-900 bg-neutral-900 text-white"
                      : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"
                  )}
                >
                  {s}×
                </button>
              ))}
            </div>
          </div>
          <SliderField
            label="Zoom Halus"
            valueLabel={`${adjustment.scale.toFixed(2)}×`}
            register={register("imageScale")}
            {...IMAGE_ADJUSTMENT_LIMITS.scale}
          />
        </div>

        {/* Overlay gelap (peredup background) */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-semibold text-neutral-600">Preset Overlay</label>
            <div className="flex gap-1">
              {[0, 20, 40, 60].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setOverlay(v)}
                  className={cn(
                    "rounded border px-2 py-0.5 text-xs font-medium transition-colors",
                    overlayOpacity === v
                      ? "border-neutral-900 bg-neutral-900 text-white"
                      : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"
                  )}
                >
                  {v}%
                </button>
              ))}
            </div>
          </div>
          <SliderField
            label="Kegelapan Overlay (Peredup Background)"
            valueLabel={`${overlayOpacity}%`}
            register={register("overlayOpacity", {
              onChange: () => {
                detectTokenRef.current++;
                setAutoOverlayNote(null);
              },
            })}
            {...OVERLAY_OPACITY_LIMITS}
          />
          {autoOverlayNote && (
            <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-700">
              <Sparkles className="h-3 w-3" /> {autoOverlayNote}
            </p>
          )}
          <p className="mt-1 text-xs text-neutral-500">
            Lapisan hitam di atas gambar (di bawah teks) agar teks tetap terbaca di foto yang terang.
          </p>
        </div>

        <button
          type="button"
          onClick={resetImageAdjustment}
          className="flex w-fit items-center gap-1 text-xs font-medium text-neutral-600 hover:underline"
        >
          <RotateCcw className="h-3 w-3" /> Reset ke default
        </button>
      </Section>

        <Section title="Brand">
        <FormInput label="Nama Brand" placeholder="Opsional" {...register("brandName")} />
        <ImagePicker
          label="Logo Brand"
          previewUrl={logoPreview}
          onPick={handlePickBrandLogo}
          onRemove={handleRemoveBrandLogo}
        />
        <SelectField label="Ukuran Logo" register={register("brandLogoSize")} options={SIZES} labels={SIZE_LABEL} />
      </Section>

      <Section title="Judul Banner">
        <FormInput label="Teks" placeholder="Judul banner" {...register("titleText")} error={errors.titleText?.message} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <ColorField label="Warna Teks" register={register("titleColor")} />
          <SelectField label="Ukuran" register={register("titleHeading")} options={HEADINGS} labels={HEADING_LABEL} />
          <SelectField label="Ketebalan" register={register("titleWeight")} options={WEIGHTS} labels={WEIGHT_LABEL} />
        </div>

        <div className="space-y-2 pt-2 border-t border-neutral-100">
          <SliderField
            label="Lebar Maksimal Teks Banner (Desktop)"
            valueLabel={`${watched.titleMaxWidth ?? 480}px`}
            register={register("titleMaxWidth")}
            min={300}
            max={1200}
            step={10}
          />
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[11px] text-neutral-500 font-medium">Preset:</span>
            {[
              { label: "Ramping (420px)", val: 420 },
              { label: "Standar (480px)", val: 480 },
              { label: "Sedang (600px)", val: 600 },
              { label: "Lebar (760px)", val: 760 },
              { label: "Sangat Lebar (960px)", val: 960 },
            ].map((preset) => (
              <button
                key={preset.val}
                type="button"
                onClick={() => setValue("titleMaxWidth", preset.val, { shouldDirty: true, shouldTouch: true })}
                className={cn(
                  "rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors",
                  Number(watched.titleMaxWidth ?? 480) === preset.val
                    ? "border-neutral-900 bg-neutral-900 text-white"
                    : "border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100"
                )}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-neutral-400">
            Mengatur batas lebar maksimal kotak teks judul banner di layar desktop. Di layar HP/mobile otomatis menyesuaikan 100% lebar layar agar responsif dan tidak terpotong.
          </p>
        </div>
      </Section>

      <Section title="Sub Judul">
        <FormInput label="Teks" placeholder="Opsional" {...register("subtitleText")} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <ColorField label="Warna Teks" register={register("subtitleColor")} />
          <SelectField label="Ukuran" register={register("subtitleHeading")} options={HEADINGS} labels={HEADING_LABEL} />
          <SelectField label="Ketebalan" register={register("subtitleWeight")} options={WEIGHTS} labels={WEIGHT_LABEL} />
        </div>
      </Section>

      <Section title="Harga Normal">
        <FormInput
          label="Harga"
          type="number"
          placeholder="0"
          {...register("priceNormal")}
          error={errors.priceNormal?.message}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <ColorField label="Warna Teks" register={register("priceNormalColor")} />
          <SelectField label="Ukuran" register={register("priceNormalHeading")} options={HEADINGS} labels={HEADING_LABEL} />
        </div>
      </Section>

      <Section title="Harga Sebelum Diskon (Opsional)">
        <FormInput
          label="Harga"
          type="number"
          placeholder="Kosongkan jika tidak ada"
          {...register("priceBeforeDiscount", { onChange: syncBeforeDiscountColor })}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <ColorField label="Warna Teks" register={register("priceBeforeDiscountColor")} />
          <SelectField
            label="Ukuran"
            register={register("priceBeforeDiscountHeading")}
            options={HEADINGS}
            labels={HEADING_LABEL}
          />
        </div>
        <p className="text-xs text-neutral-500">
          Jika diisi, frontend menampilkan harga ini dengan efek strikethrough dan warna teks harga otomatis diset ke merah (#dc2626).
        </p>
      </Section>

      <Section title="Harga Promo (Opsional)">
        <FormInput
          label="Harga"
          type="number"
          placeholder="Kosongkan jika tidak ada promo"
          {...register("pricePromo", { onChange: syncPromoPriceColor })}
          error={errors.pricePromo?.message}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <ColorField label="Warna Teks" register={register("pricePromoColor")} />
          <SelectField label="Ukuran" register={register("pricePromoHeading")} options={HEADINGS} labels={HEADING_LABEL} />
        </div>
        <p className="text-xs text-neutral-500">
          Jika dikosongkan, banner akan menampilkan Harga Normal sebagai harga jual (tidak ada promo).
        </p>
      </Section>

      <Section title="Limited Offer (Opsional)">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormInput label="Mulai" type="date" {...register("offerStartDate")} />
          <FormInput label="Berakhir" type="date" {...register("offerEndDate")} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <ColorField label="Warna Teks" register={register("offerColor")} />
          <SelectField label="Ukuran" register={register("offerHeading")} options={HEADINGS} labels={HEADING_LABEL} />
        </div>
      </Section>

      <Section title="Tombol CTA">
        <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm font-medium text-neutral-800">
          <input type="checkbox" role="switch" aria-label="Tombol CTA" {...register("ctaEnabled")} className="peer sr-only" />
          <span
            aria-hidden="true"
            className="relative h-6 w-11 rounded-full bg-neutral-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-neutral-900 peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-neutral-400"
          />
          {watched.ctaEnabled ? "ON" : "OFF"}
        </label>
        {/* fieldset (bukan disabled per input) supaya nilai teks/link/gaya tetap tersimpan di form. */}
        <fieldset disabled={!watched.ctaEnabled} className="space-y-3 disabled:opacity-50">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormInput label="Teks" placeholder="Belanja Sekarang" {...register("ctaText")} error={errors.ctaText?.message} />
          <FormInput label="Link" placeholder="/produk" {...register("ctaLink")} error={errors.ctaLink?.message} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <ColorField label="Warna Background" register={register("ctaBgColor")} />
          <ColorField label="Warna Teks" register={register("ctaTextColor")} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FormInput label="Radius" type="number" placeholder="9999" {...register("ctaRadius")} error={errors.ctaRadius?.message} />
          <SelectField label="Ukuran" register={register("ctaSize")} options={SIZES} labels={SIZE_LABEL} />
        </div>
        </fieldset>
      </Section>

      <Section title="Tujuan Banner (Opsional)">
        <div className="w-full">
          <label className="mb-1 block text-xs font-semibold text-neutral-600">Produk Tujuan</label>
          <select
            {...register("productId")}
            className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900"
          >
            <option value="">Tidak ada (banner tidak bisa diklik)</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.namaProduk}
                {p.variants?.[0]?.sku ? ` — SKU: ${p.variants[0].sku}` : ""}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-neutral-500">
            Dipakai saat Tombol CTA OFF: menekan banner membuka halaman produk ini. Saat CTA ON, banner membuka link CTA.
          </p>
        </div>
      </Section>

      <label className="flex items-center gap-2 text-sm font-medium text-neutral-800">
        <input type="checkbox" {...register("isActive")} className="h-4 w-4 rounded border-neutral-300" />
        Tampilkan banner ini
      </label>

      <div className="flex items-center justify-between gap-3 pt-2">
        <DraftSaveIndicator isSaving={isDraftSaving} lastSaved={lastSaved} hasDraft={hasDraft} />
        <button
          type="submit"
          disabled={isSubmitting}
          className={cn(
            "rounded-full bg-neutral-900 px-6 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          )}
        >
          {isSubmitting ? "Menyimpan..." : initialData ? "Simpan Perubahan" : "Tambah Banner"}
        </button>
      </div>
      </div>
    </form>
  );
}
