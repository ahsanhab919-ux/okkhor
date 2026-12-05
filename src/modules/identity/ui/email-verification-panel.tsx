"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  confirmEmailVerification,
  logoutSession,
  requestEmailVerification,
} from "@/src/modules/identity/client/session-client";
import { EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS } from "@/src/modules/identity/domain/auth-config";

const INPUT_CLASSES =
  "w-full px-4 py-3 rounded-xl bg-surface-container-low border border-outline-variant/35 text-center text-lg tracking-[0.4em] text-on-surface focus:outline-none focus:border-primary";
const PRIMARY_BUTTON_CLASSES =
  "w-full py-3 rounded-xl bg-gradient-to-br from-primary to-primary-container text-on-primary text-sm font-bold shadow-lg shadow-primary/20 hover:opacity-95 transition-opacity disabled:opacity-50";
const SECONDARY_BUTTON_CLASSES =
  "w-full py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/35 text-xs font-bold text-on-surface hover:bg-surface-container-highest transition-colors disabled:opacity-50";

/** The localized copy the verify-email island needs, resolved server-side (`ADR-002`). */
export type EmailVerificationPanelLabels = {
  fieldCode: string;
  submit: string;
  submitting: string;
  resend: string;
  resendIn: string;
  resent: string;
  invalid: string;
  requestFailed: string;
  signOut: string;
};

/**
 * The proof-of-ownership island on `/auth/verify` (`2b` §6.6). It only submits on an explicit press
 * of the button — never on the sixth digit — and the resend control stays disabled until the
 * sixty-second cooldown elapses, so a member cannot spam codes for one address.
 */
export function EmailVerificationPanel({
  nextPath,
  labels,
}: {
  nextPath: string;
  labels: EmailVerificationPanelLabels;
}) {
  const router = useRouter();
  const codeInputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS);
  const [statusTone, setStatusTone] = useState<"neutral" | "success" | "error">("neutral");
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    codeInputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (secondsLeft <= 0) {
      return;
    }

    const timer = setInterval(() => {
      setSecondsLeft((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsLeft]);

  async function handleSubmit() {
    setSubmitting(true);

    try {
      await confirmEmailVerification(code.trim());
      router.replace(nextPath);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.invalid);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    setResending(true);

    try {
      await requestEmailVerification();
      setSecondsLeft(EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS);
      setStatusTone("success");
      setStatusMessage(labels.resent);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.requestFailed);
    } finally {
      setResending(false);
    }
  }

  async function handleSignOut() {
    await logoutSession();
    router.replace("/auth");
    router.refresh();
  }

  const statusToneClass =
    statusTone === "error"
      ? "text-error"
      : statusTone === "success"
        ? "text-primary"
        : "text-on-surface-variant";

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void handleSubmit();
      }}
    >
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-on-surface-variant" htmlFor="verification-code">
          {labels.fieldCode}
        </label>
        <input
          autoComplete="one-time-code"
          className={INPUT_CLASSES}
          id="verification-code"
          inputMode="numeric"
          maxLength={6}
          name="verification-code"
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
          ref={codeInputRef}
          value={code}
        />
      </div>

      {statusMessage ? (
        <p
          className={`text-xs leading-relaxed ${statusToneClass}`}
          role={statusTone === "error" ? "alert" : "status"}
        >
          {statusMessage}
        </p>
      ) : null}

      <button className={PRIMARY_BUTTON_CLASSES} disabled={submitting || code.length !== 6} type="submit">
        {submitting ? labels.submitting : labels.submit}
      </button>

      <button
        className={SECONDARY_BUTTON_CLASSES}
        disabled={resending || secondsLeft > 0}
        onClick={handleResend}
        type="button"
      >
        {secondsLeft > 0 ? labels.resendIn.replace("{seconds}", String(secondsLeft)) : labels.resend}
      </button>

      <p className="text-center text-xs text-on-surface-variant">
        <button className="font-bold text-primary hover:underline" onClick={handleSignOut} type="button">
          {labels.signOut}
        </button>
      </p>
    </form>
  );
}
