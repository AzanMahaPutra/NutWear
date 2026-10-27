/**
 * UPDATE 08 — Tes UI pencarian pelanggan (/admin/pelanggan). Jalankan: `npm test`.
 * userService di-mock; yang diuji adalah perilaku view: debounce, reset halaman, hitungan
 * pagination, hasil kosong, error API, respons usang, dan pemuatan ulang setelah banned.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError } from "axios";

vi.mock("@/services/userService", () => ({
  userService: { getCustomers: vi.fn(), banUser: vi.fn() },
}));

import { userService, AdminCustomer, CustomerListMeta } from "@/services/userService";
import { CustomerManagementView } from "@/features/admin/components/CustomerManagementView";

const getCustomers = vi.mocked(userService.getCustomers);
const banUser = vi.mocked(userService.banUser);

const cust = (n: number, extra: Partial<AdminCustomer> = {}): AdminCustomer => ({
  id: `id-${n}`,
  namaLengkap: `Pelanggan ${n}`,
  email: `p${n}@toko.id`,
  noHp: "0812",
  joinedAt: "2026-01-01T00:00:00Z",
  status: "aktif",
  orderCount: 0,
  reviewCount: 0,
  ...extra,
});
const page = (items: AdminCustomer[], meta: Partial<CustomerListMeta> = {}) => ({
  items,
  meta: { page: 1, limit: 10, total: items.length, totalPages: 1, ...meta },
});
const lastArgs = () => getCustomers.mock.calls[getCustomers.mock.calls.length - 1][0]!;

beforeEach(() => {
  getCustomers.mockReset();
  banUser.mockReset();
  getCustomers.mockResolvedValue(page([cust(1), cust(2)], { total: 2 }));
});

describe("CustomerManagementView — pencarian", () => {
  it("memuat daftar awal tanpa search di halaman 1", async () => {
    render(<CustomerManagementView />);
    expect(await screen.findByText("Pelanggan 1")).toBeInTheDocument();
    expect(getCustomers).toHaveBeenCalledTimes(1);
    expect(lastArgs()).toMatchObject({ search: "", page: 1, limit: 10 });
    expect(screen.getByRole("status")).toHaveTextContent("Menampilkan 1–2 dari 2 pelanggan");
  });

  it("debounce: mengetik beberapa huruf hanya memicu SATU request dengan kata kunci ter-trim", async () => {
    const user = userEvent.setup();
    render(<CustomerManagementView />);
    await screen.findByText("Pelanggan 1");
    getCustomers.mockClear();

    await user.type(screen.getByLabelText("Cari pelanggan"), "  budi  ");
    expect(getCustomers).not.toHaveBeenCalled(); // belum lewat 400 ms
    await waitFor(() => expect(getCustomers).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(lastArgs()).toMatchObject({ search: "budi", page: 1 });
    await new Promise((r) => setTimeout(r, 600));
    expect(getCustomers).toHaveBeenCalledTimes(1);
  });

  it("input dibatasi 100 karakter", async () => {
    render(<CustomerManagementView />);
    expect(screen.getByLabelText("Cari pelanggan")).toHaveAttribute("maxlength", "100");
  });

  it("mengubah kata kunci dari halaman > 1 kembali ke halaman 1 dengan satu request", async () => {
    const user = userEvent.setup();
    getCustomers.mockResolvedValue(page([cust(1)], { total: 30, totalPages: 3 }));
    render(<CustomerManagementView />);
    await screen.findByText("Pelanggan 1");

    getCustomers.mockResolvedValue(page([cust(11)], { page: 2, total: 30, totalPages: 3 }));
    await user.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => expect(lastArgs()).toMatchObject({ page: 2, search: "" }));

    getCustomers.mockClear();
    getCustomers.mockResolvedValue(page([cust(5)], { page: 1, total: 4, totalPages: 1 }));
    await user.type(screen.getByLabelText("Cari pelanggan"), "abc");
    await waitFor(() => expect(getCustomers).toHaveBeenCalled(), { timeout: 2000 });
    await new Promise((r) => setTimeout(r, 600));
    expect(getCustomers).toHaveBeenCalledTimes(1);
    expect(lastArgs()).toMatchObject({ search: "abc", page: 1 });
  });

  it("pagination mempertahankan kata kunci dan hitungan mengikuti hasil pencarian", async () => {
    const user = userEvent.setup();
    getCustomers.mockResolvedValue(page([cust(1)], { total: 23, totalPages: 3 }));
    render(<CustomerManagementView />);
    await screen.findByText("Pelanggan 1");

    getCustomers.mockResolvedValue(page(Array.from({ length: 10 }, (_, i) => cust(i + 1)), { total: 23, totalPages: 3 }));
    await user.type(screen.getByLabelText("Cari pelanggan"), "pelanggan");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent('Menampilkan 1–10 dari 23 pelanggan untuk "pelanggan"'), { timeout: 2000 });
    expect(screen.getAllByRole("button", { name: /^[123]$/ })).toHaveLength(3);

    getCustomers.mockResolvedValue(page([cust(21), cust(22), cust(23)], { page: 3, total: 23, totalPages: 3 }));
    await user.click(screen.getByRole("button", { name: "3" }));
    await waitFor(() => expect(lastArgs()).toMatchObject({ search: "pelanggan", page: 3 }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent('Menampilkan 21–23 dari 23 pelanggan untuk "pelanggan"'));
  });

  it("hasil kosong: pesan khusus pencarian + tombol hapus mengembalikan daftar penuh", async () => {
    const user = userEvent.setup();
    render(<CustomerManagementView />);
    await screen.findByText("Pelanggan 1");

    getCustomers.mockResolvedValue(page([], { total: 0, totalPages: 1 }));
    await user.type(screen.getByLabelText("Cari pelanggan"), "zzz");
    expect(await screen.findByText("Pelanggan tidak ditemukan", {}, { timeout: 2000 })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "1" })).not.toBeInTheDocument();

    getCustomers.mockResolvedValue(page([cust(1), cust(2)], { total: 2 }));
    await user.click(screen.getByRole("button", { name: "Hapus pencarian" }));
    expect(await screen.findByText("Pelanggan 1")).toBeInTheDocument();
    expect(lastArgs()).toMatchObject({ search: "", page: 1 });
    expect(screen.getByLabelText("Cari pelanggan")).toHaveValue("");
  });

  it("tanpa data dan tanpa pencarian: 'Belum ada pelanggan'", async () => {
    getCustomers.mockResolvedValue(page([], { total: 0 }));
    render(<CustomerManagementView />);
    expect(await screen.findByText("Belum ada pelanggan")).toBeInTheDocument();
  });

  it("kegagalan API: tampil pesan error + Coba lagi memuat ulang dengan query yang sama", async () => {
    const user = userEvent.setup();
    render(<CustomerManagementView />);
    await screen.findByText("Pelanggan 1");

    getCustomers.mockRejectedValue(new AxiosError("Network Error", "ERR_NETWORK")); // tanpa respons server
    await user.type(screen.getByLabelText("Cari pelanggan"), "budi");
    const alert = await screen.findByRole("alert", {}, { timeout: 2000 });
    expect(alert).toHaveTextContent("Gagal memuat pelanggan");
    expect(screen.queryByText("Pelanggan 1")).not.toBeInTheDocument(); // data lama tidak dipajang sebagai hasil "budi"

    getCustomers.mockResolvedValue(page([cust(7, { namaLengkap: "Budi Santoso" })], { total: 1 }));
    await user.click(within(alert).getByRole("button", { name: /Coba lagi/ }));
    expect(await screen.findByText("Budi Santoso")).toBeInTheDocument();
    expect(lastArgs()).toMatchObject({ search: "budi", page: 1 });
  });

  it("error 500 dari backend menampilkan pesan dari server", async () => {
    const err = new AxiosError("Request failed", "ERR_BAD_RESPONSE", undefined, undefined, {
      status: 500,
      data: { success: false, message: "Database sedang bermasalah" },
    } as never);
    getCustomers.mockRejectedValue(err);
    render(<CustomerManagementView />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Database sedang bermasalah");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("respons usang tidak menimpa hasil query terbaru", async () => {
    const user = userEvent.setup();
    render(<CustomerManagementView />);
    await screen.findByText("Pelanggan 1");

    let resolveSlow: (v: ReturnType<typeof page>) => void = () => {};
    getCustomers.mockImplementationOnce(() => new Promise((r) => (resolveSlow = r)));
    await user.type(screen.getByLabelText("Cari pelanggan"), "lama");
    await waitFor(() => expect(lastArgs()).toMatchObject({ search: "lama" }), { timeout: 2000 });

    getCustomers.mockResolvedValueOnce(page([cust(9, { namaLengkap: "Hasil Baru" })], { total: 1 }));
    await user.clear(screen.getByLabelText("Cari pelanggan"));
    await user.type(screen.getByLabelText("Cari pelanggan"), "baru");
    expect(await screen.findByText("Hasil Baru", {}, { timeout: 2000 })).toBeInTheDocument();

    resolveSlow(page([cust(8, { namaLengkap: "Hasil Lama" })], { total: 1 }));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Hasil Lama")).not.toBeInTheDocument();
    expect(screen.getByText("Hasil Baru")).toBeInTheDocument();
  });

  it("aksi Banned tetap berfungsi dan memuat ulang dengan pencarian & halaman aktif", async () => {
    const user = userEvent.setup();
    getCustomers.mockResolvedValue(page([cust(1), cust(2, { status: "banned" })], { total: 2 }));
    render(<CustomerManagementView />);
    await screen.findByText("Pelanggan 1");
    expect(screen.getByText("Sudah dibanned")).toBeInTheDocument(); // status banned tetap tampil

    await user.type(screen.getByLabelText("Cari pelanggan"), "pel");
    await waitFor(() => expect(lastArgs()).toMatchObject({ search: "pel" }), { timeout: 2000 });
    await screen.findByText("Pelanggan 1");

    banUser.mockResolvedValue({} as never);
    await user.click(screen.getByRole("button", { name: /Banned/ }));
    fireEvent.change(await screen.findByPlaceholderText(/Contoh: Spam Review/), { target: { value: "Spam" } });
    getCustomers.mockClear();
    await user.click(screen.getByRole("button", { name: "Konfirmasi" }));

    await waitFor(() => expect(banUser).toHaveBeenCalledWith("id-1", "Spam"));
    await waitFor(() => expect(getCustomers).toHaveBeenCalledTimes(1));
    expect(lastArgs()).toMatchObject({ search: "pel", page: 1 });
  });
});
