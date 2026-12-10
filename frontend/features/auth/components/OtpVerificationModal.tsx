"use client";

import { useEffect, useRef, useState } from "react";
import { MailCheck } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { OtpInput } from "@/features/auth/components/OtpInput";
import { useCountdown } from "@/features/auth/hooks/useCountdown";
import { authService, OtpChallenge } from "@/services/authService";
import { useToastStore } from "@/stores/toastStore";
import { formatCountdown, getApiErrorCode, getApiErrorMessage } from "@/lib/apiTypes";

const OTP_LENGTH = 6;
const LOCKING_ERROR_CODES = new Set(["OTP_EXPIRED", "OTP_ATTEMPTS_EXCEEDED"]);

interface OtpVerificationModalProps {
  open: boolean;
  email: string;
  initialChallenge?: OtpChallenge | null;
  requestCodeOnOpen?: boolean;
  onClose: () => void;
  onVerified: () => void;
}

export function OtpVerificationModal({
  open,
  email,
  initialChallenge = null,
  requestCodeOnOpen = false,
  onClose,
  onVerified,
}: OtpVerificationModalProps) {
  const showToast = useToastStore((s) => s.showToast);
  const [otp, setOtp] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const expiry = useCountdown(initialChallenge?.expiresInSeconds ?? 0);
  const resend = useCountdown(initialChallenge?.resendAvailableInSeconds ?? 0);
  const requestedRef = useRef(false);

  function applyChallenge(challenge: OtpChallenge) {
    expiry.start(challenge.expiresInSeconds);
    resend.start(challenge.resendAvailableInSeconds);
  }

  async function requestCode(options: { announce: boolean }) {
    setIsResending(true);
    setErrorMessage(null);
    try {
      const { message, challenge } = await authService.resendOtp({ email });
      applyChallenge(challenge);
      if (challenge.sent) {
        setOtp("");
        if (options.announce) showToast("Kode verifikasi baru telah dikirim ke email Anda");
      } else if (options.announce) {
        showToast(message, "error");
      }
    } catch (err) {
      setErrorMessage(getApiErrorMessage(err, "Gagal mengirim ulang kode, coba lagi"));
    } finally {
      setIsResending(false);
    }
  }

  useEffect(() => {
    if (!open || !requestCodeOnOpen || requestedRef.current) return;
    requestedRef.current = true;
    void requestCode({ announce: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, requestCodeOnOpen]);

  const isCodeInactive = expiry.remaining <= 0;

  async function handleVerify(event?: React.FormEvent) {
    event?.preventDefault();
    if (otp.length !== OTP_LENGTH || isVerifying || isCodeInactive) return;
    setIsVerifying(true);
    setErrorMessage(null);
    try {
      const message = await authService.verifyOtp({ email, otp });
      showToast(message);
      onVerified();
    } catch (err) {
      const code = getApiErrorCode(err);
      setErrorMessage(getApiErrorMessage(err, "Verifikasi gagal, coba lagi"));
      if (code && LOCKING_ERROR_CODES.has(code)) expiry.start(0);
      setOtp("");
    } finally {
      setIsVerifying(false);
    }
  }

  const canResend = resend.remaining <= 0 && !isResending && !isVerifying;

  return (
    <Modal open={open} onClose={onClose} title="Verifikasi Email">
      <form onSubmit={handleVerify} className="space-y-5">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-neutral-100">
            <MailCheck className="h-6 w-6 text-neutral-900" />
          </div>
          <p className="text-sm text-neutral-500">
            Masukkan 6 digit kode yang kami kirim ke
            <span className="block font-semibold text-neutral-900">{email}</span>
          </p>
        </div>

        <OtpInput value={otp} onChange={setOtp} disabled={isVerifying} hasError={Boolean(errorMessage)} />

        {errorMessage && (
          <p role="alert" className="text-center text-xs text-red-500">
            {errorMessage}
          </p>
        )}

        <p className="text-center text-sm text-neutral-500" data-testid="otp-expiry">
          {isCodeInactive && !isResending ? (
            <span className="text-red-500">Kode sudah kedaluwarsa, silakan kirim ulang kode.</span>
          ) : (
            <>
              Kode berlaku{" "}
              <span className="font-semibold tabular-nums text-neutral-900">{formatCountdown(expiry.remaining)}</span>
            </>
          )}
        </p>

        <button
          type="submit"
          disabled={otp.length !== OTP_LENGTH || isVerifying || isCodeInactive}
          className="w-full rounded-full bg-neutral-900 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-neutral-800 disabled:opacity-60"
        >
          {isVerifying ? "Memverifikasi..." : "VERIFIKASI"}
        </button>

        <div className="text-center text-sm text-neutral-500">
          Tidak menerima kode?{" "}
          <button
            type="button"
            onClick={() => void requestCode({ announce: true })}
            disabled={!canResend}
            className="font-semibold text-neutral-900 underline disabled:cursor-not-allowed disabled:no-underline disabled:opacity-60"
          >
            {isResending
              ? "Mengirim..."
              : resend.remaining > 0
                ? `Kirim Ulang Kode (${formatCountdown(resend.remaining)})`
                : "Kirim Ulang Kode"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
