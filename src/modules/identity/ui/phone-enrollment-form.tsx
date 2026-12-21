"use client";

import React, { useEffect, useState } from "react";

import {
  confirmPhoneVerification,
  removePhoneNumber,
  requestPhoneVerification,
} from "@/src/modules/identity/client/session-client";
import { PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS } from "@/src/modules/identity/domain/auth-config";

type Phase = "idle" | "code" | "verified";
type StatusTone = "neutral" | "success" | "error";

/** The localized copy the account-mobile island needs, resolved server-side (`ADR-002`). */
export type PhoneEnrollmentFormLabels = {
  fieldPhone: string;
  statusNone: string;
  statusUnverified: string;
  statusVerified: string;
  send: string;
  /** Explains why Send is disabled before a number has been typed. */
  sendHint: string;
  sending: string;
  fieldCode: string;
  confirm: string;
  confirming: string;
  resend: string;
  resendIn: string;
  resent: string;
  change: string;
  remove: string;
  removing: string;
  invalid: string;
  requestFailed: string;
  saved: string;
  savedVerified: string;
};

function initialPhase(initialPhoneNumber: string | undefined, initialVerified: boolean): Phase {
  if (initialVerified) {
    return "verified";
  }

  return initialPhoneNumber ? "code" : "idle";
}

/**
 * The optional account-mobile island on `/profile` (2c §6.4), a sibling of `EmailSettingsForm`. It is
 * a tiny `"use client"` leaf: local state plus the three phone endpoints. It only submits on an
 * explicit press — never on the sixth digit — and the resend control stays disabled until the
 * sixty-second cooldown elapses.
 */
export function PhoneEnrollmentForm({
  initialPhoneNumber,
  initialVerified,
  labels,
}: {
  initialPhoneNumber?: string;
  initialVerified: boolean;
  labels: PhoneEnrollmentFormLabels;
}) {
  const [phase, setPhase] = useState<Phase>(initialPhase(initialPhoneNumber, initialVerified));
  const [phoneNumber, setPhoneNumber] = useState(initialPhoneNumber ?? "");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS);
  const [statusTone, setStatusTone] = useState<StatusTone>(initialVerified ? "success" : "neutral");
  const [statusMessage, setStatusMessage] = useState(
    initialVerified ? labels.statusVerified : initialPhoneNumber ? labels.statusUnverified : labels.statusNone,
  );

  useEffect(() => {
    if (phase !== "code" || secondsLeft <= 0) {
      return;
    }

    const timer = setInterval(() => {
      setSecondsLeft((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [phase, secondsLeft]);

  async function sendCode(target: string, isResend: boolean) {
    setBusy(true);

    try {
      await requestPhoneVerification(target);
      setPhoneNumber(target);
      setPhase("code");
      setSecondsLeft(PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS);
      setStatusTone("success");
      setStatusMessage(isResend ? labels.resent : labels.saved);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.requestFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm() {
    setBusy(true);

    try {
      await confirmPhoneVerification(code.trim());
      setPhase("verified");
      setStatusTone("success");
      setStatusMessage(labels.savedVerified);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.invalid);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setBusy(true);

    try {
      await removePhoneNumber();
      setPhoneNumber("");
      setCode("");
      setPhase("idle");
      setStatusTone("neutral");
      setStatusMessage(labels.statusNone);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.requestFailed);
    } finally {
      setBusy(false);
    }
  }

  const statusToneClass =
    statusTone === "error"
      ? "text-xs font-semibold text-error"
      : statusTone === "success"
        ? "text-xs font-semibold text-success"
        : "text-xs font-semibold text-on-surface-variant";

  const secondaryButtonClass =
    "rounded-xl border border-outline-variant/40 bg-surface-container-high px-4 py-2.5 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-highest disabled:opacity-45";

  if (phase === "verified") {
    return (
      <div className="space-y-4 rounded-2xl border border-outline-variant/40 bg-surface-container p-6">
        <p className={statusToneClass} role="status">
          {statusMessage}
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            className={secondaryButtonClass}
            disabled={busy}
            onClick={() => setPhase("idle")}
            type="button"
          >
            {labels.change}
          </button>
          <button
            className={secondaryButtonClass}
            disabled={busy}
            onClick={() => void handleRemove()}
            type="button"
          >
            {busy ? labels.removing : labels.remove}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-outline-variant/40 bg-surface-container p-6">
      <div className="space-y-4">
        <label className="block space-y-1.5 text-xs font-semibold text-on-surface-variant">
          <span>{labels.fieldPhone}</span>
          <input
            className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low px-3.5 py-2.5 text-sm text-on-surface transition-colors focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
            inputMode="tel"
            name="account-phone"
            onChange={(event) => setPhoneNumber(event.target.value)}
            placeholder="01XXXXXXXXX"
            type="tel"
            value={phoneNumber}
          />
        </label>

        {phase === "code" ? (
          <label className="block space-y-1.5 text-xs font-semibold text-on-surface-variant">
            <span>{labels.fieldCode}</span>
            <input
              autoComplete="one-time-code"
              className="w-full rounded-xl border border-outline-variant/50 bg-surface-container-low px-3.5 py-2.5 text-sm text-on-surface transition-colors focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              inputMode="numeric"
              maxLength={6}
              name="phone-code"
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
              value={code}
            />
          </label>
        ) : null}
      </div>

      <p className={statusToneClass} role={statusTone === "error" ? "alert" : "status"}>
        {statusMessage}
      </p>

      {phase === "idle" && phoneNumber.trim().length === 0 ? (
        <p className="text-xs text-on-surface-variant">{labels.sendHint}</p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        {phase === "idle" ? (
          <button
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-opacity hover:opacity-95 disabled:opacity-45"
            disabled={busy || phoneNumber.trim().length === 0}
            onClick={() => void sendCode(phoneNumber.trim(), false)}
            type="button"
          >
            {busy ? labels.sending : labels.send}
          </button>
        ) : (
          <>
            <button
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-opacity hover:opacity-95 disabled:opacity-45"
              disabled={busy || code.length !== 6}
              onClick={() => void handleConfirm()}
              type="button"
            >
              {busy ? labels.confirming : labels.confirm}
            </button>
            <button
              className={secondaryButtonClass}
              disabled={busy || secondsLeft > 0}
              onClick={() => void sendCode(phoneNumber.trim(), true)}
              type="button"
            >
              {secondsLeft > 0 ? labels.resendIn.replace("{seconds}", String(secondsLeft)) : labels.resend}
            </button>
            <button
              className={secondaryButtonClass}
              disabled={busy}
              onClick={() => setPhase("idle")}
              type="button"
            >
              {labels.change}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
