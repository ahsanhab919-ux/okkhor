"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { logoutSession } from "@/src/modules/identity/client/session-client";
import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import {
  formatCountdown,
  isValidBangladeshPhone,
  isValidOtpCode,
  maskPhoneNumber,
  normalizeBangladeshPhone,
  type OtpFlowState,
} from "@/src/modules/identity/domain/phone-auth";

const RESEND_SECONDS = 30;
const DEMO_OTP = "246810";

const INPUT_CLASSES =
  "w-full px-4 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/35 text-sm text-on-surface focus:outline-none focus:border-primary";
const PRIMARY_BUTTON_CLASSES =
  "w-full py-2.5 rounded-xl bg-gradient-to-br from-primary to-primary-container text-on-primary text-sm font-bold shadow-lg shadow-primary/20 hover:opacity-95 transition-opacity disabled:opacity-50";
const GHOST_BUTTON_CLASSES =
  "w-full py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/35 text-xs font-bold text-on-surface hover:bg-surface-container-highest transition-colors disabled:opacity-50";

const TRUST_CHIPS = ["trustOtp", "trustLogout", "trustBangla"] as const;
const TRUST_ICONS: Record<(typeof TRUST_CHIPS)[number], string> = {
  trustOtp: "shield",
  trustLogout: "devices",
  trustBangla: "translate",
};

/** The localized copy the OTP island needs, resolved server-side (`ADR-002`). */
export type PhoneAuthFlowLabels = {
  eyebrow: string;
  title: string;
  lead: string;
  trustOtp: string;
  trustLogout: string;
  trustBangla: string;
  tipsTitle: string;
  tip1: string;
  tip2: string;
  tip3: string;
  step1: string;
  step2: string;
  stepComplete: string;
  loginConfirmed: string;
  secureSignIn: string;
  quickLogout: string;
  statusPhoneEntry: string;
  statusOtpEntry: string;
  statusSuccess: string;
  errorInvalidPhone: string;
  errorOtpLength: string;
  errorOtpMismatch: string;
  fieldPhone: string;
  numberReady: string;
  numberRequired: string;
  defaultCountryNote: string;
  sendOtp: string;
  codeSent: string;
  fieldOtp: string;
  placeholderOtp: string;
  demoOtp: string;
  resendIn: string;
  resendNow: string;
  verifyContinue: string;
  resendOtp: string;
  changeNumber: string;
  loginSuccessful: string;
  successNote: string;
  continueToSignIn: string;
  requestedDestination: string;
};

/**
 * The editorial column of the ported `okhor-new` sign-in card: the vellum hero, the phone-first
 * promise, and the real OTP flow (`okhor-new` `SignInScreen` left panel + the app's phone auth).
 */
