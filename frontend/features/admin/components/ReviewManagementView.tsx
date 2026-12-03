"use client";

import { useEffect, useMemo, useState } from "react";
import { Star, Eye, EyeOff, MessageSquare, MessageSquareText, X } from "lucide-react";
import { DataTable } from "@/components/shared/DataTable";
import { RowActions } from "@/components/shared/RowActions";
import { RatingStars } from "@/components/ui/RatingStars";
import { reviewService, ReviewStatus, ReviewAdminReply } from "@/services/reviewService";
import { useAdminCategoryStore } from "@/stores/adminCategoryStore";
import { useToastStore } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { formatDate } from "@/utils/formatDate";
import { cn } from "@/utils/cn";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ReviewReplyModal } from "@/features/admin/components/ReviewReplyModal";
import { ProductSuggestionSearchInput } from "@/features/admin/components/ProductSuggestionSearchInput";
import type { ProductSuggestion } from "@/utils/productSuggestion";

interface AdminReviewItem {
  id: string;
  productName?: string;
  productSku?: string | null;
  productThumbnail?: string | null;
  userName: string;
  rating: number;
  comment: string;
  createdAt: string;
  status: ReviewStatus;
  // UPDATE — Balasan Review oleh Admin: null kalau review ini belum dibalas.
  adminReply: ReviewAdminReply | null;
}

// UPDATE — Moderasi Review: badge status di tabel Review Admin supaya Admin
// tahu review mana yang sedang aktif (tampil ke publik) dan mana yang disembunyikan.
const STATUS_LABEL: Record<ReviewStatus, string> = {
  ditampilkan: "Ditampilkan",
  disembunyikan: "Disembunyikan",
};

const STATUS_COLOR: Record<ReviewStatus, string> = {
  ditampilkan: "bg-emerald-50 text-emerald-700",
  disembunyikan: "bg-neutral-100 text-neutral-500",
};

type RatingFilter = "all" | 5 | 4 | 3 | 2 | 1;

const FILTERS: { value: RatingFilter; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: 5, label: "Bintang 5" },
  { value: 4, label: "Bintang 4" },
  { value: 3, label: "Bintang 3" },
  { value: 2, label: "Bintang 2" },
  { value: 1, label: "Bintang 1" },
];

// UPDATE — Search & Filter Kategori: "all" berarti tidak difilter berdasarkan
// kategori (menampilkan review dari seluruh kategori produk seperti semula).
const ALL_CATEGORIES = "all";

/**
 * View Manajemen Review Admin — fetch dari Review API sungguhan (GET /reviews, admin only),
 * menampilkan produk yang direview (thumbnail, nama, SKU) + filter rating + moderasi
 * (sembunyikan/tampilkan, hapus) + balas review, lewat endpoint yang sudah ada.
 *
 * UPDATE — Peningkatan Search & Filter: Search Bar tunggal (tampilan sama dengan
 * `ProductManagementView`) mencari berdasarkan Nama Produk (sebagian kata), SKU
 * Produk, ATAU Nama User yang memberi review — plus dropdown Filter Kategori di
 * sebelahnya (diisi dari Category API, sama seperti di halaman Produk Admin).
 * Menggantikan dropdown "Produk" lama (daftar seluruh produk satu per satu jadi
 * tidak praktis begitu jumlah produk sangat banyak — sesuai keluhan yang diminta
 * untuk diperbaiki). Sama seperti sebelumnya, Search & Filter Kategori dikirim
 * sebagai query string ke GET /reviews dan diproses di backend/database (bukan
 * di frontend) — lihat reviewRepository.findAll — supaya tetap ringan walau
 * jumlah review sudah sangat banyak, dan tetap bisa dipakai bersamaan dengan
 * filter Rating & moderasi Status yang sudah ada (semuanya AND, tidak saling
 * merusak).
 *
 * UPDATE — Suggestion Produk di Search Bar: saat admin mengetik nama produk, muncul daftar
 * suggestion produk (Product API sungguhan, lihat `ProductSuggestionSearchInput` +
 * `useProductSuggestions` yang juga dipakai Navbar halaman user). Memilih satu produk mengisi
 * search bar dengan namanya DAN memfilter review memakai `productId` produk itu (parameter yang
 * sudah didukung GET /reviews) — bukan pencocokan teks, supaya produk bernama mirip
 * ("Kaos Polos" vs "Kaos Polos Premium") tidak ikut tercampur. Mengubah teks setelah memilih
 * melepas pilihan itu dan kembali ke pencarian teks biasa (Nama Produk/SKU/Nama User).
 */
