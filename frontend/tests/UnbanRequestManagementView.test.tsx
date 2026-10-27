/**
 * UPDATE 09 — Tes UI Permohonan Unban (/admin/permohonan-unban): search, filter status,
 * pagination, hapus dengan konfirmasi (batal, loading, submit ganda, gagal), dan error API.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError } from "axios";

vi.mock("@/services/unbanRequestService", () => ({
  unbanRequestService: { getRequests: vi.fn(), approve: vi.fn(), reject: vi.fn(), remove: vi.fn() },
}));

import { unbanRequestService, UnbanRequest, UnbanRequestListMeta } from "@/services/unbanRequestService";
import { UnbanRequestManagementView } from "@/features/admin/components/UnbanRequestManagementView";
import { useToastStore } from "@/stores/toastStore";

const getRequests = vi.mocked(unbanRequestService.getRequests);
const approve = vi.mocked(unbanRequestService.approve);
const remove = vi.mocked(unbanRequestService.remove);

const reqOf = (n: number, extra: Partial<UnbanRequest> = {}): UnbanRequest => ({
  id: `req-${n}`,
  userId: `user-${n}`,
  namaUser: `Pemohon ${n}`,
  email: `pemohon${n}@toko.id`,
  bannedReason: "Spam Review",
  requestReason: `Mohon dibuka ${n}`,
  status: "ditolak",
  createdAt: "2026-06-01T00:00:00Z",
  processedAt: "2026-06-02T00:00:00Z",
  ...extra,
});
const page = (items: UnbanRequest[], meta: Partial<UnbanRequestListMeta> = {}) => ({
  items,
  meta: { page: 1, limit: 10, total: items.length, totalPages: 1, ...meta },
});
const lastArgs = () => getRequests.mock.calls[getRequests.mock.calls.length - 1][0]!;
const search = () => screen.getByLabelText("Cari permohonan");
const toasts = () => useToastStore.getState().toasts.map((t) => `${t.type}:${t.message}`);

const PENDING = reqOf(1, { status: "menunggu", processedAt: null });
const REJECTED = reqOf(2);

beforeEach(() => {
  getRequests.mockReset();
  approve.mockReset();
  remove.mockReset();
  useToastStore.setState({ toasts: [] });
  getRequests.mockResolvedValue(page([PENDING, REJECTED]));
});

describe("UnbanRequestManagementView — search, filter, pagination", () => {
  it("memuat awal tanpa search/status di halaman 1", async () => {
    render(<UnbanRequestManagementView />);
    expect(await screen.findByText("Pemohon 1")).toBeInTheDocument();
    expect(getRequests).toHaveBeenCalledTimes(1);
    expect(lastArgs()).toMatchObject({ search: "", status: undefined, page: 1, limit: 10 });
    expect(screen.getByRole("status")).toHaveTextContent("Menampilkan 1–2 dari 2 permohonan");
  });

  it("debounce: satu request dengan kata kunci ter-trim; batas 100 karakter", async () => {
    const user = userEvent.setup();
    render(<UnbanRequestManagementView />);
    await screen.findByText("Pemohon 1");
    getRequests.mockClear();
    expect(search()).toHaveAttribute("maxlength", "100");

    await user.type(search(), "  budi@mail  ");
    expect(getRequests).not.toHaveBeenCalled();
    await waitFor(() => expect(getRequests).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(lastArgs()).toMatchObject({ search: "budi@mail", page: 1 });
    await new Promise((r) => setTimeout(r, 600));
    expect(getRequests).toHaveBeenCalledTimes(1);
  });

  it("filter status dikirim ke backend, kembali ke halaman 1, dan digabung dengan search", async () => {
    const user = userEvent.setup();
    getRequests.mockResolvedValue(page([REJECTED], { total: 25, totalPages: 3 }));
    render(<UnbanRequestManagementView />);
    await screen.findByText("Pemohon 2");

    getRequests.mockResolvedValue(page([reqOf(11)], { page: 2, total: 25, totalPages: 3 }));
    await user.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => expect(lastArgs()).toMatchObject({ page: 2 }));

    getRequests.mockClear();
    getRequests.mockResolvedValue(page([PENDING], { total: 1 }));
    await user.selectOptions(screen.getByLabelText("Status"), "menunggu");
    await waitFor(() => expect(getRequests).toHaveBeenCalledTimes(1));
    expect(lastArgs()).toMatchObject({ status: "menunggu", page: 1, search: "" });

    await user.type(search(), "abc");
    await waitFor(() => expect(lastArgs()).toMatchObject({ search: "abc", status: "menunggu", page: 1 }), { timeout: 2000 });
  });

  it("ganti kata kunci dari halaman > 1 kembali ke halaman 1 dengan satu request; pagination menjaga kata kunci", async () => {
    const user = userEvent.setup();
    getRequests.mockResolvedValue(page([REJECTED], { total: 30, totalPages: 3 }));
    render(<UnbanRequestManagementView />);
    await screen.findByText("Pemohon 2");
    getRequests.mockResolvedValue(page([reqOf(11)], { page: 2, total: 30, totalPages: 3 }));
    await user.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => expect(lastArgs()).toMatchObject({ page: 2 }));

    getRequests.mockClear();
    getRequests.mockResolvedValue(page(Array.from({ length: 10 }, (_, i) => reqOf(i + 20)), { total: 23, totalPages: 3 }));
    await user.type(search(), "pem");
    await waitFor(() => expect(getRequests).toHaveBeenCalled(), { timeout: 2000 });
    await new Promise((r) => setTimeout(r, 600));
    expect(getRequests).toHaveBeenCalledTimes(1);
    expect(lastArgs()).toMatchObject({ search: "pem", page: 1 });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent('Menampilkan 1–10 dari 23 permohonan untuk "pem"'));

    getRequests.mockResolvedValue(page([reqOf(40)], { page: 3, total: 23, totalPages: 3 }));
    await user.click(screen.getByRole("button", { name: "3" }));
    await waitFor(() => expect(lastArgs()).toMatchObject({ search: "pem", page: 3 }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Menampilkan 21–23 dari 23"));
  });

  it("hasil kosong: pesan khusus + reset mengembalikan daftar", async () => {
    const user = userEvent.setup();
    render(<UnbanRequestManagementView />);
    await screen.findByText("Pemohon 1");
    getRequests.mockResolvedValue(page([], { total: 0 }));
    await user.type(search(), "zzz");
    expect(await screen.findByText("Permohonan tidak ditemukan", {}, { timeout: 2000 })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    getRequests.mockResolvedValue(page([PENDING, REJECTED]));
    await user.click(screen.getByRole("button", { name: "Reset pencarian & filter" }));
    expect(await screen.findByText("Pemohon 1")).toBeInTheDocument();
    expect(lastArgs()).toMatchObject({ search: "", status: undefined, page: 1 });
    expect(search()).toHaveValue("");
  });

  it("tanpa data & tanpa filter: 'Belum ada permohonan unban'", async () => {
    getRequests.mockResolvedValue(page([], { total: 0 }));
    render(<UnbanRequestManagementView />);
    expect(await screen.findByText("Belum ada permohonan unban")).toBeInTheDocument();
  });

  it("kegagalan API pada daftar: pesan error + Coba lagi dengan query yang sama", async () => {
    const user = userEvent.setup();
    render(<UnbanRequestManagementView />);
    await screen.findByText("Pemohon 1");
    getRequests.mockRejectedValue(new AxiosError("Network Error", "ERR_NETWORK"));
    await user.type(search(), "budi");
    const alert = await screen.findByRole("alert", {}, { timeout: 2000 });
    expect(alert).toHaveTextContent("Gagal memuat permohonan unban");
    expect(screen.queryByText("Pemohon 1")).not.toBeInTheDocument();

    getRequests.mockResolvedValue(page([reqOf(7, { namaUser: "Budi Santoso" })]));
    await user.click(within(alert).getByRole("button", { name: /Coba lagi/ }));
    expect(await screen.findByText("Budi Santoso")).toBeInTheDocument();
    expect(lastArgs()).toMatchObject({ search: "budi" });
  });

  it("Setujui tetap berfungsi dan memuat ulang dengan search/filter aktif", async () => {
    const user = userEvent.setup();
    render(<UnbanRequestManagementView />);
    await screen.findByText("Pemohon 1");
    approve.mockResolvedValue({} as never);
    getRequests.mockClear();
    await user.click(screen.getByRole("button", { name: /Setujui/ }));
    await waitFor(() => expect(approve).toHaveBeenCalledWith("req-1"));
    await waitFor(() => expect(getRequests).toHaveBeenCalledTimes(1));
  });
});

describe("UnbanRequestManagementView — hapus dengan konfirmasi", () => {
  async function openDeleteDialog(user: ReturnType<typeof userEvent.setup>) {
    render(<UnbanRequestManagementView />);
    await screen.findByText("Pemohon 2");
    const row = screen.getByText("Pemohon 2").closest("tr")!;
    await user.click(within(row).getByRole("button", { name: "Hapus" }));
    return screen.findByRole("dialog").catch(() => screen.getByText("Hapus Permohonan Unban"));
  }

  it("permohonan 'Menunggu' tidak punya tombol hapus; yang sudah diproses punya", async () => {
    render(<UnbanRequestManagementView />);
    await screen.findByText("Pemohon 1");
    const pendingRow = screen.getByText("Pemohon 1").closest("tr")!;
    const doneRow = screen.getByText("Pemohon 2").closest("tr")!;
    expect(within(pendingRow).queryByRole("button", { name: "Hapus" })).not.toBeInTheDocument();
    expect(within(doneRow).getByRole("button", { name: "Hapus" })).toBeInTheDocument();
  });

  it("klik hapus menampilkan konfirmasi berisi identitas permohonan, belum ada request DELETE", async () => {
    const user = userEvent.setup();
    await openDeleteDialog(user);
    expect(screen.getByText("Hapus Permohonan Unban")).toBeInTheDocument();
    const dlg = screen.getByText(/ingin menghapus permohonan unban berikut/).closest("div")!.parentElement!;
    expect(within(dlg).getByText("Pemohon 2")).toBeInTheDocument();
    expect(within(dlg).getByText("pemohon2@toko.id")).toBeInTheDocument();
    expect(within(dlg).getByText("Mohon dibuka 2")).toBeInTheDocument();
    expect(within(dlg).getByText("Ditolak")).toBeInTheDocument();
    expect(screen.getByText(/Akun pengguna dan data transaksinya tidak terpengaruh/)).toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();
  });

  it("Batal menutup dialog tanpa request DELETE dan data tetap", async () => {
    const user = userEvent.setup();
    await openDeleteDialog(user);
    await user.click(screen.getByRole("button", { name: "Batal" }));
    await waitFor(() => expect(screen.queryByText("Hapus Permohonan Unban")).not.toBeInTheDocument());
    expect(remove).not.toHaveBeenCalled();
    expect(screen.getByText("Pemohon 2")).toBeInTheDocument();
  });

  it("Konfirmasi: loading, submit ganda dicegah (satu DELETE), sukses -> toast + daftar dimuat ulang", async () => {
    const user = userEvent.setup();
    await openDeleteDialog(user);
    let resolveDelete: (v: { id: string }) => void = () => {};
    remove.mockImplementation(() => new Promise((r) => (resolveDelete = r)));
    getRequests.mockClear();

    const confirm = screen.getByRole("button", { name: "Ya, Hapus" });
    await user.dblClick(confirm); // dua klik cepat
    await user.click(confirm);
    expect(await screen.findByRole("button", { name: /Memproses/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Batal" })).toBeDisabled();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith("req-2");

    getRequests.mockResolvedValue(page([PENDING]));
    resolveDelete({ id: "req-2" });
    await waitFor(() => expect(screen.queryByText("Hapus Permohonan Unban")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText("Pemohon 2")).not.toBeInTheDocument());
    expect(getRequests).toHaveBeenCalledTimes(1);
    expect(toasts().some((t) => t.startsWith("success:") && t.includes("berhasil dihapus"))).toBe(true);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("gagal menghapus: pesan error di dialog, data tetap di tabel, bisa dicoba lagi", async () => {
    const user = userEvent.setup();
    await openDeleteDialog(user);
    remove.mockRejectedValueOnce(
      new AxiosError("fail", "ERR_BAD_RESPONSE", undefined, undefined, {
        status: 500,
        data: { success: false, message: "Database sedang bermasalah" },
      } as never)
    );
    getRequests.mockClear();
    await user.click(screen.getByRole("button", { name: "Ya, Hapus" }));

    expect(await screen.findByText("Database sedang bermasalah", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Hapus Permohonan Unban")).toBeInTheDocument(); // dialog tetap terbuka
    expect(screen.getByText("Pemohon 2", { selector: "td" })).toBeInTheDocument(); // baris tetap
    expect(getRequests).not.toHaveBeenCalled(); // tidak ada reload yang menghapus data dari UI
    expect(toasts().some((t) => t.startsWith("error:"))).toBe(true);
    expect(screen.getByRole("button", { name: "Ya, Hapus" })).toBeEnabled();

    remove.mockResolvedValueOnce({ id: "req-2" });
    getRequests.mockResolvedValue(page([PENDING]));
    await user.click(screen.getByRole("button", { name: "Ya, Hapus" }));
    await waitFor(() => expect(screen.queryByText("Pemohon 2")).not.toBeInTheDocument());
    expect(remove).toHaveBeenCalledTimes(2);
  });

  it("409 dari backend (masih menunggu) ditampilkan sebagai error dan data tetap", async () => {
    const user = userEvent.setup();
    await openDeleteDialog(user);
    remove.mockRejectedValueOnce(
      new AxiosError("conflict", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 409,
        data: { success: false, message: "Permohonan yang masih menunggu harus diproses dulu" },
      } as never)
    );
    await user.click(screen.getByRole("button", { name: "Ya, Hapus" }));
    expect(await screen.findByText("Permohonan yang masih menunggu harus diproses dulu", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Pemohon 2", { selector: "td" })).toBeInTheDocument();
  });

  it("404 (sudah dihapus di tempat lain): error ditampilkan dan daftar disinkronkan", async () => {
    const user = userEvent.setup();
    await openDeleteDialog(user);
    remove.mockRejectedValueOnce(
      new AxiosError("nf", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 404,
        data: { success: false, message: "Permohonan unban tidak ditemukan" },
      } as never)
    );
    getRequests.mockClear();
    getRequests.mockResolvedValue(page([PENDING]));
    await user.click(screen.getByRole("button", { name: "Ya, Hapus" }));
    await waitFor(() => expect(getRequests).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText("Pemohon 2", { selector: "td" })).not.toBeInTheDocument());
  });
});
