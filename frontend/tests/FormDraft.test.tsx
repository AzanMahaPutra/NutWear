import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import {
  useFormDraft,
  getDraftStorageKey,
  saveDraftToStorage,
  loadDraftFromStorage,
  sanitizeDraftData,
} from "@/hooks/useFormDraft";

/**
 * Audit Update 12 — verifikasi draft otomatis TIDAK tertukar antaritem.
 * jsdom tidak punya IndexedDB, jadi dipasang stub in-memory minimal (open/transaction/put/delete/getAll)
 * hanya untuk tes ini.
 */
function installFakeIndexedDB() {
  const records = new Map<string, unknown>();
  const request = <T,>(compute: () => T) => {
    const req: { result?: T; onsuccess?: () => void; onerror?: () => void } = {};
    queueMicrotask(() => {
      req.result = compute();
      req.onsuccess?.();
    });
    return req;
  };
  const store = {
    put: (rec: { key: string }) => request(() => (records.set(rec.key, rec), true)),
    delete: (key: string) => request(() => records.delete(key)),
    getAll: () => request(() => Array.from(records.values())),
  };
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => store,
    transaction: () => ({ objectStore: () => store }),
  };
  Object.defineProperty(window, "indexedDB", {
    configurable: true,
    value: {
      open: () => {
        const req: { result?: unknown; onsuccess?: () => void; onupgradeneeded?: () => void; onerror?: () => void } = {};
        queueMicrotask(() => {
          req.result = db;
          req.onupgradeneeded?.();
          req.onsuccess?.();
        });
        return req;
      },
    },
  });
  return records;
}