export function ReviewManagementView() {
  const [reviews, setReviews] = useState<AdminReviewItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>("all");

  // UPDATE — Search Bar (Nama Produk/SKU/Nama User) + Filter Kategori.
  const [searchInput, setSearchInput] = useState("");
  // Produk yang dipilih dari suggestion (null = pencarian teks biasa).
  const [selectedProduct, setSelectedProduct] = useState<ProductSuggestion | null>(null);
  // Filter yang benar-benar dikirim ke GET /reviews. Teks yang diketik diterapkan setelah jeda 300ms;
  // produk yang dipilih diterapkan langsung. Dipisah dari `searchInput` supaya memilih produk tidak
  // memicu request ganda dan melepas pilihan tidak sempat menampilkan hasil pencarian teks yang usang.
  const [appliedSearch, setAppliedSearch] = useState("");
  const [appliedProductId, setAppliedProductId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>(ALL_CATEGORIES);

  const [replyingReview, setReplyingReview] = useState<AdminReviewItem | null>(null);
  const showToast = useToastStore((s) => s.showToast);

  // State konfirmasi Hapus Ulasan & Moderasi Status (Tampilkan/Sembunyikan)
  const [reviewToDelete, setReviewToDelete] = useState<AdminReviewItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [reviewToToggle, setReviewToToggle] = useState<AdminReviewItem | null>(null);
  const [isToggling, setIsToggling] = useState(false);

  // UPDATE — Filter Kategori: dropdown diisi dari Category API sungguhan (bukan
  // ditulis manual), pakai store yang sama persis dengan halaman Produk Admin
  // supaya konsisten & tidak ada request tambahan kalau store ini sudah pernah dimuat.
  const categories = useAdminCategoryStore((s) => s.categories);
  const fetchCategories = useAdminCategoryStore((s) => s.fetchCategories);

  useEffect(() => {
    fetchCategories();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categoryNameById = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c.namaKategori])) as Record<string, string>,
    [categories]
  );

  useEffect(() => {
    if (selectedProduct) {
      setAppliedProductId(selectedProduct.id);
      setAppliedSearch("");
      return;
    }
    const timeout = setTimeout(() => {
      setAppliedProductId(null);
      setAppliedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timeout);
  }, [searchInput, selectedProduct]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    reviewService
      .getAll({
        rating: ratingFilter === "all" ? undefined : ratingFilter,
        categoryId: categoryFilter === ALL_CATEGORIES ? undefined : categoryFilter,
        productId: appliedProductId ?? undefined,
        search: appliedProductId ? undefined : appliedSearch || undefined,
      })
      .then((data) => {
        if (!cancelled) setReviews(data);
      })
      .catch((err) => {
        if (!cancelled) showToast(getApiErrorMessage(err, "Gagal memuat ulasan"), "error");
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    // Respons usang (request lama yang selesai belakangan) tidak boleh menimpa hasil terbaru.
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ratingFilter, categoryFilter, appliedSearch, appliedProductId]);

  function handleSearchChange(value: string) {
    setSearchInput(value);
    // Mengubah teks setelah memilih produk = kembali ke pencarian teks biasa.
    if (selectedProduct && value !== selectedProduct.name) setSelectedProduct(null);
  }

  function handleSelectProduct(product: ProductSuggestion) {
    setSearchInput(product.name);
    setSelectedProduct(product);
  }

  async function handleConfirmDelete() {
    if (!reviewToDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await reviewService.remove(reviewToDelete.id);
      setReviews((prev) => prev.filter((r) => r.id !== reviewToDelete.id));
      showToast("Ulasan berhasil dihapus");
      setReviewToDelete(null);
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal menghapus ulasan"), "error");
    } finally {
      setIsDeleting(false);
    }
  }

  // UPDATE — Moderasi Review: sembunyikan/tampilkan review setelah konfirmasi
  async function handleConfirmToggleStatus() {
    if (!reviewToToggle || isToggling) return;
    const nextStatus: ReviewStatus = reviewToToggle.status === "ditampilkan" ? "disembunyikan" : "ditampilkan";
    setIsToggling(true);
    try {
      const updated = await reviewService.updateStatus(reviewToToggle.id, nextStatus);
      setReviews((prev) => prev.map((r) => (r.id === reviewToToggle.id ? { ...r, status: updated.status } : r)));
      showToast(updated.status === "disembunyikan" ? "Ulasan berhasil disembunyikan" : "Ulasan berhasil ditampilkan kembali");
      setReviewToToggle(null);
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal mengubah status ulasan"), "error");
    } finally {
      setIsToggling(false);
    }
  }

  // UPDATE — Balasan Review oleh Admin: dipanggil ReviewReplyModal setelah
  // balasan berhasil dikirim/diedit/dihapus, supaya tabel langsung update
  // tanpa perlu refetch seluruh daftar review.
  function handleReplySaved(reviewId: string, adminReply: ReviewAdminReply | null) {
    setReviews((prev) => prev.map((r) => (r.id === reviewId ? { ...r, adminReply } : r)));
    setReplyingReview(null);
  }

  function handleResetFilter() {
    setSearchInput("");
    setSelectedProduct(null);
    setAppliedSearch("");
    setAppliedProductId(null);
    setCategoryFilter(ALL_CATEGORIES);
    setRatingFilter("all");
  }

  const isFilterActive =
    appliedSearch.length > 0 || appliedProductId !== null || categoryFilter !== ALL_CATEGORIES || ratingFilter !== "all";

  const emptyTitle = isLoading
    ? "Memuat..."
    : appliedProductId && categoryFilter === ALL_CATEGORIES && ratingFilter === "all"
    ? "Belum ada ulasan untuk produk ini."
    : isFilterActive
    ? "Tidak ada ulasan yang sesuai dengan pencarian."
    : "Belum ada ulasan";

  return (
    <div className="p-6">
      {/* UPDATE — Search Bar (Nama Produk/SKU/Nama User) + Filter Kategori:
          Desktop → Search Bar di kiri, dropdown Kategori di kanan (flex-row).
          Mobile → ditumpuk vertikal (flex-col) kalau ruang tidak cukup, sama
          persis dengan pola layout di ProductManagementView. */}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <ProductSuggestionSearchInput
          value={searchInput}
          onChange={handleSearchChange}
          onSelect={handleSelectProduct}
          selectedProductId={selectedProduct?.id ?? null}
          categoryId={categoryFilter === ALL_CATEGORIES ? undefined : categoryFilter}
          categoryNameById={categoryNameById}
          placeholder="Cari nama produk, SKU, atau nama pengguna..."
        />

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-neutral-900 sm:w-56"
        >
          <option value={ALL_CATEGORIES}>Semua Kategori</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.namaKategori}
            </option>
          ))}
        </select>

        {isFilterActive && (
          <button
            type="button"
            onClick={handleResetFilter}
            className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 px-3 py-2.5 text-sm font-medium text-neutral-600 transition hover:bg-neutral-50 sm:w-auto"
          >
            <X className="h-3.5 w-3.5" /> Reset Filter
          </button>
        )}
      </div>

      {selectedProduct && (
        <p data-testid="selected-product-note" className="mb-3 text-xs text-neutral-500">
          Menampilkan ulasan khusus produk <strong className="text-neutral-700">{selectedProduct.name}</strong>
          {selectedProduct.sku && <span> (SKU: {selectedProduct.sku})</span>}
          {selectedProduct.disambiguator && <span> ({selectedProduct.disambiguator})</span>}. Ubah teks pencarian untuk
          mencari kembali berdasarkan teks.
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setRatingFilter(f.value)}
            className={cn(
              "flex items-center gap-1 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
              ratingFilter === f.value
                ? "border-neutral-900 bg-neutral-900 text-white"
                : "border-neutral-200 text-neutral-600 hover:border-neutral-400"
            )}
          >
            {f.value !== "all" && <Star className="h-3 w-3 fill-current" />}
            {f.label}
          </button>
        ))}
      </div>

      <DataTable
        rowKey={(r) => r.id}
        data={reviews}
        emptyTitle={emptyTitle}
        columns={[
          {
            key: "produk",
            header: "Produk",
            render: (r) => (
              <div className="flex items-center gap-2.5">
                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-md bg-neutral-100">
                  {r.productThumbnail && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.productThumbnail} alt={r.productName ?? "Produk"} className="h-full w-full object-cover" />
                  )}
                </div>
                <div>
                  <p className="font-medium text-neutral-900">{r.productName ?? "-"}</p>
                  <p className="text-xs text-neutral-500">SKU: {r.productSku ?? "-"}</p>
                </div>
              </div>
            ),
          },
          { key: "user", header: "Pengguna", render: (r) => r.userName },
          { key: "rating", header: "Rating", render: (r) => <RatingStars rating={r.rating} /> },
          {
            key: "komentar",
            header: "Komentar",
            render: (r) => (
              <span className={cn("line-clamp-2 max-w-xs", r.status === "disembunyikan" && "text-neutral-400")}>
                {r.comment}
              </span>
            ),
          },
          { key: "tanggal", header: "Tanggal", render: (r) => formatDate(r.createdAt) },
          {
            key: "status",
            header: "Status",
            render: (r) => (
              <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", STATUS_COLOR[r.status])}>
                {STATUS_LABEL[r.status]}
              </span>
            ),
          },
          {
            key: "aksi",
            header: "Aksi",
            render: (r) => (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReviewToToggle(r)}
                  disabled={(isToggling && reviewToToggle?.id === r.id) || (isDeleting && reviewToDelete?.id === r.id)}
                  className="flex items-center gap-1.5 rounded-md border border-neutral-200 px-2.5 py-1.5 text-xs font-semibold text-neutral-600 transition-colors hover:bg-neutral-100 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {r.status === "disembunyikan" ? (
                    <>
                      <Eye className="h-3.5 w-3.5" /> Tampilkan Review
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3.5 w-3.5" /> Sembunyikan Review
                    </>
                  )}
                </button>
                {/* UPDATE — Balasan Review oleh Admin: tombol berubah menjadi
                    "Edit Balasan" kalau review ini sudah pernah dibalas. */}
                <button
                  type="button"
                  onClick={() => setReplyingReview(r)}
                  disabled={(isToggling && reviewToToggle?.id === r.id) || (isDeleting && reviewToDelete?.id === r.id)}
                  className="flex items-center gap-1.5 rounded-md border border-neutral-200 px-2.5 py-1.5 text-xs font-semibold text-neutral-600 transition-colors hover:bg-neutral-100 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {r.adminReply ? (
                    <>
                      <MessageSquareText className="h-3.5 w-3.5" /> Edit Balasan
                    </>
                  ) : (
                    <>
                      <MessageSquare className="h-3.5 w-3.5" /> Balas
                    </>
                  )}
                </button>
                <RowActions
                  onDelete={() => setReviewToDelete(r)}
                  disabled={(isDeleting && reviewToDelete?.id === r.id) || (isToggling && reviewToToggle?.id === r.id)}
                />
              </div>
            ),
          },
        ]}
      />

      {/* Dialog Konfirmasi Hapus Ulasan */}
      <ConfirmDialog
        open={Boolean(reviewToDelete)}
        onClose={() => {
          if (!isDeleting) setReviewToDelete(null);
        }}
        title="Hapus Ulasan"
        description={
          reviewToDelete ? (
            <div className="space-y-2">
              <p>Apakah Anda yakin ingin menghapus ulasan ini secara permanen?</p>
              <div className="rounded-lg bg-neutral-50 p-3 text-xs border border-neutral-100 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-900 text-sm">{reviewToDelete.userName}</span>
                  <RatingStars rating={reviewToDelete.rating} />
                </div>
                <p className="text-neutral-500">
                  Produk: <strong className="text-neutral-700">{reviewToDelete.productName ?? "-"}</strong>
                  {reviewToDelete.productSku && <span> (SKU: {reviewToDelete.productSku})</span>}
                </p>
                <p className="text-neutral-700 italic border-l-2 border-neutral-300 pl-2 line-clamp-3">
                  &ldquo;{reviewToDelete.comment}&rdquo;
                </p>
              </div>
              <p className="text-xs text-red-600">
                Ulasan beserta penilaian ini akan dihapus permanen dari sistem dan tidak dapat dipulihkan.
              </p>
            </div>
          ) : ""
        }
        confirmLabel="Ya, Hapus"
        cancelLabel="Batal"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
      />

      {/* Dialog Konfirmasi Update Status Ulasan (Moderasi) */}
      <ConfirmDialog
        open={Boolean(reviewToToggle)}
        onClose={() => {
          if (!isToggling) setReviewToToggle(null);
        }}
        title={reviewToToggle?.status === "ditampilkan" ? "Sembunyikan Ulasan" : "Tampilkan Ulasan"}
        description={
          reviewToToggle ? (
            <div className="space-y-2">
              <p>
                Konfirmasi perubahan status moderasi untuk ulasan dari <strong>{reviewToToggle.userName}</strong>:
              </p>
              <div className="rounded-lg bg-neutral-50 p-3 text-xs border border-neutral-100 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-neutral-500">Status saat ini:</span>
                  <span
                    className={cn(
                      "font-semibold rounded px-1.5 py-0.5",
                      reviewToToggle.status === "ditampilkan" ? "bg-emerald-100 text-emerald-800" : "bg-neutral-200 text-neutral-700"
                    )}
                  >
                    {STATUS_LABEL[reviewToToggle.status]}
                  </span>
                  <span className="text-neutral-400">&rarr;</span>
                  <span
                    className={cn(
                      "font-semibold rounded px-1.5 py-0.5",
                      reviewToToggle.status === "ditampilkan" ? "bg-neutral-200 text-neutral-700" : "bg-emerald-100 text-emerald-800"
                    )}
                  >
                    {reviewToToggle.status === "ditampilkan" ? STATUS_LABEL["disembunyikan"] : STATUS_LABEL["ditampilkan"]}
                  </span>
                </div>
                <p className="text-neutral-500">
                  Produk: <strong className="text-neutral-700">{reviewToToggle.productName ?? "-"}</strong>
                </p>
                <p className="text-neutral-700 italic border-l-2 border-neutral-300 pl-2 line-clamp-2">
                  &ldquo;{reviewToToggle.comment}&rdquo;
                </p>
                <p className="text-neutral-600 pt-1">
                  {reviewToToggle.status === "ditampilkan"
                    ? "Ulasan akan disembunyikan dari halaman produk publik dan tidak dapat dilihat oleh calon pembeli."
                    : "Ulasan akan ditampilkan kembali secara publik di halaman ulasan produk."}
                </p>
              </div>
            </div>
          ) : ""
        }
        confirmLabel={reviewToToggle?.status === "ditampilkan" ? "Ya, Sembunyikan" : "Ya, Tampilkan"}
        cancelLabel="Batal"
        variant={reviewToToggle?.status === "ditampilkan" ? "danger" : "default"}
        isLoading={isToggling}
        onConfirm={handleConfirmToggleStatus}
      />

      <ReviewReplyModal review={replyingReview} onClose={() => setReplyingReview(null)} onSaved={handleReplySaved} />
    </div>
  );
}
