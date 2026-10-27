"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/stores/authStore";
import { ROUTES } from "@/constants/routes";
import { Container } from "@/components/ui/Container";
import { ProductCardSkeleton } from "@/components/ui/Skeleton";
import { NotFoundView } from "@/components/shared/NotFoundView";

interface AuthGuardProps {
  children: React.ReactNode;
  requireRole?: "admin" | "customer";
  /**
   * Perilaku bila pengunjung tidak berhak:
   * - "redirect" (default): belum login -> /login, role salah -> beranda.
   * - "not-found": TIDAK redirect dan TIDAK ada pesan khusus; render tampilan 404
   *   yang sama persis dengan halaman yang tidak ada, URL tetap. Dipakai untuk
   *   /admin supaya keberadaan panel admin tidak terungkap.
   */
  onDenied?: "redirect" | "not-found";
}

/**
 * Guard reusable untuk halaman yang butuh login (Profile, Riwayat Pesanan)
 * atau khusus role tertentu (Admin Dashboard). Menunggu AuthProvider selesai
 * silent-refresh (isInitializing) sebelum memutuskan, supaya user yang sudah
 * login tidak sempat "dilempar" ke halaman login saat refresh halaman.
 *
 * Catatan keamanan: guard ini hanya soal TAMPILAN. Otorisasi sebenarnya ada di
 * backend (requireAuth + requireRole pada setiap API admin).
 */
export function AuthGuard({ children, requireRole, onDenied = "redirect" }: AuthGuardProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const isInitializing = useAuthStore((s) => s.isInitializing);

  const allowed = !!user && (!requireRole || user.role === requireRole);
  // Pernah lolos pada mount ini? Bila sesi berakhir saat sedang di halaman, itu
  // bukan pengunjung asing -> arahkan ke login (bukan 404 yang membingungkan).
  const wasAllowed = useRef(false);
  if (allowed) wasAllowed.current = true;

  const mode404 = onDenied === "not-found" && !wasAllowed.current;

  useEffect(() => {
    if (isInitializing || allowed) return;
    if (mode404) return; // tampil 404 di tempat, tanpa redirect
    if (!user) {
      router.replace(ROUTES.login);
      return;
    }
    router.replace(ROUTES.home);
  }, [isInitializing, allowed, mode404, user, router]);

  if (isInitializing) {
    return (
      <Container className="py-10">
        <ProductCardSkeleton />
      </Container>
    );
  }

  if (!allowed) {
    if (mode404) return <NotFoundView />;
    return (
      <Container className="py-10">
        <ProductCardSkeleton />
      </Container>
    );
  }

  return <>{children}</>;
}
