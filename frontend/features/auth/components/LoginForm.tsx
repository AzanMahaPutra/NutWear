"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { FormInput } from "@/components/ui/FormInput";
import { GoogleIcon } from "@/components/ui/GoogleIcon";
import { loginSchema, LoginFormValues } from "@/features/auth/schemas/authSchemas";
import { ROUTES } from "@/constants/routes";
import { useToastStore } from "@/stores/toastStore";
import { useAuthStore } from "@/stores/authStore";
import { authService } from "@/services/authService";
import { formatCountdown, formatRetryAfter, getApiErrorCode, getApiErrorMessage, getRateLimitInfo } from "@/lib/apiTypes";
import { OtpVerificationModal } from "@/features/auth/components/OtpVerificationModal";
import { useLoginRateLimit } from "@/features/auth/hooks/useLoginRateLimit";

/**
 * Form Login. Validasi pakai React Hook Form + Zod.
 * Fase 1: submit hanya simulasi (belum memanggil Auth API sungguhan).
 */
export function LoginForm() {
  const router = useRouter();
  const showToast = useToastStore((s) => s.showToast);
  const setUser = useAuthStore((s) => s.setUser);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  // UPDATE #1 — Proteksi spam login (UX saja; penegakan limit tetap di backend).
  // `submitLockRef` memblokir submit kedua SECARA SINKRON (double-click / Enter
  // berulang) sebelum React sempat me-render state `isSubmitting` yang baru.
  const submitLockRef = useRef(false);
  // UPDATE 11 — Status blokir TIDAK lagi disimpan hanya sebagai state + setTimeout lokal
  // (hilang saat refresh / tab baru). Hook ini menanyakannya ke backend setiap form dimuat;
  // backend tetap yang memutuskan saat /auth/login dipanggil.
  const { isBlocked, remainingSeconds, syncStatus, applyRetryAfter, setEmail } = useLoginRateLimit();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({ resolver: zodResolver(loginSchema) });
  const emailField = register("email");

  async function onSubmit(values: LoginFormValues) {
    // Guard UX saja: bila UI belum tahu soal blokir, request tetap dikirim dan backend menolak (429).
    if (submitLockRef.current || isBlocked) return;
    submitLockRef.current = true;
    setEmail(values.email);
    try {
      const user = await authService.login(values);
      setUser(user);
      showToast("Login berhasil");
      router.push(ROUTES.home);
    } catch (err) {
      const rateLimit = getRateLimitInfo(err);
      if (getApiErrorCode(err) === "EMAIL_NOT_VERIFIED") {
        setUnverifiedEmail(values.email.trim().toLowerCase());
        showToast(getApiErrorMessage(err, "Email Anda belum diverifikasi"), "error");
      } else if (rateLimit) {
        // HTTP 429 — waktu tunggu berasal dari backend. Kunci tombol + countdown, TANPA auto-retry.
        const seconds = rateLimit.retryAfterSeconds;
        if (seconds) {
          applyRetryAfter(seconds);
        } else {
          // Backend tidak memberi sisa waktu → tanyakan status resminya.
          void syncStatus(values.email);
        }
        showToast(
          seconds
            ? `Terlalu banyak percobaan login. Silakan coba lagi dalam ${formatRetryAfter(seconds)}.`
            : getApiErrorMessage(err, "Terlalu banyak percobaan login. Silakan coba lagi beberapa saat lagi."),
          "error"
        );
      } else {
        showToast(getApiErrorMessage(err, "Email atau password salah"), "error");
      }
      // Lock dilepas HANYA saat gagal. Setelah login sukses lock sengaja dibiarkan
      // aktif sampai halaman berpindah, supaya klik ganda saat redirect tidak mengirim request kedua.
      submitLockRef.current = false;
    }
  }

  // UPDATE — Login dengan Google: hanya memicu redirect ke Google, sisa alurnya
  // diselesaikan di halaman ROUTES.authCallback (lihat authService.signInWithGoogle).
  async function handleGoogleLogin() {
    setIsGoogleLoading(true);
    try {
      await authService.signInWithGoogle();
    } catch (err) {
      showToast(getApiErrorMessage(err, "Gagal memulai Login dengan Google"), "error");
      setIsGoogleLoading(false);
    }
  }

  return (
    <div>
      <Link
        href={ROUTES.home}
        className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-neutral-500 transition-colors hover:text-neutral-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Kembali ke Beranda
      </Link>

      <div className="mb-8 flex flex-col items-center">
        <Logo className="flex-col text-3xl" />
      </div>

      <h1 className="mb-1 text-2xl font-bold text-neutral-900">Masuk</h1>
      <p className="mb-6 text-sm text-neutral-500">Masuk atau buat akun</p>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <FormInput
          label="Email"
          type="email"
          placeholder="Masukkan email anda"
          {...emailField}
          // Blokir terikat akun: begitu email diisi, tanyakan status akun itu ke backend.
          onBlur={(e) => {
            void emailField.onBlur(e);
            void syncStatus(e.target.value);
          }}
          error={errors.email?.message}
        />
        <FormInput
          label="Password"
          type="password"
          placeholder="Masukkan password anda"
          {...register("password")}
          error={errors.password?.message}
        />

        <div className="flex items-center justify-between text-sm">
          <label className="flex items-center gap-2 text-neutral-600">
            <input type="checkbox" defaultChecked className="h-4 w-4 accent-neutral-900" />
            Kirimi saya email berita dan penawaran
          </label>
          <Link href={ROUTES.forgotPassword} className="font-medium text-neutral-900 underline">
            Lupa password?
          </Link>
        </div>

        {isBlocked && (
          <div className="space-y-0.5 text-sm text-red-600">
            <p role="alert">Terlalu banyak percobaan login. Login dikunci sementara demi keamanan akun.</p>
            {/* Countdown di luar role="alert" supaya pembaca layar tidak mengumumkan tiap detik. */}
            <p>
              Silakan coba lagi dalam{" "}
              <span data-testid="login-countdown" className="font-semibold tabular-nums">
                {formatCountdown(remainingSeconds)}
              </span>
              .
            </p>
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting || isBlocked}
          className="w-full rounded-full bg-neutral-900 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-neutral-800 disabled:opacity-60"
        >
          {isSubmitting ? "Memproses..." : isBlocked ? `COBA LAGI DALAM ${formatCountdown(remainingSeconds)}` : "MASUK"}
        </button>
      </form>

      <div className="my-6 flex items-center gap-3">
        <div className="h-px flex-1 bg-neutral-200" />
        <span className="text-xs font-medium uppercase tracking-wide text-neutral-400">Atau</span>
        <div className="h-px flex-1 bg-neutral-200" />
      </div>

      <button
        type="button"
        onClick={handleGoogleLogin}
        disabled={isGoogleLoading}
        className="flex w-full items-center justify-center gap-2.5 rounded-full border border-neutral-300 bg-white py-3.5 text-sm font-semibold text-neutral-700 transition-colors hover:bg-neutral-50 disabled:opacity-60"
      >
        <GoogleIcon className="h-5 w-5" />
        {isGoogleLoading ? "Mengalihkan ke Google..." : "Masuk dengan Google"}
      </button>

      <p className="mt-6 text-center text-sm text-neutral-500">
        Belum punya akun?{" "}
        <Link href={ROUTES.register} className="font-semibold text-neutral-900 underline">
          Daftar
        </Link>
      </p>

      {unverifiedEmail && (
        <OtpVerificationModal
          open
          email={unverifiedEmail}
          requestCodeOnOpen
          onClose={() => setUnverifiedEmail(null)}
          onVerified={() => setUnverifiedEmail(null)}
        />
      )}
    </div>
  );
}
