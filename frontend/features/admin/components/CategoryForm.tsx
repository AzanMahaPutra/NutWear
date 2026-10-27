"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Trash2 } from "lucide-react";
import { FormInput } from "@/components/ui/FormInput";
import { Category } from "@/types/product";
import { useAdminCategoryStore } from "@/stores/adminCategoryStore";
import { useToastStore } from "@/stores/toastStore";
import { getApiErrorMessage } from "@/lib/apiTypes";
import { useFormDraft, DraftAlertBanner, DraftSaveIndicator } from "@/hooks/useFormDraft";

const categorySchema = z.object({
  namaKategori: z.string().min(2, "Nama kategori minimal 2 karakter"),
});
type CategoryFormValues = z.infer<typeof categorySchema>;

interface CategoryFormProps {
  initialData?: Category;
  onSuccess: () => void;
}

export function CategoryForm({ initialData, onSuccess }: CategoryFormProps) {
  const addCategory = useAdminCategoryStore((s) => s.addCategory);
  const updateCategory = useAdminCategoryStore((s) => s.updateCategory);
  const showToast = useToastStore((s) => s.showToast);

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CategoryFormValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: initialData ? { namaKategori: initialData.namaKategori } : { namaKategori: "" },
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
  } = useFormDraft<CategoryFormValues>({
    entity: "category",
    formType,
    itemId,
    onRestore: (draftData, files) => {
      if (draftData && typeof draftData.namaKategori === "string") {
        reset({
          namaKategori: draftData.namaKategori,
        });
      }
      if (files?.image) {
        setImageFile(files.image);
        setRemoveImage(false);
      }
    },
    onDiscard: () => {
      reset(initialData ? { namaKategori: initialData.namaKategori } : { namaKategori: "" });
      setImageFile(null);
      setRemoveImage(false);
    },
  });

  // Autosave saat field teks form berubah (tidak menimpa/menghapus file IndexedDB)
  useEffect(() => {
    const subscription = watch((value) => {
      saveDraft(value as CategoryFormValues);
    });
    return () => subscription.unsubscribe();
  }, [watch, saveDraft]);

  // Lindungi proses pengiriman ke server jika admin merefresh atau menutup browser
  useEffect(() => {
    if (!isSubmitting) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Proses upload / pengiriman ke server sedang berlangsung. Jika Anda merefresh atau menutup halaman, proses akan gagal.";
      return e.returnValue;
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isSubmitting]);

  const previewUrl = imageFile
    ? URL.createObjectURL(imageFile)
    : removeImage
      ? null
      : (initialData?.imageUrl ?? null);

  function handlePickImage(file: File | null) {
    setImageFile(file);
    if (file) {
      setRemoveImage(false);
      saveDraft(watch(), { image: file });
    }
  }

  function handleRemoveImage() {
    setImageFile(null);
    setRemoveImage(true);
    saveDraft(watch(), { image: null });
  }

  async function onSubmit(values: CategoryFormValues) {
    try {
      if (initialData) {
        await updateCategory(initialData.id, values.namaKategori, imageFile, removeImage);
        showToast("Kategori berhasil diperbarui");
      } else {
        await addCategory(values.namaKategori, imageFile);
        showToast("Kategori berhasil ditambahkan");
      }
      clearDraft();
      onSuccess();
    } catch (err) {
      showToast(getApiErrorMessage(err), "error");
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      {isSubmitting && (
        <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 animate-pulse">
          <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping" />
          <p className="font-semibold">
            Sedang mengirim data dan file gambar ke server... Mohon jangan menutup modal atau merefresh halaman agar proses tidak gagal.
          </p>
        </div>
      )}

      <DraftAlertBanner
        hasDraft={hasDraft}
        savedAt={draftEnvelope?.savedAt}
        onDiscard={discardDraft}
        hasRestoredFiles={Boolean(restoredFiles?.image || imageFile)}
      />

      <FormInput
        label="Nama Kategori"
        placeholder="Nama kategori"
        {...register("namaKategori")}
        error={errors.namaKategori?.message}
      />

      <div>
        <label className="mb-1 block text-sm font-semibold text-neutral-800">Gambar Kategori</label>

        {previewUrl && (
          <div className="mb-2 flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="Preview gambar kategori"
              className="h-24 w-24 rounded-lg border border-neutral-200 object-cover"
            />
            <button
              type="button"
              onClick={handleRemoveImage}
              className="flex items-center gap-1.5 text-sm font-medium text-red-500 hover:underline"
            >
              <Trash2 className="h-4 w-4" /> Hapus gambar
            </button>
          </div>
        )}

        <input
          type="file"
          accept="image/*"
          onChange={(e) => handlePickImage(e.target.files?.[0] ?? null)}
          className="w-full text-sm text-neutral-500"
        />
        <p className="mt-1 text-xs text-neutral-400">
          {previewUrl ? "Pilih file baru untuk mengganti gambar." : "Opsional — tampil di halaman beranda & kategori."}
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 pt-2">
        <DraftSaveIndicator isSaving={isDraftSaving} lastSaved={lastSaved} hasDraft={hasDraft} />
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-full bg-neutral-900 px-6 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {isSubmitting ? "Menyimpan..." : initialData ? "Simpan Perubahan" : "Tambah Kategori"}
        </button>
      </div>
    </form>
  );
}
