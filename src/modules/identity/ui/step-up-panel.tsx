"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { CodeInput } from "@/src/modules/identity/ui/code-input";
import { confirmLoginStepUp, requestLoginStepUp } from "@/src/modules/identity/client/session-client";
import { LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS } from "@/src/modules/identity/domain/auth-config";
import { markSignInSting } from "@/src/modules/identity/ui/signin-sting";
import type { Locale } from "@/src/modules/platform/domain/locale";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

const PRIMARY_BUTTON_CLASSES =
  "w-full py-3 rounded-xl bg-gradient-to-br from-primary to-primary-container text-on-primary text-sm font-bold shadow-lg shadow-primary/20 hover:opacity-95 transition-opacity disabled:opacity-50";
const SECONDARY_BUTTON_CLASSES =
  "w-full py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/35 text-xs font-bold text-on-surface hover:bg-surface-container-highest transition-colors disabled:opacity-50";

/** The localized copy the step-up island needs, resolved server-side (`ADR-002`). */
export type StepUpPanelLabels = {
  subtitle: string;
  sentToEmail: string;
  sentToEmailAndPhone: string;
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
 * The new-device step-up island on `/auth/step-up` (`2d` §6.5/§6.8). It mirrors the verify-email
 * island: an explicit submit (never on the sixth digit), a live 60 s resend cooldown, and a
 * `role="alert"` status. The account is bound by the `okkhor_stepup` cookie, so the island never
 * sends a user id — only the code.
 */
export function StepUpPanel({
  nextPath,
  sentTo,
  sentToPhone = false,
  locale,
  labels,
}: {
  nextPath: string;
  /** The already-masked destination (`a•••@x.com`) the login response produced; optional. */
  sentTo?: string;
  /** Whether the code was also delivered to a verified mobile (`sentToEmailAndPhone`). */
  sentToPhone?: boolean;
  locale?: Locale;
  labels: StepUpPanelLabels;
}) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS);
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

  const destinationLabel = sentTo
    ? (sentToPhone ? labels.sentToEmailAndPhone : labels.sentToEmail).replace("{destination}", sentTo)
    : labels.subtitle;

  async function handleSubmit() {
    setSubmitting(true);

    try {
      const result = await confirmLoginStepUp(code.trim());
      markSignInSting();
      // A confirmed device with no active plan is sent to the plan chooser, exactly like the
      // credential screen — the returning member meets the same first decision on either path.
      if (result.nextAction === "choose_plan") {
        router.replace(`/account/plan?next=${encodeURIComponent(nextPath)}`);
      } else if ((result.profileCount ?? 0) > 1) {
        const profilesPath = locale ? localizePath(locale, "/profiles") : "/profiles";
        router.replace(`${profilesPath}?next=${encodeURIComponent(nextPath)}`);
      } else {
        router.replace(nextPath);
      }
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
      await requestLoginStepUp();
      setSecondsLeft(LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS);
      setStatusTone("success");
      setStatusMessage(labels.resent);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.requestFailed);
    } finally {
      setResending(false);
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
      <p className="text-xs text-on-surface-variant leading-relaxed">{destinationLabel}</p>

      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-on-surface-variant" htmlFor="sign-in-code">
          {labels.fieldCode}
        </label>
        <CodeInput
          ariaLabel={labels.fieldCode}
          autoFocus
          disabled={submitting}
          id="sign-in-code"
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

      <button
        className={PRIMARY_BUTTON_CLASSES}
        disabled={submitting || code.length !== 6}
        type="submit"
      >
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
        <button
          className="font-bold text-primary hover:underline"
          onClick={() => router.replace("/auth")}
          type="button"
        >
          {labels.signOut}
        </button>
      </p>
    </form>
  );
}
