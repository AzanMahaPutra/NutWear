import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

const register = vi.fn();
const verifyOtp = vi.fn();
const resendOtp = vi.fn();
const login = vi.fn();
vi.mock("@/services/authService", () => ({
  authService: {
    register: (...a: unknown[]) => register(...a),
    verifyOtp: (...a: unknown[]) => verifyOtp(...a),
    resendOtp: (...a: unknown[]) => resendOtp(...a),
    login: (...a: unknown[]) => login(...a),
    getLoginBlockStatus: vi.fn().mockResolvedValue({ blocked: false, retryAfterSeconds: 0 }),
    signInWithGoogle: vi.fn(),
  },
}));

import { RegisterForm } from "@/features/auth/components/RegisterForm";
import { LoginForm } from "@/features/auth/components/LoginForm";
import { OtpVerificationModal } from "@/features/auth/components/OtpVerificationModal";
import { useToastStore } from "@/stores/toastStore";

const showToast = vi.fn();

function apiError(status: number, data: Record<string, unknown>) {
  return new AxiosError("fail", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    data,
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders() },
  });
}

const challenge = (overrides: Record<string, unknown> = {}) => ({
  email: "budi@mail.com",
  sent: true,
  expiresInSeconds: 300,
  resendAvailableInSeconds: 60,
  ...overrides,
});

const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const boxes = () =>
  (screen.getAllByRole("textbox") as HTMLInputElement[]).filter((el) => el.getAttribute("aria-label")?.startsWith("Digit"));
const resendButton = () => screen.getByRole("button", { name: /Kirim Ulang Kode/ }) as HTMLButtonElement;
const verifyButton = () => screen.getByRole("button", { name: /VERIFIKASI|Memverifikasi/ }) as HTMLButtonElement;

function typeCode(code: string) {
  boxes().forEach((box, i) => fireEvent.change(box, { target: { value: code[i] ?? "" } }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  [register, verifyOtp, resendOtp, login, push, showToast].forEach((m) => m.mockReset());
  useToastStore.setState({ showToast });
});
afterEach(() => vi.useRealTimers());

describe("OtpVerificationModal", () => {
  function renderModal(props: Partial<React.ComponentProps<typeof OtpVerificationModal>> = {}) {
    const onVerified = vi.fn();
    const onClose = vi.fn();
    render(
      <OtpVerificationModal
        open
        email="budi@mail.com"
        initialChallenge={challenge()}
        onClose={onClose}
        onVerified={onVerified}
        {...props}
      />
    );
    return { onVerified, onClose };
  }

  it("menampilkan 6 kotak angka, hitung mundur masa berlaku, dan tombol kirim ulang terkunci 60 detik", () => {
    renderModal();
    expect(boxes()).toHaveLength(6);
    expect(screen.getByTestId("otp-expiry").textContent).toContain("05:00");
    expect(resendButton().disabled).toBe(true);
    expect(resendButton().textContent).toContain("01:00");
    expect(verifyButton().disabled).toBe(true);
  });

  it("hitung mundur berjalan dan tombol kirim ulang aktif setelah 60 detik", async () => {
    renderModal();
    await advance(59_000);
    expect(resendButton().disabled).toBe(true);
    await advance(1_000);
    expect(resendButton().disabled).toBe(false);
    expect(screen.getByTestId("otp-expiry").textContent).toContain("04:00");
  });

  it("paste 6 digit mengisi semua kotak dan mengabaikan karakter non-angka", () => {
    renderModal();
    fireEvent.paste(boxes()[0], { clipboardData: { getData: () => "12-34 56" } });
    expect(boxes().map((b) => b.value).join("")).toBe("123456");
    expect(verifyButton().disabled).toBe(false);
  });

  it("kode benar: memanggil verifyOtp, menampilkan toast sukses, dan memanggil onVerified", async () => {
    verifyOtp.mockResolvedValue("Email berhasil diverifikasi, silakan masuk");
    const { onVerified } = renderModal();
    typeCode("123456");
    await act(async () => { fireEvent.click(verifyButton()); });
    await flush();
    expect(verifyOtp).toHaveBeenCalledWith({ email: "budi@mail.com", otp: "123456" });
    expect(showToast).toHaveBeenCalledWith("Email berhasil diverifikasi, silakan masuk");
    expect(onVerified).toHaveBeenCalledTimes(1);
  });

  it("kode salah: menampilkan pesan error jelas, mengosongkan kotak, tidak memanggil onVerified", async () => {
    verifyOtp.mockRejectedValue(apiError(400, { code: "OTP_INVALID", message: "Kode OTP salah. Sisa percobaan: 4." }));
    const { onVerified } = renderModal();
    typeCode("111111");
    await act(async () => { fireEvent.click(verifyButton()); });
    await flush();
    expect(screen.getByRole("alert").textContent).toBe("Kode OTP salah. Sisa percobaan: 4.");
    expect(boxes().every((b) => b.value === "")).toBe(true);
    expect(onVerified).not.toHaveBeenCalled();
  });

  it("kode kedaluwarsa dari server: menampilkan pesan, mengunci tombol verifikasi", async () => {
    verifyOtp.mockRejectedValue(apiError(400, { code: "OTP_EXPIRED", message: "Kode OTP sudah kedaluwarsa. Silakan kirim ulang kode." }));
    renderModal();
    typeCode("111111");
    await act(async () => { fireEvent.click(verifyButton()); });
    await flush();
    expect(screen.getByRole("alert").textContent).toContain("kedaluwarsa");
    expect(screen.getByTestId("otp-expiry").textContent).toContain("kedaluwarsa");
    typeCode("222222");
    expect(verifyButton().disabled).toBe(true);
  });

  it("masa berlaku habis di sisi UI: tombol verifikasi nonaktif dan muncul pesan kedaluwarsa", async () => {
    renderModal({ initialChallenge: challenge({ expiresInSeconds: 3, resendAvailableInSeconds: 0 }) });
    await advance(3_000);
    expect(screen.getByTestId("otp-expiry").textContent).toContain("kedaluwarsa");
    typeCode("123456");
    expect(verifyButton().disabled).toBe(true);
  });

  it("kirim ulang: memanggil resendOtp, reset hitung mundur, dan mengosongkan kotak", async () => {
    resendOtp.mockResolvedValue({ message: "ok", challenge: challenge() });
    renderModal({ initialChallenge: challenge({ expiresInSeconds: 100, resendAvailableInSeconds: 0 }) });
    typeCode("123");
    await act(async () => { fireEvent.click(resendButton()); });
    await flush();
    expect(resendOtp).toHaveBeenCalledWith({ email: "budi@mail.com" });
    expect(screen.getByTestId("otp-expiry").textContent).toContain("05:00");
    expect(resendButton().disabled).toBe(true);
    expect(boxes().every((b) => b.value === "")).toBe(true);
  });

  it("requestCodeOnOpen: mengirim kode otomatis sekali dan tidak menampilkan 'kedaluwarsa' selagi menunggu", async () => {
    let resolve!: (v: unknown) => void;
    resendOtp.mockReturnValue(new Promise((r) => { resolve = r; }));
    renderModal({ initialChallenge: null, requestCodeOnOpen: true });
    expect(resendOtp).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("otp-expiry").textContent).not.toContain("kedaluwarsa");
    await act(async () => { resolve({ message: "ok", challenge: challenge() }); });
    await flush();
    expect(screen.getByTestId("otp-expiry").textContent).toContain("05:00");
    expect(resendOtp).toHaveBeenCalledTimes(1);
  });
});

