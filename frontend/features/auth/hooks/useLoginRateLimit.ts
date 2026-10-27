"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { authService } from "@/services/authService";

/** Jeda minimal antar sinkronisasi karena fokus/visibility, supaya tidak membanjiri backend. */
const RESYNC_MIN_INTERVAL_MS = 3000;

/**
 * UPDATE 11 — Status blokir login di sisi UI.
 *
 * BACKEND adalah satu-satunya sumber kebenaran. Hook ini hanya MENAMPILKAN status itu:
 *  - saat dimuat (termasuk setelah refresh / tab baru) selalu menanyakan status ke backend,
 *    karena state React tidak bertahan setelah halaman dimuat ulang;
 *  - menanyakan ulang saat email selesai diisi (blokir terikat akun), saat tab kembali aktif,
 *    dan tepat saat countdown habis;
 *  - countdown lokal hanya hiasan UI dan TIDAK pernah menjadi alasan membuka blokir: saat
 *    habis, tombol tetap terkunci sampai backend menjawab bahwa blokir sudah berakhir.
 *
 * Tombol yang dinonaktifkan hanya UX — backend tetap memutuskan setiap request /auth/login.
 * Bila backend tidak bisa ditanya (status "tidak diketahui"), UI tidak mengunci apa pun dan
 * keputusan jatuh ke backend saat login (yang menolak bila perlindungan tidak tersedia).
 */
export function useLoginRateLimit() {
  const [blockedUntil, setBlockedUntil] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const emailRef = useRef<string | undefined>(undefined);
  const requestSeq = useRef(0);
  const lastSyncAt = useRef(0);
  const verifying = useRef(false);
  const mounted = useRef(true);

  /** Email terakhir yang diketahui, dipakai pada sinkronisasi berikutnya. */
  const setEmail = useCallback((email: string | undefined) => {
    emailRef.current = email?.trim() || undefined;
  }, []);

  /** Pasang blokir dari respons 429 (Retry-After / retryAfterSeconds dari backend). */
  const applyRetryAfter = useCallback((seconds: number) => {
    requestSeq.current += 1; // jawaban status yang sedang berjalan sudah basi
    setBlockedUntil(Date.now() + seconds * 1000);
  }, []);

  const syncStatus = useCallback(async (email?: string, options?: { clearOnError?: boolean }) => {
    if (email !== undefined) emailRef.current = email.trim() || undefined;
    const seq = ++requestSeq.current;
    lastSyncAt.current = Date.now();
    try {
      const status = await authService.getLoginBlockStatus(emailRef.current);
      if (!mounted.current || seq !== requestSeq.current) return;
      setBlockedUntil(status.blocked && status.retryAfterSeconds > 0 ? Date.now() + status.retryAfterSeconds * 1000 : null);
    } catch {
      if (options?.clearOnError && mounted.current && seq === requestSeq.current) setBlockedUntil(null);
    }
  }, []);

  // Muat status dari backend setiap komponen dibuat (refresh, tab baru, navigasi kembali).
  useEffect(() => {
    mounted.current = true;
    void syncStatus();
    return () => {
      mounted.current = false;
    };
  }, [syncStatus]);

  // Tab kembali aktif: blokir mungkin dipicu/berakhir di tab lain.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastSyncAt.current < RESYNC_MIN_INTERVAL_MS) return;
      void syncStatus();
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [syncStatus]);

  // Countdown. Saat habis → verifikasi ke backend dulu; tombol tidak dibuka oleh timer lokal.
  useEffect(() => {
    if (blockedUntil === null) {
      setRemainingSeconds(0);
      return;
    }
    const tick = () => {
      const left = Math.ceil((blockedUntil - Date.now()) / 1000);
      if (left > 0) {
        setRemainingSeconds(left);
        return;
      }
      setRemainingSeconds(0);
      if (verifying.current) return;
      verifying.current = true;
      void syncStatus(undefined, { clearOnError: true }).finally(() => {
        verifying.current = false;
      });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [blockedUntil, syncStatus]);

  return { isBlocked: blockedUntil !== null, remainingSeconds, syncStatus, applyRetryAfter, setEmail };
}
