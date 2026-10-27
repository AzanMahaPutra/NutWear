import type { Metadata } from "next";
import { AdminSidebar } from "@/features/admin/components/AdminSidebar";
import { AuthGuard } from "@/components/shared/AuthGuard";

// Sengaja TANPA title khusus: title/metadata per halaman admin (mis. "Admin
// Dashboard") ikut terkirim di HTML ke siapa pun dan akan membongkar keberadaan
// panel. Judul tab untuk admin sah diatur di sisi client oleh AdminTopbar.
// `noindex` sama dengan yang dipasang Next pada halaman 404.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard requireRole="admin" onDenied="not-found">
      <div className="flex min-h-screen flex-col bg-neutral-50 lg:flex-row">
        <AdminSidebar />
        <div className="flex-1">{children}</div>
      </div>
    </AuthGuard>
  );
}