beforeEach(() => {
  localStorage.clear();
  installFakeIndexedDB();
  // jsdom belum menyediakan Blob/File.arrayBuffer (browser sungguhan sudah punya).
  if (typeof File.prototype.arrayBuffer !== "function") {
    Object.defineProperty(File.prototype, "arrayBuffer", {
      configurable: true,
      value: function arrayBuffer() {
        return Promise.resolve(new ArrayBuffer(3));
      },
    });
  }
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useFormDraft — partisi kunci", () => {
  it("kunci berbeda untuk entitas, jenis form, dan ID item", () => {
    const keys = new Set([
      getDraftStorageKey("product", "edit", "A"),
      getDraftStorageKey("product", "edit", "B"),
      getDraftStorageKey("product", "create", "new"),
      getDraftStorageKey("category", "edit", "A"),
    ]);
    expect(keys.size).toBe(4);
  });

  it("draft item A tidak terbaca saat memuat item B; create terpisah dari edit", () => {
    saveDraftToStorage("product", "edit", "A", { namaProduk: "Produk A" });
    saveDraftToStorage("product", "create", "new", { namaProduk: "Baru" });
    expect(loadDraftFromStorage("product", "edit", "B")).toBeNull();
    expect(loadDraftFromStorage("product", "edit", "A")?.data).toEqual({ namaProduk: "Produk A" });
    expect(loadDraftFromStorage("product", "create", "new")?.data).toEqual({ namaProduk: "Baru" });
  });

  it("envelope yang identitasnya tidak cocok dengan kunci dibuang, bukan dipakai", () => {
    const key = getDraftStorageKey("product", "edit", "B");
    localStorage.setItem(
      key,
      JSON.stringify({ version: 1, entity: "product", formType: "edit", itemId: "A", savedAt: new Date().toISOString(), data: { x: 1 } })
    );
    expect(loadDraftFromStorage("product", "edit", "B")).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it("JSON rusak dibersihkan tanpa melempar error", () => {
    const key = getDraftStorageKey("product", "edit", "A");
    localStorage.setItem(key, "{bukan json");
    expect(loadDraftFromStorage("product", "edit", "A")).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it("field sensitif dan File tidak disimpan", () => {
    const clean = sanitizeDraftData({
      nama: "x",
      password: "rahasia",
      accessToken: "t",
      nested: { apiKey: "k", ok: 1 },
      file: new File(["a"], "a.png"),
    });
    expect(clean).toEqual({ nama: "x", nested: { ok: 1 } });
  });
});

describe("useFormDraft — pergantian item pada instance hook yang sama", () => {
  it("draft item A tidak muncul sebagai draft item B setelah item berganti", async () => {
    saveDraftToStorage("inventory-stock", "edit", "A", { value: "111" });
    const onRestore = vi.fn();
    const { result, rerender } = renderHook(
      ({ itemId }) => useFormDraft<{ value: string }>({ entity: "inventory-stock", formType: "edit", itemId, onRestore }),
      { initialProps: { itemId: "A" } }
    );
    await waitFor(() => expect(result.current.hasDraft).toBe(true));
    expect(onRestore).toHaveBeenLastCalledWith({ value: "111" }, {});

    rerender({ itemId: "B" });
    await waitFor(() => expect(result.current.hasDraft).toBe(false));
    expect(result.current.draftEnvelope).toBeNull();
    expect(onRestore).toHaveBeenCalledTimes(1);
  });

  it("autosave yang tertunda milik item A TIDAK menjadi draft aktif item B", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result, rerender } = renderHook(
      ({ itemId }) => useFormDraft<{ value: string }>({ entity: "inventory-stock", formType: "edit", itemId, debounceMs: 500 }),
      { initialProps: { itemId: "A" } }
    );

    act(() => result.current.saveDraft({ value: "999" }));
    // Sebelum debounce selesai, modal pindah ke item B.
    rerender({ itemId: "B" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    // Item B tidak boleh tampak memiliki draft milik A.
    expect(result.current.hasDraft).toBe(false);
    expect(result.current.draftEnvelope).toBeNull();
    expect(loadDraftFromStorage("inventory-stock", "edit", "B")).toBeNull();
  });

  it("ketikan terakhir item A (belum lewat debounce) tetap tersimpan di kunci A saat item berganti", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result, rerender } = renderHook(
      ({ itemId }) => useFormDraft<{ value: string }>({ entity: "inventory-stock", formType: "edit", itemId, debounceMs: 500 }),
      { initialProps: { itemId: "A" } }
    );
    act(() => result.current.saveDraft({ value: "42" }));
    rerender({ itemId: "B" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(loadDraftFromStorage<{ value: string }>("inventory-stock", "edit", "A")?.data).toEqual({ value: "42" });
  });

  it("ketikan terakhir tetap tersimpan saat komponen di-unmount sebelum debounce selesai", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result, unmount } = renderHook(() =>
      useFormDraft<{ value: string }>({ entity: "inventory-stock", formType: "edit", itemId: "A", debounceMs: 500 })
    );
    act(() => result.current.saveDraft({ value: "77" }));
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(loadDraftFromStorage<{ value: string }>("inventory-stock", "edit", "A")?.data).toEqual({ value: "77" });
  });

  it("clearDraft (setelah submit sukses) membatalkan autosave tertunda — draft tidak hidup lagi", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result, unmount } = renderHook(() =>
      useFormDraft<{ value: string }>({ entity: "inventory-stock", formType: "edit", itemId: "A", debounceMs: 500 })
    );
    act(() => result.current.saveDraft({ value: "5" }));
    act(() => result.current.clearDraft());
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(loadDraftFromStorage("inventory-stock", "edit", "A")).toBeNull();
  });

  it("file gambar draft terpartisi per item: item B tidak menerima file milik A", async () => {
    const { result, rerender } = renderHook(
      ({ itemId }) => useFormDraft<{ x: string }>({ entity: "category", formType: "edit", itemId, debounceMs: 10 }),
      { initialProps: { itemId: "A" } }
    );
    await act(async () => {
      result.current.saveDraft({ x: "1" }, { image: new File(["abc"], "a.png", { type: "image/png" }) });
      await new Promise((r) => setTimeout(r, 50));
    });
    rerender({ itemId: "B" });
    await waitFor(() => expect(Object.keys(result.current.restoredFiles)).toHaveLength(0));
    rerender({ itemId: "A" });
    await waitFor(() => expect(Object.keys(result.current.restoredFiles)).toEqual(["image"]));
  });
});
