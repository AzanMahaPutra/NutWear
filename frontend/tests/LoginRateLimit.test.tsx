/**
 * UPDATE 11 — Rate limit login di UI: status blokir selalu diperoleh dari BACKEND
 * (bukan hanya state React), countdown, tombol nonaktif, dan backend tetap memutuskan.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

const getLoginBlockStatus = vi.fn();
const login = vi.fn();
vi.mock("@/services/authService", () => ({
  authService: {
    getLoginBlockStatus: (...a: unknown[]) => getLoginBlockStatus(...a),
    login: (...a: unknown[]) => login(...a),
    signInWithGoogle: vi.fn(),
  },
}));

import { LoginForm } from "@/features/auth/components/LoginForm";
import { useToastStore } from "@/stores/toastStore";

const showToast = vi.fn();

function apiError(status: number, data: Record<string, unknown>, headers: Record<string, string> = {}) {
  return new AxiosError("fail", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    data,
    headers: new AxiosHeaders(headers),
    config: { headers: new AxiosHeaders() },
  });
}
const blockedStatus = (seconds: number) => ({ blocked: true, retryAfterSeconds: seconds });
const freeStatus = { blocked: false, retryAfterSeconds: 0 };

const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const button = () => screen.getByRole("button", { name: /MASUK|COBA LAGI DALAM|Memproses/ }) as HTMLButtonElement;
const countdown = () => screen.queryByTestId("login-countdown")?.textContent ?? null;

async function fillAndSubmit(email = "budi@nutwear.id", password = "salah123") {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  await act(async () => { fireEvent.click(button()); });
  await flush();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  getLoginBlockStatus.mockReset();
  login.mockReset();
  push.mockClear();
  showToast.mockClear();
  useToastStore.setState({ showToast });
});
afterEach(() => vi.useRealTimers());

describe("status blokir diperoleh dari backend", () => {
  it("saat dimuat: menanyakan status ke backend dan menampilkan pesan + countdown, tombol nonaktif", async () => {
    getLoginBlockStatus.mockResolvedValue(blockedStatus(300));
    render(<LoginForm />);
    await flush();
    expect(getLoginBlockStatus).toHaveBeenCalledTimes(1);
    expect(getLoginBlockStatus).toHaveBeenCalledWith(undefined);
    expect(screen.getByRole("alert").textContent).toMatch(/Terlalu banyak percobaan login/);
    expect(countdown()).toBe("05:00");
    expect(button().disabled).toBe(true);
    expect(button().textContent).toBe("COBA LAGI DALAM 05:00");
  });

  it("refresh / tab baru: komponen dibuat ulang tanpa state — blokir tetap tampil karena dibaca ulang dari backend", async () => {
    getLoginBlockStatus.mockResolvedValue(blockedStatus(300));
    const first = render(<LoginForm />);
    await flush();
    await advance(60_000);
    expect(countdown()).toBe("04:00");

    first.unmount(); // "refresh": semua state React hilang
    getLoginBlockStatus.mockResolvedValue(blockedStatus(240)); // backend: sisa 240 detik
    render(<LoginForm />); // "tab baru"
    await flush();
    expect(getLoginBlockStatus).toHaveBeenCalledTimes(2);
    expect(countdown()).toBe("04:00");
    expect(button().disabled).toBe(true);
  });

  it("tidak diblokir: tombol aktif, tanpa pesan blokir", async () => {
    getLoginBlockStatus.mockResolvedValue(freeStatus);
    render(<LoginForm />);
    await flush();
    expect(button().disabled).toBe(false);
    expect(button().textContent).toBe("MASUK");
    expect(screen.queryByTestId("login-countdown")).toBeNull();
  });

  it("selesai mengisi email: status akun itu ditanyakan ke backend", async () => {
    getLoginBlockStatus.mockResolvedValueOnce(freeStatus); // saat dimuat (tanpa email)
    render(<LoginForm />);
    await flush();

    getLoginBlockStatus.mockResolvedValueOnce(blockedStatus(180));
    const email = screen.getByLabelText("Email");
    fireEvent.change(email, { target: { value: " Budi@NutWear.id " } });
    fireEvent.blur(email);
    await flush();
    expect(getLoginBlockStatus).toHaveBeenLastCalledWith("Budi@NutWear.id");
    expect(countdown()).toBe("03:00");
    expect(button().disabled).toBe(true);

    // Email lain (akun lain) tidak terblokir → UI kembali terbuka.
    getLoginBlockStatus.mockResolvedValueOnce(freeStatus);
    fireEvent.change(email, { target: { value: "lain@nutwear.id" } });
    fireEvent.blur(email);
    await flush();
    expect(button().disabled).toBe(false);
  });

  it("tab kembali aktif: menanyakan ulang (blokir bisa dipicu di tab lain)", async () => {
    getLoginBlockStatus.mockResolvedValueOnce(freeStatus);
    render(<LoginForm />);
    await flush();
    await advance(5_000);
    getLoginBlockStatus.mockResolvedValueOnce(blockedStatus(200));
    act(() => { window.dispatchEvent(new Event("focus")); });
    await flush();
    expect(countdown()).toBe("03:20");
  });
});

describe("percobaan login yang diblokir backend (429)", () => {
  it("429: pesan + countdown dari retryAfterSeconds backend, tombol nonaktif, tidak ada request ulang otomatis", async () => {
    getLoginBlockStatus.mockResolvedValue(freeStatus);
    login.mockRejectedValue(apiError(429, { retryAfterSeconds: 300 }, { "retry-after": "300" }));
    render(<LoginForm />);
    await flush();
    await fillAndSubmit();
    expect(login).toHaveBeenCalledTimes(1);
    expect(countdown()).toBe("05:00");
    expect(button().disabled).toBe(true);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining("5 menit"), "error");

    await advance(1_000);
    expect(countdown()).toBe("04:59");
    // Klik/submit lagi saat terkunci: tidak mengirim request.
    fireEvent.submit(screen.getByLabelText("Email").closest("form")!);
    await flush();
    expect(login).toHaveBeenCalledTimes(1);
  });

  it("jika UI belum tahu soal blokir, backend tetap memutuskan: request dikirim dan 429-nya ditampilkan", async () => {
    getLoginBlockStatus.mockRejectedValue(new Error("network")); // status tidak diketahui
    render(<LoginForm />);
    await flush();
    expect(button().disabled).toBe(false); // UI tidak mengunci tanpa dasar
    login.mockRejectedValue(apiError(429, { retryAfterSeconds: 120 }));
    await fillAndSubmit();
    expect(login).toHaveBeenCalledTimes(1);
    expect(countdown()).toBe("02:00");
  });

  it("429 tanpa waktu tunggu: menanyakan status resmi ke backend dengan email yang dipakai", async () => {
    getLoginBlockStatus.mockResolvedValueOnce(freeStatus);
    login.mockRejectedValue(apiError(429, {}));
    render(<LoginForm />);
    await flush();
    getLoginBlockStatus.mockResolvedValueOnce(blockedStatus(150));
    await fillAndSubmit("budi@nutwear.id");
    expect(getLoginBlockStatus).toHaveBeenLastCalledWith("budi@nutwear.id");
    expect(countdown()).toBe("02:30");
  });
});

describe("kedaluwarsa", () => {
  it("countdown habis → diverifikasi ke backend; jika sudah berakhir tombol aktif dan login berhasil", async () => {
    getLoginBlockStatus.mockResolvedValueOnce(blockedStatus(300));
    render(<LoginForm />);
    await flush();
    expect(button().disabled).toBe(true);

    getLoginBlockStatus.mockResolvedValue(freeStatus);
    await advance(300_000);
    expect(getLoginBlockStatus).toHaveBeenCalledTimes(2); // verifikasi saat habis
    expect(button().disabled).toBe(false);
    expect(button().textContent).toBe("MASUK");

    login.mockResolvedValue({ id: "u1", email: "budi@nutwear.id", role: "customer" });
    await fillAndSubmit("budi@nutwear.id", "Benar123");
    expect(login).toHaveBeenCalledWith({ email: "budi@nutwear.id", password: "Benar123" });
    expect(push).toHaveBeenCalled();
  });

  it("timer lokal habis tapi backend bilang MASIH diblokir (mis. selisih jam) → tetap terkunci dengan sisa baru", async () => {
    getLoginBlockStatus.mockResolvedValueOnce(blockedStatus(60));
    render(<LoginForm />);
    await flush();
    getLoginBlockStatus.mockResolvedValue(blockedStatus(30));
    await advance(60_000);
    expect(button().disabled).toBe(true);
    expect(countdown()).toBe("00:30");
  });

  it("selagi menunggu jawaban verifikasi, tombol TIDAK dibuka oleh timer lokal", async () => {
    getLoginBlockStatus.mockResolvedValueOnce(blockedStatus(2));
    render(<LoginForm />);
    await flush();
    let release!: (v: unknown) => void;
    getLoginBlockStatus.mockReturnValue(new Promise((r) => { release = r; })); // verifikasi menggantung
    await advance(3_000);
    expect(button().disabled).toBe(true);
    await act(async () => { release(freeStatus); });
    await flush();
    expect(button().disabled).toBe(false);
  });

  it("verifikasi saat habis gagal (jaringan) → tidak terkunci selamanya; backend tetap memutuskan saat login", async () => {
    getLoginBlockStatus.mockResolvedValueOnce(blockedStatus(2));
    render(<LoginForm />);
    await flush();
    getLoginBlockStatus.mockRejectedValue(new Error("network"));
    await advance(3_000);
    expect(button().disabled).toBe(false);
  });
});

describe("kegagalan penyimpanan di backend (503)", () => {
  it("login ditolak 503: pesan dari backend ditampilkan, form tidak dianggap diblokir 5 menit", async () => {
    getLoginBlockStatus.mockResolvedValue(freeStatus);
    login.mockRejectedValue(apiError(503, { success: false, message: "Layanan login sedang tidak tersedia sementara. Silakan coba lagi beberapa saat lagi." }));
    render(<LoginForm />);
    await flush();
    await fillAndSubmit();
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/tidak tersedia sementara/), "error");
    expect(screen.queryByTestId("login-countdown")).toBeNull();
    expect(push).not.toHaveBeenCalled();
    expect(button().disabled).toBe(false);
  });
});
