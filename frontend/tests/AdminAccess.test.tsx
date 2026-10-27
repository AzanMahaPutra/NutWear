/**
 * UPDATE 10 — Akses /admin: pengunjung tanpa hak harus melihat 404 yang identik
 * dengan halaman yang tidak ada, tanpa redirect/pesan yang membongkar panel admin.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import type { User } from "@/types/user";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));
// Navbar/Footer memakai store & service lain; untuk tes ini cukup pembungkus sederhana
// (dipakai identik oleh 404 asli maupun 404 hasil guard, jadi perbandingan tetap adil).
vi.mock("@/components/layout/MainLayout", () => ({
  MainLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}));
vi.mock("@/features/admin/components/AdminSidebar", () => ({
  AdminSidebar: () => <nav data-testid="admin-sidebar">SIDEBAR-ADMIN</nav>,
}));

import { useAuthStore } from "@/stores/authStore";
import { AuthGuard } from "@/components/shared/AuthGuard";
import { NotFoundView } from "@/components/shared/NotFoundView";
import NotFound from "@/app/not-found";
import AdminLayout, { metadata } from "@/app/admin/layout";
import { ROUTES } from "@/constants/routes";

const mkUser = (role: "admin" | "customer"): User => ({ id: "u1", email: "x@y.id", namaLengkap: "Tester", role } as unknown as User);
const setAuth = (user: User | null, isInitializing = false) =>
  act(() => useAuthStore.setState({ user, isAuthenticated: !!user, isInitializing }));

const renderAdmin = () =>
  render(
    <AdminLayout>
      <div>KONTEN-RAHASIA-ADMIN</div>
    </AdminLayout>
  );

beforeEach(() => {
  replace.mockClear();
  setAuth(null, true);
});

describe("/admin — pengunjung tanpa hak", () => {
  it("belum login: tampil 404, tanpa redirect, tanpa konten/sidebar admin", () => {
    setAuth(null, false);
    renderAdmin();
    expect(screen.getByText("404 - Halaman Tidak Ditemukan")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByText("KONTEN-RAHASIA-ADMIN")).toBeNull();
    expect(screen.queryByTestId("admin-sidebar")).toBeNull();
  });

  it("login sebagai customer: 404 yang sama, tanpa redirect ke beranda", () => {
    setAuth(mkUser("customer"), false);
    renderAdmin();
    expect(screen.getByText("404 - Halaman Tidak Ditemukan")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByText("KONTEN-RAHASIA-ADMIN")).toBeNull();
  });

  it("DOM 404 untuk belum-login, customer, dan not-found.tsx asli identik", () => {
    setAuth(null, false);
    const a = renderAdmin().container.innerHTML;
    document.body.innerHTML = "";
    setAuth(mkUser("customer"), false);
    const b = renderAdmin().container.innerHTML;
    document.body.innerHTML = "";
    const real = render(<NotFound />).container.innerHTML;
    expect(a).toBe(real);
    expect(b).toBe(real);
    expect(real).toBe(render(<NotFoundView />).container.innerHTML);
  });

  it("teks 404 tidak menyebut admin/akses/login", () => {
    setAuth(null, false);
    const { container } = renderAdmin();
    expect(container.textContent ?? "").not.toMatch(/admin|akses|login|masuk|izin|forbidden/i);
  });

  it("selama pengecekan sesi: skeleton netral (bukan konten admin, bukan 404 palsu)", () => {
    setAuth(null, true);
    renderAdmin();
    expect(screen.queryByText("KONTEN-RAHASIA-ADMIN")).toBeNull();
    expect(screen.queryByText("404 - Halaman Tidak Ditemukan")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it("metadata layout: noindex dan tidak ada title khas admin", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect((metadata as { title?: unknown }).title).toBeUndefined();
  });
});

describe("/admin — admin sah", () => {
  it("admin melihat konten + sidebar, tanpa 404/redirect", () => {
    setAuth(mkUser("admin"), false);
    renderAdmin();
    expect(screen.getByText("KONTEN-RAHASIA-ADMIN")).toBeInTheDocument();
    expect(screen.getByTestId("admin-sidebar")).toBeInTheDocument();
    expect(screen.queryByText("404 - Halaman Tidak Ditemukan")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it("refresh halaman: skeleton dulu, lalu konten admin saat sesi pulih", () => {
    setAuth(null, true);
    renderAdmin();
    expect(screen.queryByText("KONTEN-RAHASIA-ADMIN")).toBeNull();
    setAuth(mkUser("admin"), false);
    expect(screen.getByText("KONTEN-RAHASIA-ADMIN")).toBeInTheDocument();
    expect(screen.queryByText("404 - Halaman Tidak Ditemukan")).toBeNull();
  });

  it("sesi admin berakhir saat sedang di halaman: ke /login (bukan 404 membingungkan)", () => {
    setAuth(mkUser("admin"), false);
    renderAdmin();
    setAuth(null, false);
    expect(replace).toHaveBeenCalledWith(ROUTES.login);
    expect(screen.queryByText("404 - Halaman Tidak Ditemukan")).toBeNull();
  });
});

describe("AuthGuard mode default tidak berubah (Profile, Keranjang, dst.)", () => {
  it("belum login -> redirect ke /login", () => {
    setAuth(null, false);
    render(<AuthGuard><div>PROFIL</div></AuthGuard>);
    expect(replace).toHaveBeenCalledWith(ROUTES.login);
    expect(screen.queryByText("PROFIL")).toBeNull();
    expect(screen.queryByText("404 - Halaman Tidak Ditemukan")).toBeNull();
  });

  it("role salah -> redirect ke beranda", () => {
    setAuth(mkUser("customer"), false);
    render(<AuthGuard requireRole="admin"><div>X</div></AuthGuard>);
    expect(replace).toHaveBeenCalledWith(ROUTES.home);
  });

  it("login -> konten tampil", () => {
    setAuth(mkUser("customer"), false);
    render(<AuthGuard><div>PROFIL</div></AuthGuard>);
    expect(screen.getByText("PROFIL")).toBeInTheDocument();
  });
});

describe("404 publik tetap utuh", () => {
  it("not-found.tsx menampilkan judul, teks, dan tautan beranda", () => {
    render(<NotFound />);
    expect(screen.getByText("404 - Halaman Tidak Ditemukan")).toBeInTheDocument();
    expect(screen.getByText(/tidak ada atau sudah dipindahkan/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Kembali ke Beranda" })).toHaveAttribute("href", ROUTES.home);
  });
});
