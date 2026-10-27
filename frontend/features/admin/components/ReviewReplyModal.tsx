"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { RatingStars } from "@/components/ui/RatingStars";
import { reviewService, ReviewAdminReply } from "@/services/reviewService";
import { useToastStore } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { useFormDraft, DraftAlertBanner, DraftSaveIndicator } from "@/hooks/useFormDraft";

export interface ReviewToReply {
  id: string;
  userName: string;
  productName?: string;
  rating: number;
  comment: string;
  adminReply?: ReviewAdminReply | null;
}

interface ReviewReplyModalProps {
  review: ReviewToReply | null;
  onClose: () => void;
  onSaved: (reviewId: string, adminReply: ReviewAdminReply | null) => void;
}

/**
 * Modal "Balas Ulasan" — Halaman Review Admin (UPDATE — Balasan Review oleh
 * Admin). Dipakai untuk balasan baru maupun Edit Balasan (endpoint API yang
 * sama, POST /reviews/:id/reply), dan Hapus Balasan (DELETE /reviews/:id/reply).
 * Setiap review maksimal punya satu balasan resmi — mengirim balasan baru saat
 * review sudah punya balasan akan mengganti balasan lama (bukan menambah baris
 * baru), sesuai perilaku backend (reviewService.replyToReview).
 */
export function ReviewReplyModal({ review, onClose, onSaved }: ReviewReplyModalProps) {
  const [message, setMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const showToast = useToastStore((s) => s.showToast);

  const isEditing = Boolean(review?.adminReply);
  const itemId = review?.id ?? "";
  const formType = isEditing ? "edit" : "create";

  const {
    hasDraft,
    draftEnvelope,
    isSaving: isDraftSaving,
    lastSaved,
    saveDraft,
    clearDraft,
    discardDraft,
  } = useFormDraft<{ message: string }>({
    entity: "review-reply",
    formType,
    itemId,
    onRestore: (draftData) => {
      if (typeof draftData?.message === "string") {
        setMessage(draftData.message);
      }
    },
    onDiscard: () => {
      setMessage(review?.adminReply?.message ?? "");
    },
  });

  useEffect(() => {
    // Jika tidak ada draft aktif di storage, muat isi awal dari review
    if (!hasDraft) {
      setMessage(review?.adminReply?.message ?? "");
    }
  }, [review, hasDraft]);

  // Lindungi proses pengiriman ke server jika admin merefresh atau menutup browser
  useEffect(() => {
    if (!isSaving && !isDeleting) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Proses pengiriman balasan ke server sedang berlangsung. Jika Anda merefresh atau menutup halaman, proses akan gagal.";
      return e.returnValue;
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isSaving, isDeleting]);

  if (!review) return null;

  function handleMessageChange(val: string) {
    setMessage(val);
    saveDraft({ message: val });
  }

  async function handleSend() {
    if (!message.trim()) {
      showToast("Isi balasan wajib diisi", "error");
      return;
    }
    setIsSaving(true);
    try {
      const updated = await reviewService.reply(review!.id, message.trim());
      showToast(isEditing ? "Balasan berhasil diperbarui" : "Balasan berhasil dikirim");
      clearDraft();
      onSaved(review!.id, updated.adminReply);
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal mengirim balasan"), "error");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleConfirmDeleteReply() {
    setIsDeleting(true);
    try {
      const updated = await reviewService.deleteReply(review!.id);
      showToast("Balasan berhasil dihapus");
      clearDraft();
      setConfirmDeleteOpen(false);
      onSaved(review!.id, updated.adminReply);
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal menghapus balasan"), "error");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <>
      <Modal
        open={Boolean(review)}
        onClose={onClose}
        title={isEditing ? "Edit Balasan" : "Balas Ulasan"}
        isBusy={isSaving || isDeleting}
        busyMessage="Proses pengiriman balasan sedang berlangsung ke server. Menutup modal sekarang akan membatalkan proses. Yakin ingin menutup?"
      >
        <div className="space-y-4">
          {(isSaving || isDeleting) && (
            <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-800 animate-pulse">
              <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping" />
              <p className="font-semibold">
                {isDeleting ? "Sedang menghapus balasan di server..." : "Sedang mengirim balasan ke server..."} Mohon jangan menutup modal atau merefresh halaman agar proses tidak gagal.
              </p>
            </div>
          )}

          <DraftAlertBanner
            hasDraft={hasDraft}
            savedAt={draftEnvelope?.savedAt}
            onDiscard={discardDraft}
            fileNotice={false}
          />

          <div className="rounded-lg bg-neutral-50 p-3 text-sm">
            <p className="font-semibold text-neutral-900">{review.userName}</p>
            <p className="mt-0.5 text-neutral-500">Produk: {review.productName ?? "-"}</p>
            <div className="mt-1.5">
              <RatingStars rating={review.rating} />
            </div>
            <p className="mt-2 text-neutral-700">{review.comment}</p>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="block text-sm font-medium text-neutral-700">Balasan Toko</label>
              <DraftSaveIndicator isSaving={isDraftSaving} lastSaved={lastSaved} hasDraft={hasDraft} />
            </div>
            <textarea
              value={message}
              onChange={(e) => handleMessageChange(e.target.value)}
              rows={5}
              maxLength={1000}
              placeholder="Tulis balasan resmi dari NutWear Official..."
              className="w-full rounded-md border border-neutral-200 px-3 py-2.5 text-sm outline-none focus:border-neutral-400"
            />
            <p className="mt-1 text-right text-xs text-neutral-400">{message.length}/1000</p>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            {isEditing ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                disabled={isSaving || isDeleting}
                className="flex items-center gap-1.5 rounded-full border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Balasan
              </button>
            ) : (
              <span />
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving || isDeleting}
                className="rounded-full border border-neutral-200 px-5 py-2.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSend}
                disabled={isSaving || isDeleting}
                className="rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
              >
                {isSaving ? "Mengirim..." : isEditing ? "Simpan Perubahan" : "Kirim Balasan"}
              </button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Dialog Konfirmasi Hapus Balasan Toko */}
      <ConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => {
          if (!isDeleting) setConfirmDeleteOpen(false);
        }}
        title="Hapus Balasan Toko"
        description={
          <div className="space-y-2">
            <p>Apakah Anda yakin ingin menghapus balasan resmi toko untuk ulasan ini?</p>
            <div className="rounded-lg bg-neutral-50 p-2.5 text-xs text-neutral-600 border border-neutral-100">
              <p className="font-semibold text-neutral-900">Ulasan dari {review.userName}:</p>
              <p className="italic line-clamp-2 mt-0.5 text-neutral-700">&ldquo;{review.comment}&rdquo;</p>
              {review.adminReply && (
                <div className="mt-2 pt-2 border-t border-neutral-200">
                  <p className="font-medium text-neutral-800">Balasan saat ini:</p>
                  <p className="line-clamp-2 text-neutral-600">&ldquo;{review.adminReply.message}&rdquo;</p>
                </div>
              )}
            </div>
            <p className="text-xs text-red-600">
              Balasan akan dihapus permanen dan ulasan akan kembali berstatus belum dibalas.
            </p>
          </div>
        }
        confirmLabel="Ya, Hapus"
        cancelLabel="Batal"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDeleteReply}
      />
    </>
  );
}