export function PhoneAuthFlow({
  credentialPanelId,
  onOtpVerified,
  labels,
}: {
  credentialPanelId?: string;
  onOtpVerified?: (phoneNumber: string) => void;
  labels: PhoneAuthFlowLabels;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const requestedNextPath = searchParams.get("next");
  const [flowState, setFlowState] = useState<OtpFlowState>("phone-entry");
  const [phoneInput, setPhoneInput] = useState("+880 ");
  const [otpInput, setOtpInput] = useState("");
  const [countdown, setCountdown] = useState(RESEND_SECONDS);
  const [statusTone, setStatusTone] = useState<"neutral" | "success" | "error">("neutral");
  const [errorMessage, setErrorMessage] = useState("");

  const normalizedPhone = useMemo(() => normalizeBangladeshPhone(phoneInput), [phoneInput]);
  const phoneValid = isValidBangladeshPhone(phoneInput);
  const nextPath = useMemo(() => resolveSafeNextPath(requestedNextPath), [requestedNextPath]);

  const statusMessage =
    errorMessage ||
    (flowState === "phone-entry"
      ? labels.statusPhoneEntry
      : flowState === "otp-entry"
        ? labels.statusOtpEntry.replace("{phone}", maskPhoneNumber(normalizedPhone))
        : labels.statusSuccess);

  const statusToneClass =
    statusTone === "error"
      ? "text-error"
      : statusTone === "success"
        ? "text-primary"
        : "text-on-surface-variant";

  useEffect(() => {
    if (flowState !== "otp-entry" || countdown <= 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      setCountdown((current) => current - 1);
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [flowState, countdown]);

  function handleRequestOtp() {
    if (!phoneValid) {
      setErrorMessage(labels.errorInvalidPhone);
      setStatusTone("error");
      return;
    }

    setFlowState("otp-entry");
    setStatusTone("success");
    setErrorMessage("");
    setCountdown(RESEND_SECONDS);
  }

  function handleVerifyOtp() {
    if (!isValidOtpCode(otpInput)) {
      setErrorMessage(labels.errorOtpLength);
      setStatusTone("error");
      return;
    }

    if (otpInput !== DEMO_OTP) {
      setErrorMessage(labels.errorOtpMismatch);
      setStatusTone("error");
      return;
    }

    setFlowState("success");
    setStatusTone("success");
    setErrorMessage("");
    onOtpVerified?.(normalizedPhone);
  }

  function handleResend() {
    setCountdown(RESEND_SECONDS);
    setOtpInput("");
    setStatusTone("success");
    setErrorMessage("");
  }

  function handleReset() {
    setFlowState("phone-entry");
    setOtpInput("");
    setStatusTone("neutral");
    setErrorMessage("");
    setCountdown(RESEND_SECONDS);
  }

  async function handleQuickLogout() {
    await logoutSession();
    setFlowState("phone-entry");
    setOtpInput("");
    setPhoneInput("+880 ");
    setStatusTone("neutral");
    setErrorMessage("");
    setCountdown(RESEND_SECONDS);
    router.refresh();
  }

  return (
    <div className="lg:col-span-5 relative flex flex-col justify-between gap-6 p-8 bg-surface-container-low">
      <Image
        alt=""
        aria-hidden
        fill
        priority
        sizes="(max-width: 1024px) 100vw, 42vw"
        className="object-cover opacity-35"
        src="/images/archive-vellum.webp"
      />

      <div className="relative z-10 space-y-3">
        <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-tertiary">
          {labels.eyebrow}
        </span>
        <h1 className="font-headline font-extrabold text-2xl leading-tight text-on-surface">
          {labels.title}
        </h1>
        <p className="text-xs text-on-surface-variant leading-relaxed">{labels.lead}</p>

        <ul className="space-y-2 pt-1">
          {TRUST_CHIPS.map((key) => (
            <li key={key} className="flex items-start gap-2 text-[11px] text-on-surface-variant">
              <span className="material-symbols-outlined text-sm text-primary mt-0.5">
                {TRUST_ICONS[key]}
              </span>
              <span>{labels[key]}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="relative z-10 p-4 rounded-xl bg-surface/85 backdrop-blur-md border border-outline-variant/30 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-primary">
              {flowState === "phone-entry"
                ? labels.step1
                : flowState === "otp-entry"
                  ? labels.step2
                  : labels.stepComplete}
            </span>
            <h2 className="text-sm font-bold text-on-surface">
              {flowState === "success" ? labels.loginConfirmed : labels.secureSignIn}
            </h2>
          </div>
          <button
            className="inline-flex items-center gap-1 text-[10px] font-bold text-on-surface-variant hover:text-on-surface transition-colors"
            onClick={handleQuickLogout}
            type="button"
          >
            <span className="material-symbols-outlined text-sm">logout</span>
            {labels.quickLogout}
          </button>
        </div>

        <p className={`text-xs leading-relaxed ${statusToneClass}`} role={statusTone === "error" ? "alert" : "status"}>
          {statusMessage}
        </p>

        {flowState === "phone-entry" ? (
          <div className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-on-surface-variant">{labels.fieldPhone}</span>
              <input
                autoComplete="tel"
                className={INPUT_CLASSES}
                inputMode="tel"
                name="phone"
                onChange={(event) => setPhoneInput(event.target.value)}
                placeholder="+880 17XXXXXXXX"
                value={phoneInput}
              />
            </label>

            <div className="flex items-start justify-between gap-2 text-[11px]">
              <span className={phoneValid ? "font-bold text-primary" : "font-bold text-on-surface-variant"}>
                {phoneValid ? labels.numberReady : labels.numberRequired}
              </span>
              <span className="text-on-surface-variant text-right">{labels.defaultCountryNote}</span>
            </div>

            <button className={PRIMARY_BUTTON_CLASSES} onClick={handleRequestOtp} type="button">
              {labels.sendOtp}
            </button>
          </div>
        ) : null}

        {flowState === "otp-entry" ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 p-3 rounded-xl bg-surface-container-low border border-outline-variant/30">
              <span className="material-symbols-outlined text-base text-primary">sms</span>
              <div className="flex flex-col">
                <strong className="text-xs font-bold text-on-surface">{labels.codeSent}</strong>
                <span className="text-[11px] text-on-surface-variant">
                  {maskPhoneNumber(normalizedPhone)}
                </span>
              </div>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-on-surface-variant">{labels.fieldOtp}</span>
              <input
                autoComplete="one-time-code"
                className={INPUT_CLASSES}
                inputMode="numeric"
                maxLength={6}
                name="otp"
                onChange={(event) => setOtpInput(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder={labels.placeholderOtp}
                value={otpInput}
              />
            </label>

            <div className="flex items-start justify-between gap-2 text-[11px]">
              <span className="font-bold text-primary">
                {labels.demoOtp.replace("{code}", DEMO_OTP)}
              </span>
              <span className="text-on-surface-variant text-right">
                {labels.resendIn.replace(
                  "{time}",
                  countdown > 0 ? formatCountdown(countdown) : labels.resendNow,
                )}
              </span>
            </div>

            <div className="space-y-2">
              <button className={PRIMARY_BUTTON_CLASSES} onClick={handleVerifyOtp} type="button">
                {labels.verifyContinue}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  className={GHOST_BUTTON_CLASSES}
                  disabled={countdown > 0}
                  onClick={handleResend}
                  type="button"
                >
                  {labels.resendOtp}
                </button>
                <button className={GHOST_BUTTON_CLASSES} onClick={handleReset} type="button">
                  {labels.changeNumber}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {flowState === "success" ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 p-3 rounded-xl bg-surface-container-low border border-primary/40">
              <span className="material-symbols-outlined text-base text-primary">check_circle</span>
              <div className="flex flex-col">
                <strong className="text-xs font-bold text-on-surface">
                  {labels.loginSuccessful}
                </strong>
                <span className="text-[11px] text-on-surface-variant">
                  {labels.successNote.replace("{phone}", maskPhoneNumber(normalizedPhone))}
                </span>
              </div>
            </div>

            <Link
              className="block text-center w-full py-2.5 rounded-xl bg-gradient-to-br from-primary to-primary-container text-on-primary text-sm font-bold shadow-lg shadow-primary/20 hover:opacity-95 transition-opacity"
              href={credentialPanelId ? `#${credentialPanelId}` : "#"}
            >
              {labels.continueToSignIn}
            </Link>
            <span className="block text-[11px] text-on-surface-variant text-center">
              {labels.requestedDestination.replace("{path}", nextPath)}
            </span>
          </div>
        ) : null}
      </div>

      <div className="relative z-10 p-4 rounded-xl bg-surface/85 backdrop-blur-md border border-outline-variant/30 space-y-2">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.15em] text-tertiary">
          {labels.tipsTitle}
        </h2>
        <ul className="list-disc pl-4 space-y-1 text-[11px] text-on-surface-variant">
          <li>{labels.tip1}</li>
          <li>{labels.tip2}</li>
          <li>{labels.tip3}</li>
        </ul>
      </div>
    </div>
  );
}
