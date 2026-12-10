"use client";

import { useRef } from "react";
import { cn } from "@/utils/cn";

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  disabled?: boolean;
  hasError?: boolean;
}

export function OtpInput({ value, onChange, length = 6, disabled = false, hasError = false }: OtpInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  function focusAt(index: number) {
    refs.current[Math.min(Math.max(index, 0), length - 1)]?.focus();
  }

  function applyDigits(startIndex: number, incoming: string) {
    const cleaned = incoming.replace(/\D/g, "");
    if (!cleaned) return;
    const next = digits.slice();
    let cursor = startIndex;
    for (const char of cleaned) {
      if (cursor >= length) break;
      next[cursor] = char;
      cursor += 1;
    }
    onChange(next.join("").slice(0, length));
    focusAt(cursor >= length ? length - 1 : cursor);
  }

  function handleKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace") {
      event.preventDefault();
      const next = digits.slice();
      if (next[index]) {
        next[index] = "";
        onChange(next.join(""));
      } else if (index > 0) {
        next[index - 1] = "";
        onChange(next.join(""));
        focusAt(index - 1);
      }
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusAt(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focusAt(index + 1);
    }
  }

  return (
    <div className="flex justify-center gap-2 sm:gap-3" role="group" aria-label="Kode OTP">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            refs.current[index] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={length}
          value={digit}
          disabled={disabled}
          aria-label={`Digit ${index + 1}`}
          onChange={(e) => applyDigits(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={(e) => {
            e.preventDefault();
            applyDigits(0, e.clipboardData.getData("text"));
          }}
          onFocus={(e) => e.target.select()}
          className={cn(
            "h-12 w-11 rounded-lg border bg-neutral-50 text-center text-lg font-semibold text-neutral-900 outline-none transition-colors sm:h-14 sm:w-12",
            hasError ? "border-red-400" : "border-neutral-200 focus:border-neutral-900",
            "disabled:opacity-60"
          )}
        />
      ))}
    </div>
  );
}
