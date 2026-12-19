"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { CodeInput } from "@/src/modules/identity/ui/code-input";
import {
  confirmEmailVerification,
  logoutSession,
  requestEmailVerification,
} from "@/src/modules/identity/client/session-client";
import { EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS } from "@/src/modules/identity/domain/auth-config";
import { markSignInSting } from "@/src/modules/identity/ui/signin-sting";

const PRIMARY_BUTTON_CLASSES =
  "w-full py-3 rounded-xl bg-[#0072d2] text-white text-sm font-bold shadow-lg shadow-[#0072d2]/20 hover:bg-[#0063e5] transition-colors disabled:opacity-50";
const SECONDARY_BUTTON_CLASSES =
  "w-full py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/35 text-xs font-bold text-on-surface hover:bg-surface-container-highest transition-colors disabled:opacity-50";

/** The localized copy the verify-email island needs, resolved server-side (`ADR-002`). */
export type EmailVerificationPanelLabels = {
  fieldCode: string;
  submit: string;
  submitting: string;
  send: string;
  resend: string;
  resendIn: string;
  resent: string;
  invalid: string;
  requestFailed: string;
  signOut: string;
  signOutFailed: string;
};

/**
 * The proof-of-ownership island on `/auth/verify` (`2b` §6.6). It only submits on an explicit press
 * of the button — never on the sixth digit — and the resend control stays disabled until the
 * sixty-second cooldown elapses, so a member cannot spam codes for one address.
 */
export function EmailVerificationPanel({
  nextPath,
  labels,
  codeSent = true,
}: {
  nextPath: string;
  labels: EmailVerificationPanelLabels;
  codeSent?: boolean;
}) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [hasSent, setHasSent] = useState(codeSent);
  const [secondsLeft, setSecondsLeft] = useState(codeSent ? EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS : 0);
  const [signingOut, setSigningOut] = useState(false);
  const [statusTone, setStatusTone] = useState<"neutral" | "success" | "error">("neutral");
  const [statusMessage, setStatusMessage] = useState("");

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
      markSignInSting();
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
      setHasSent(true);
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
    setSigningOut(true);
    try {
      await logoutSession();
      router.replace("/auth");
      router.refresh();
    } catch {
      setStatusTone("error");
      setStatusMessage(labels.signOutFailed);
    } finally {
      setSigningOut(false);
    }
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
        <CodeInput
          ariaLabel={labels.fieldCode}
          autoFocus
          disabled={submitting}
          id="verification-code"
          onChange={setCode}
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
        {secondsLeft > 0 ? labels.resendIn.replace("{seconds}", String(secondsLeft)) : hasSent ? labels.resend : labels.send}
      </button>

      <div className="flex items-center justify-between pt-1 text-xs text-on-surface-variant">
        <button
          className="font-semibold text-on-surface-variant hover:text-on-surface hover:underline"
          disabled={submitting || signingOut}
          onClick={() => {
            markSignInSting();
            router.replace("/archive");
            router.refresh();
          }}
          type="button"
        >
          Skip for now
        </button>
        <button className="font-bold text-primary hover:underline" disabled={signingOut} onClick={handleSignOut} type="button">
          {labels.signOut}
        </button>
      </div>
    </form>
  );
}
