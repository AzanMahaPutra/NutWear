"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { Clock, RotateCcw, CheckCircle2, AlertCircle } from "lucide-react";

export interface DraftEnvelope<T> {
  version: number;
  entity: string;
  formType: "create" | "edit";
  itemId: string;
  savedAt: string; // ISO date string
  data: T;
  hasUnsavedFile?: boolean;
}

const DRAFT_STORAGE_PREFIX = "nutwear_draft";
const DRAFT_VERSION = 1;

// Daftar kata kunci sensitif yang tidak boleh disimpan dalam draft
const SENSITIVE_KEYS = ["password", "token", "secret", "apikey", "authorization", "credential"];

const IDB_NAME = "nutwear_draft_db";
const IDB_VERSION = 1;
const IDB_STORE_NAME = "draft_files";

interface StoredDraftFileRecord {
  key: string;       // e.g. "nutwear_draft:category:create:new:image"
  prefix: string;    // e.g. "nutwear_draft:category:create:new"
  slot: string;      // e.g. "image"
  name: string;
  type: string;
  lastModified: number;
  buffer: ArrayBuffer;
  updatedAt: string;
}

function openDraftDB(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !window.indexedDB) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Simpan file gambar ke IndexedDB di bawah key partisi draft.
 */
export async function saveDraftFile(draftKey: string, slot: string, file: File): Promise<boolean> {
  const db = await openDraftDB();
  if (!db) return false;
  try {
    const buffer = await file.arrayBuffer();
    const record: StoredDraftFileRecord = {
      key: `${draftKey}:${slot}`,
      prefix: draftKey,
      slot,
      name: file.name,
      type: file.type,
      lastModified: file.lastModified,
      buffer,
      updatedAt: new Date().toISOString(),
    };
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE_NAME, "readwrite");
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.put(record);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

/**
 * Hapus single file slot dari IndexedDB.
 */
export async function removeDraftFile(draftKey: string, slot: string): Promise<boolean> {
  const db = await openDraftDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, "readwrite");
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.delete(`${draftKey}:${slot}`);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/**
 * Muat seluruh file yang tersimpan untuk suatu draftKey dan rekonstruksi menjadi File object asli.
 */
export async function loadDraftFiles(draftKey: string): Promise<Record<string, File>> {
  const db = await openDraftDB();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, "readonly");
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const results = req.result as StoredDraftFileRecord[];
        const map: Record<string, File> = {};
        if (Array.isArray(results)) {
          for (const item of results) {
            if (item.prefix === draftKey && item.buffer) {
              const reconstructed = new File([item.buffer], item.name, {
                type: item.type,
                lastModified: item.lastModified,
              });
              map[item.slot] = reconstructed;
            }
          }
        }
        resolve(map);
      };
      req.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}

/**
 * Bersihkan seluruh file gambar draft yang terkait dengan draftKey.
 */
export async function clearDraftFiles(draftKey: string): Promise<void> {
  const db = await openDraftDB();
  if (!db) return;
  try {
    const tx = db.transaction(IDB_STORE_NAME, "readwrite");
    const store = tx.objectStore(IDB_STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const results = req.result as StoredDraftFileRecord[];
      if (Array.isArray(results)) {
        for (const item of results) {
          if (item.prefix === draftKey) {
            store.delete(item.key);
          }
        }
      }
    };
  } catch {
    // Ignore
  }
}

/**
 * Buat key unik localStorage yang terpartisi secara ketat berdasarkan
 * entitas, jenis formulir (create/edit), dan ID item.
 * Mencegah draft Produk A muncul saat mengedit Produk B.
 */