describe("RegisterForm", () => {
  async function fillAndSubmit() {
    fireEvent.change(screen.getByLabelText("Nama"), { target: { value: "Budi Santoso" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "budi@mail.com" } });
    fireEvent.change(screen.getByLabelText("No. HP"), { target: { value: "081234567890" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "rahasia1" } });
    fireEvent.change(screen.getByLabelText("Konfirmasi"), { target: { value: "rahasia1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "DAFTAR" })); });
    await flush();
  }

  it("setelah Daftar: membuka modal OTP (tidak langsung ke Login); setelah verifikasi diarahkan ke Login", async () => {
    register.mockResolvedValue(challenge());
    verifyOtp.mockResolvedValue("Email berhasil diverifikasi, silakan masuk");
    render(<RegisterForm />);
    await fillAndSubmit();
    expect(push).not.toHaveBeenCalled();
    expect(boxes()).toHaveLength(6);
    typeCode("654321");
    await act(async () => { fireEvent.click(verifyButton()); });
    await flush();
    expect(push).toHaveBeenCalledWith("/login");
  });

  it("email sudah digunakan: menampilkan toast error dan tidak membuka modal", async () => {
    register.mockRejectedValue(apiError(409, { message: "Email sudah digunakan" }));
    render(<RegisterForm />);
    await fillAndSubmit();
    expect(showToast).toHaveBeenCalledWith("Email sudah digunakan", "error");
    expect(screen.queryAllByRole("textbox").filter((el) => el.getAttribute("aria-label")?.startsWith("Digit"))).toHaveLength(0);
  });
});

describe("LoginForm", () => {
  it("email belum terverifikasi: login ditolak dan modal OTP terbuka dengan kode terkirim otomatis", async () => {
    login.mockRejectedValue(apiError(403, { code: "EMAIL_NOT_VERIFIED", message: "Email Anda belum diverifikasi." }));
    resendOtp.mockResolvedValue({ message: "ok", challenge: challenge() });
    render(<LoginForm />);
    await flush();
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "Budi@Mail.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "rahasia1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "MASUK" })); });
    await flush();
    expect(push).not.toHaveBeenCalled();
    expect(boxes().filter((b) => b.getAttribute("aria-label")?.startsWith("Digit"))).toHaveLength(6);
    expect(resendOtp).toHaveBeenCalledWith({ email: "budi@mail.com" });
  });
});
