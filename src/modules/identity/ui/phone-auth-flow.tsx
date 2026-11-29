"use client";

import React from "react";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Icon } from "@/src/modules/experience/ui";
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

  return (
    <div className="auth-shell">
      <section className="auth-hero-panel">
        <p className="eyebrow eyebrow--blue">{labels.eyebrow}</p>
        <h1>{labels.title}</h1>
        <p className="lead">{labels.lead}</p>

        <div className="auth-proof-grid">
          <div className="trust-chip">
            <Icon className="icon-sm" name="shield" />
            <span>{labels.trustOtp}</span>
          </div>
          <div className="trust-chip">
            <Icon className="icon-sm" name="community" />
            <span>{labels.trustLogout}</span>
          </div>
          <div className="trust-chip">
            <Icon className="icon-sm" name="book" />
            <span>{labels.trustBangla}</span>
          </div>
        </div>

        <div className="auth-tips">
          <h2>{labels.tipsTitle}</h2>
          <ul>
            <li>{labels.tip1}</li>
            <li>{labels.tip2}</li>
            <li>{labels.tip3}</li>
          </ul>
        </div>
      </section>

      <section className="auth-card">
        <div className="auth-card__header">
          <div>
            <p className="eyebrow eyebrow--blue">
              {flowState === "phone-entry"
                ? labels.step1
                : flowState === "otp-entry"
                  ? labels.step2
                  : labels.stepComplete}
            </p>
            <h2>{flowState === "success" ? labels.loginConfirmed : labels.secureSignIn}</h2>
          </div>
          <button className="quick-logout quick-logout--inline" type="button">
            <Icon className="icon-sm" name="logout" />
            {labels.quickLogout}
          </button>
        </div>

        <p
          className={`auth-status auth-status--${statusTone}`}
          role={statusTone === "error" ? "alert" : "status"}
        >
          {statusMessage}
        </p>

        {flowState === "phone-entry" ? (
          <div className="auth-form">
            <label className="field field--full">
              <span>{labels.fieldPhone}</span>
              <input
                autoComplete="tel"
                inputMode="tel"
                name="phone"
                onChange={(event) => setPhoneInput(event.target.value)}
                placeholder="+880 17XXXXXXXX"
                value={phoneInput}
              />
            </label>

            <div className="auth-support-row">
              <span className={`validation-pill${phoneValid ? " validation-pill--valid" : ""}`}>
                {phoneValid ? labels.numberReady : labels.numberRequired}
              </span>
              <span className="muted-copy">{labels.defaultCountryNote}</span>
            </div>

            <button className="button button--primary button--large" onClick={handleRequestOtp} type="button">
              {labels.sendOtp}
            </button>
          </div>
        ) : null}

        {flowState === "otp-entry" ? (
          <div className="auth-form">
            <div className="auth-proof-card">
              <strong>{labels.codeSent}</strong>
              <span>{maskPhoneNumber(normalizedPhone)}</span>
            </div>

            <label className="field field--full">
              <span>{labels.fieldOtp}</span>
              <input
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                name="otp"
                onChange={(event) => setOtpInput(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder={labels.placeholderOtp}
                value={otpInput}
              />
            </label>

            <div className="auth-support-row">
              <span className="validation-pill">{labels.demoOtp.replace("{code}", DEMO_OTP)}</span>
              <span className="muted-copy">
                {labels.resendIn.replace(
                  "{time}",
                  countdown > 0 ? formatCountdown(countdown) : labels.resendNow,
                )}
              </span>
            </div>

            <div className="hero-actions hero-actions--stackable">
              <button className="button button--primary button--large" onClick={handleVerifyOtp} type="button">
                {labels.verifyContinue}
              </button>
              <button
                className="button button--ghost button--large"
                disabled={countdown > 0}
                onClick={handleResend}
                type="button"
              >
                {labels.resendOtp}
              </button>
              <button className="button button--ghost button--large" onClick={handleReset} type="button">
                {labels.changeNumber}
              </button>
            </div>
          </div>
        ) : null}

        {flowState === "success" ? (
          <div className="auth-form">
            <div className="auth-proof-card auth-proof-card--success">
              <Icon className="icon-sm" name="check" />
              <div>
                <strong>{labels.loginSuccessful}</strong>
                <span>{labels.successNote.replace("{phone}", maskPhoneNumber(normalizedPhone))}</span>
              </div>
            </div>

            <div className="auth-next-actions">
              <Link className="button button--primary button--large" href={credentialPanelId ? `#${credentialPanelId}` : "#"}>
                {labels.continueToSignIn}
              </Link>
              <span className="validation-pill">
                {labels.requestedDestination.replace("{path}", nextPath)}
              </span>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