export function getDraftStorageKey(entity: string, formType: "create" | "edit", itemId: string): string {
  const safeEntity = entity.replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeFormType = formType.replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeId = String(itemId).replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${DRAFT_STORAGE_PREFIX}:${safeEntity}:${safeFormType}:${safeId}`;
}

/**
 * Filter data sebelum disimpan:
 * - Hapus File / Blob (karena tidak dapat diserialisasi ke localStorage)
 * - Hapus field sensitif (password, token, dll.)
 * - Hapus function / undefined
 */
export function sanitizeDraftData<T>(input: T): T {
  if (input === null || input === undefined || typeof input !== "object") {
    return input;
  }

  if (Array.isArray(input)) {
    return input
      .filter((item) => !(typeof window !== "undefined" && item instanceof File) && !(typeof window !== "undefined" && item instanceof Blob))
      .map((item) => sanitizeDraftData(item)) as unknown as T;
  }

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    // Lewati field sensitif
    if (SENSITIVE_KEYS.some((s) => key.toLowerCase().includes(s))) {
      continue;
    }

    // Lewati File atau Blob
    if (typeof window !== "undefined" && (value instanceof File || value instanceof Blob)) {
      continue;
    }

    if (typeof value === "function" || value === undefined) {
      continue;
    }

    result[key] = sanitizeDraftData(value);
  }

  return result as T;
}

/**
 * Simpan draft ke localStorage dengan penanganan error aman (quota, disable, dll).
 */
export function saveDraftToStorage<T>(
  entity: string,
  formType: "create" | "edit",
  itemId: string,
  data: T,
  hasUnsavedFile = false
): boolean {
  if (typeof window === "undefined") return false;
  try {
    const key = getDraftStorageKey(entity, formType, itemId);
    const sanitized = sanitizeDraftData(data);

    // Jangan simpan jika data kosong atau tidak ada perubahan
    if (!sanitized || (typeof sanitized === "object" && Object.keys(sanitized).length === 0)) {
      return false;
    }

    const envelope: DraftEnvelope<T> = {
      version: DRAFT_VERSION,
      entity,
      formType,
      itemId,
      savedAt: new Date().toISOString(),
      data: sanitized,
      hasUnsavedFile,
    };

    localStorage.setItem(key, JSON.stringify(envelope));
    return true;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn("Gagal menyimpan draft form:", err);
    return false;
  }
}

/**
 * Baca draft dari localStorage dengan validasi schema, identitas item,
 * dan penanganan data rusak/usang.
 */
export function loadDraftFromStorage<T>(
  entity: string,
  formType: "create" | "edit",
  itemId: string
): DraftEnvelope<T> | null {
  if (typeof window === "undefined") return null;
  const key = getDraftStorageKey(entity, formType, itemId);

  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;

    const envelope = JSON.parse(raw) as DraftEnvelope<T>;

    // Validasi envelope
    if (!envelope || typeof envelope !== "object") {
      localStorage.removeItem(key);
      return null;
    }

    // Validasi integritas partisi (mencegah salah sasaran item)
    if (
      envelope.entity !== entity ||
      envelope.formType !== formType ||
      String(envelope.itemId) !== String(itemId)
    ) {
      // Key atau identitas tidak cocok, hapus data salah
      localStorage.removeItem(key);
      return null;
    }

    // Validasi data
    if (!envelope.data || typeof envelope.data !== "object") {
      localStorage.removeItem(key);
      return null;
    }

    return envelope;
  } catch (err) {
    // JSON parse gagal / data rusak -> hapus draft rusak agar tidak mengganggu
    // eslint-disable-next-line no-console
    console.warn("Draft rusak terdeteksi, membersihkan:", key, err);
    try {
      localStorage.removeItem(key);
    } catch {
      // Abaikan jika removeItem gagal
    }
    return null;
  }
}

/**
 * Hapus draft tertentu dari localStorage.
 */
export function removeDraftFromStorage(entity: string, formType: "create" | "edit", itemId: string): void {
  if (typeof window === "undefined") return;
  try {
    const key = getDraftStorageKey(entity, formType, itemId);
    localStorage.removeItem(key);
  } catch {
    // Abaikan
  }
}

export interface UseFormDraftOptions<T extends object = Record<string, unknown>> {
  entity: string;
  formType: "create" | "edit";
  itemId: string;
  debounceMs?: number;
  onRestore?: (data: T, files: Record<string, File>) => void;
  onDiscard?: () => void;
}

/**
 * Hook reusable untuk manajemen autosave dan draft recovery pada formulir admin,
 * mendukung autosave teks, seluruh pengaturan, dan file gambar via IndexedDB.
 */
export function useFormDraft<T extends object = Record<string, unknown>>({
  entity,
  formType,
  itemId,
  debounceMs = 500,
  onRestore,
  onDiscard,
}: UseFormDraftOptions<T>) {
  const [draftEnvelope, setDraftEnvelope] = useState<DraftEnvelope<T> | null>(null);
  const [restoredFiles, setRestoredFiles] = useState<Record<string, File>>({});
  const [isRestored, setIsRestored] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const currentFilesRef = useRef<Record<string, File>>({});
  // Identitas draft yang sedang aktif + autosave yang masih menunggu debounce. Dipakai agar
  // autosave milik item lama tidak mengubah state item baru, dan ketikan terakhir tidak hilang
  // saat form ditutup / item berganti sebelum debounce selesai.
  const activeIdentityRef = useRef("");
  const pendingPersistRef = useRef<(() => void) | null>(null);
  activeIdentityRef.current = `${entity}|${formType}|${itemId}`;

  // Muat draft teks dari localStorage dan file gambar dari IndexedDB
  useEffect(() => {
    let isCancelled = false;
    // Item baru: status "menyimpan" milik item sebelumnya tidak boleh terbawa.
    setIsSaving(false);
    const loaded = loadDraftFromStorage<T>(entity, formType, itemId);
    const storageKey = getDraftStorageKey(entity, formType, itemId);

    loadDraftFiles(storageKey).then((files) => {
      if (isCancelled) return;
      currentFilesRef.current = { ...files };
      setRestoredFiles(files);
      const hasFiles = Object.keys(files).length > 0;

      if (loaded) {
        setDraftEnvelope(loaded);
        setLastSaved(new Date(loaded.savedAt));
        setIsRestored(true);
        if (onRestore) {
          onRestore(loaded.data, files);
        }
      } else if (hasFiles) {
        // Jika teks form kosong tetapi terdapat file gambar draft tersimpan di IndexedDB
        const fileEnvelope: DraftEnvelope<T> = {
          version: DRAFT_VERSION,
          entity,
          formType,
          itemId,
          savedAt: new Date().toISOString(),
          data: {} as T,
          hasUnsavedFile: true,
        };
        setDraftEnvelope(fileEnvelope);
        setIsRestored(true);
        setLastSaved(new Date());
        if (onRestore) {
          onRestore({} as T, files);
        }
      } else {
        setDraftEnvelope(null);
        setIsRestored(false);
        setLastSaved(null);
      }
    });

    return () => {
      isCancelled = true;
      // Item berganti atau form ditutup: simpan autosave yang masih tertunda ke kunci item LAMA
      // (closure-nya memegang identitas lama), lalu batalkan timernya.
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const flush = pendingPersistRef.current;
      pendingPersistRef.current = null;
      if (flush) flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity, formType, itemId]);

  // Simpan draft teks dan file gambar (IndexedDB) dengan debounce
  const saveDraft = useCallback(
    (values: T, files?: Record<string, File | null | undefined>) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      setIsSaving(true);

      const storageKey = getDraftStorageKey(entity, formType, itemId);

      // Jika ada instruksi perubahan file secara eksplisit, perbarui IndexedDB
      if (files) {
        for (const [slot, file] of Object.entries(files)) {
          if (file instanceof File) {
            currentFilesRef.current[slot] = file;
            saveDraftFile(storageKey, slot, file);
          } else if (file === null) {
            delete currentFilesRef.current[slot];
            removeDraftFile(storageKey, slot);
          }
          // Note: jika file === undefined, slot diabaikan dan file yang ada tetap aman
        }
      }

      const identity = `${entity}|${formType}|${itemId}`;
      // Bagian yang menulis ke storage — murni untuk identitas saat saveDraft dipanggil.
      const persist = (): DraftEnvelope<T> | null => {
        const hasFiles = Object.keys(currentFilesRef.current).length > 0;
        const success = saveDraftToStorage(entity, formType, itemId, values, hasFiles);
        if (!(success || hasFiles)) return null;
        return {
          version: DRAFT_VERSION,
          entity,
          formType,
          itemId,
          savedAt: new Date().toISOString(),
          data: values,
          hasUnsavedFile: hasFiles,
        };
      };
      pendingPersistRef.current = () => {
        persist();
      };

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        pendingPersistRef.current = null;
        const envelope = persist();
        // Jangan sentuh state kalau item sudah berganti sejak autosave ini dijadwalkan.
        if (activeIdentityRef.current !== identity) return;
        if (envelope) {
          setLastSaved(new Date(envelope.savedAt));
          setDraftEnvelope(envelope);
        }
        setIsSaving(false);
      }, debounceMs);
    },
    [entity, formType, itemId, debounceMs]
  );

  // Bersihkan draft teks dan file gambar (dipanggil saat form berhasil disubmit)
  const clearDraft = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    pendingPersistRef.current = null;
    const storageKey = getDraftStorageKey(entity, formType, itemId);
    removeDraftFromStorage(entity, formType, itemId);
    clearDraftFiles(storageKey);
    currentFilesRef.current = {};
    setDraftEnvelope(null);
    setRestoredFiles({});
    setIsRestored(false);
    setLastSaved(null);
  }, [entity, formType, itemId]);

  // Buang draft secara manual oleh pengguna (kembali ke data awal)
  const discardDraft = useCallback(() => {
    clearDraft();
    if (onDiscard) {
      onDiscard();
    }
  }, [clearDraft, onDiscard]);

  return {
    draftEnvelope,
    restoredFiles,
    hasDraft: Boolean(draftEnvelope),
    isRestored,
    isSaving,
    lastSaved,
    saveDraft,
    clearDraft,
    discardDraft,
  };
}

/**
 * Format jam dan menit untuk tampilan indikator draft (misal: "15:42").
 */
export function formatDraftTime(isoString?: string | null): string {
  if (!isoString) return "";
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

/**
 * Komponen banner notifikasi dan kontrol draft untuk formulir admin.
 */
export function DraftAlertBanner({
  hasDraft,
  savedAt,
  onDiscard,
  hasRestoredFiles = false,
  fileNotice,
  customFileText,
}: {
  hasDraft: boolean;
  savedAt?: string | null;
  onDiscard: () => void;
  hasRestoredFiles?: boolean;
  fileNotice?: boolean;
  customFileText?: string;
}) {
  if (!hasDraft) return null;

  const timeStr = formatDraftTime(savedAt);

  return (
    <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 transition-all">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 shrink-0 text-amber-600" />
          <p>
            <span className="font-semibold">Draft otomatis dipulihkan</span>
            {timeStr ? ` (tersimpan pukul ${timeStr})` : ""}. {customFileText ?? (hasRestoredFiles ? "Pengaturan input dan file gambar berhasil dipulihkan." : "Perubahan pengaturan Anda aman di browser ini.")}
          </p>
        </div>

        <button
          type="button"
          onClick={onDiscard}
          className="flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100"
        >
          <RotateCcw className="h-3 w-3" /> Buang Draft
        </button>
      </div>
    </div>
  );
}

/**
 * Indikator status autosave kecil di pojok bawah formulir atau di dekat tombol simpan.
 */
export function DraftSaveIndicator({
  isSaving,
  lastSaved,
  hasDraft,
}: {
  isSaving: boolean;
  lastSaved?: Date | null;
  hasDraft?: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5 text-xs text-neutral-400">
      {isSaving ? (
        <>
          <span className="inline-block h-2 w-2 animate-ping rounded-full bg-amber-400" />
          <span>Menyimpan draft...</span>
        </>
      ) : lastSaved || hasDraft ? (
        <>
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
          <span>Draft tersimpan otomatis</span>
        </>
      ) : null}
    </div>
  );
}
