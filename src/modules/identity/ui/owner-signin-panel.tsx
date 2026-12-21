"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { CodeInput } from "@/src/modules/identity/ui/code-input";
import {
  confirmOwnerEnrollment,
  confirmOwnerRecovery,
  confirmOwnerTotp,
  ownerLogin,
} from "@/src/modules/identity/client/session-client";
import { ADMIN_TOTP_MAX_FAILED_ATTEMPTS } from "@/src/modules/identity/domain/auth-config";
import { markSignInSting } from "@/src/modules/identity/ui/signin-sting";

const INPUT_CLASSES =
  "w-full px-4 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/35 text-sm text-on-surface focus:outline-none focus:border-primary";
const PRIMARY_BUTTON_CLASSES =
  "w-full py-3 rounded-xl bg-gradient-to-br from-primary to-primary-container text-on-primary text-sm font-bold shadow-lg shadow-primary/20 hover:opacity-95 transition-opacity disabled:opacity-50";
const SECONDARY_BUTTON_CLASSES =
  "w-full py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/35 text-xs font-bold text-on-surface hover:bg-surface-container-highest transition-colors disabled:opacity-50";
const CODE_BLOCK_CLASSES =
  "block break-all rounded-xl bg-surface-container-low border border-outline-variant/35 px-4 py-2.5 text-xs font-mono text-on-surface";

/** The localized copy the owner island needs, resolved server-side (`ADR-002`). */
export type OwnerSigninPanelLabels = {
  heading: string;
  lead: string;
  fieldEmail: string;
  fieldPassword: string;
  signIn: string;
  signingIn: string;
  totpTitle: string;
  totpLead: string;
  fieldCode: string;
  verify: string;
  verifying: string;
  useRecovery: string;
  useAuthenticator: string;
  recoveryTitle: string;
  recoveryLead: string;
  recoveryField: string;
  redeem: string;
  redeeming: string;
  enrolTitle: string;
  enrolLead: string;
  secretLabel: string;
  uriLabel: string;
  copy: string;
  copied: string;
  enrolConfirm: string;
  enrolling: string;
  recoveryCodesTitle: string;
  recoveryCodesLead: string;
  recoveryCodesNote: string;
  continue: string;
  backToMember: string;
  invalid: string;
  requestFailed: string;
};

type OwnerStep = "credentials" | "totp" | "enrol" | "recovery" | "codes";

/**
 * The dedicated owner sign-in island on `/auth/owner` (spec §4.4). It walks the same four states the
 * admin island does — credentials → authenticator, or a first-time enrolment (secret + `otpauth://`
 * URI, then a confirm code → the one-time recovery codes), or a recovery-code fallback — with one
 * difference: there is no "not an owner" state, because the owner portal answers a non-owner with the
 * generic `Invalid email or password.` and the island renders it as a plain failure. The
 * second-factor handle rides in `okkhor_owner_totp`, so the island only ever sends the code.
 */
export function OwnerSigninPanel({
  nextPath,
  labels,
}: {
  nextPath: string;
  labels: OwnerSigninPanelLabels;
}) {
  const router = useRouter();
  const [step, setStep] = useState<OwnerStep>("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [recoveryInput, setRecoveryInput] = useState("");
  const [secret, setSecret] = useState("");
  const [otpAuthUri, setOtpAuthUri] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusTone, setStatusTone] = useState<"neutral" | "success" | "error">("neutral");
  const [statusMessage, setStatusMessage] = useState("");

  function finishSignIn() {
    markSignInSting();
    router.replace(nextPath);
    router.refresh();
  }

  function resetStatus() {
    setStatusTone("neutral");
    setStatusMessage("");
  }

  /**
   * A failed factor: the server has burned the handle once the attempt limit is reached, so only a
   * fresh sign-in can proceed. Otherwise the owner stays on the step to retry.
   */
  function handleFactorFailure(error: unknown, onBurned: () => void) {
    const attempts = failedAttempts + 1;

    setFailedAttempts(attempts);
    setStatusTone("error");

    if (attempts >= ADMIN_TOTP_MAX_FAILED_ATTEMPTS) {
      setFailedAttempts(0);
      onBurned();
      return;
    }

    setStatusMessage(error instanceof Error ? error.message : labels.invalid);
  }

  async function handleCredentials() {
    setLoading(true);
    setFailedAttempts(0);
    resetStatus();

    try {
      const result = await ownerLogin(email, password);

      if (result.status === "totp_required") {
        setCode("");
        setStep("totp");
        return;
      }

      if (result.status === "totp_enroll_required") {
        setSecret(result.secret);
        setOtpAuthUri(result.otpAuthUri);
        setCode("");
        setStep("enrol");
        return;
      }

      // `ownerLogin` has no other branch — a non-owner never reaches here.
      setStatusTone("error");
      setStatusMessage(labels.requestFailed);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.requestFailed);
    } finally {
      setLoading(false);
    }
  }

  async function handleTotp() {
    setLoading(true);
    resetStatus();

    try {
      await confirmOwnerTotp(code.trim());
      finishSignIn();
    } catch (error) {
      setCode("");
      handleFactorFailure(error, () => {
        setStep("credentials");
        setStatusMessage(labels.invalid);
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleRecovery() {
    setLoading(true);
    resetStatus();

    try {
      await confirmOwnerRecovery(recoveryInput.trim());
      finishSignIn();
    } catch (error) {
      setRecoveryInput("");
      handleFactorFailure(error, () => {
        setStep("credentials");
        setStatusMessage(labels.invalid);
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleEnrol() {
    setLoading(true);
    resetStatus();

    try {
      const result = await confirmOwnerEnrollment(code.trim());
      setRecoveryCodes(result.recoveryCodes);
      setStep("codes");
    } catch (error) {
      setCode("");
      handleFactorFailure(error, () => {
        setStep("credentials");
        setStatusMessage(labels.invalid);
      });
    } finally {
      setLoading(false);
    }
  }

  async function copyUri() {
    try {
      await navigator.clipboard.writeText(otpAuthUri);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access is unavailable; the URI remains selectable.
    }
  }

  const statusToneClass =
    statusTone === "error"
      ? "text-error"
      : statusTone === "success"
        ? "text-primary"
        : "text-on-surface-variant";

  const statusBlock = statusMessage ? (
    <p
      className={`text-xs leading-relaxed ${statusToneClass}`}
      role={statusTone === "error" ? "alert" : "status"}
    >
      {statusMessage}
    </p>
  ) : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-headline font-extrabold text-2xl sm:text-3xl text-on-surface">
          {labels.heading}
        </h1>
        <p className="text-xs text-on-surface-variant mt-1">{labels.lead}</p>
      </div>

      {step === "credentials" ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCredentials();
          }}
        >
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="owner-email">
              {labels.fieldEmail}
            </label>
            <input
              autoComplete="email"
              className={INPUT_CLASSES}
              id="owner-email"
              name="owner-email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="owner-password">
              {labels.fieldPassword}
            </label>
            <div className="relative">
              <input
                autoComplete="current-password"
                className={`${INPUT_CLASSES} pr-16`}
                id="owner-password"
                name="owner-password"
                onChange={(event) => setPassword(event.target.value)}
                type={showPassword ? "text" : "password"}
                value={password}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-on-surface-variant hover:text-on-surface"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          {statusBlock}

          <button className={PRIMARY_BUTTON_CLASSES} disabled={loading} type="submit">
            {loading ? labels.signingIn : labels.signIn}
          </button>

          <p className="text-center text-xs text-on-surface-variant">
            <Link className="font-bold text-primary hover:underline" href="/auth">
              {labels.backToMember}
            </Link>
          </p>
        </form>
      ) : null}

      {step === "totp" ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleTotp();
          }}
        >
          <div>
            <h2 className="font-headline font-bold text-lg text-on-surface">{labels.totpTitle}</h2>
            <p className="text-xs text-on-surface-variant mt-1">{labels.totpLead}</p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="owner-totp-code">
              {labels.fieldCode}
            </label>
            <CodeInput
              ariaLabel={labels.fieldCode}
              autoFocus
              disabled={loading}
              id="owner-totp-code"
              onChange={setCode}
              value={code}
            />
          </div>

          {statusBlock}

          <button
            className={PRIMARY_BUTTON_CLASSES}
            disabled={loading || code.length !== 6}
            type="submit"
          >
            {loading ? labels.verifying : labels.verify}
          </button>

          <button
            className={SECONDARY_BUTTON_CLASSES}
            onClick={() => {
              resetStatus();
              setRecoveryInput("");
              setStep("recovery");
            }}
            type="button"
          >
            {labels.useRecovery}
          </button>
        </form>
      ) : null}

      {step === "recovery" ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleRecovery();
          }}
        >
          <div>
            <h2 className="font-headline font-bold text-lg text-on-surface">{labels.recoveryTitle}</h2>
            <p className="text-xs text-on-surface-variant mt-1">{labels.recoveryLead}</p>
          </div>

          <div className="space-y-1.5">
            <label
              className="text-xs font-semibold text-on-surface-variant"
              htmlFor="owner-recovery-code"
            >
              {labels.recoveryField}
            </label>
            <input
              autoComplete="off"
              className={`${INPUT_CLASSES} font-mono uppercase tracking-widest`}
              id="owner-recovery-code"
              name="owner-recovery-code"
              onChange={(event) => setRecoveryInput(event.target.value)}
              value={recoveryInput}
            />
          </div>

          {statusBlock}

          <button
            className={PRIMARY_BUTTON_CLASSES}
            disabled={loading || recoveryInput.trim().length === 0}
            type="submit"
          >
            {loading ? labels.redeeming : labels.redeem}
          </button>

          <button
            className={SECONDARY_BUTTON_CLASSES}
            onClick={() => {
              resetStatus();
              setCode("");
              setStep("totp");
            }}
            type="button"
          >
            {labels.useAuthenticator}
          </button>
        </form>
      ) : null}

      {step === "enrol" ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleEnrol();
          }}
        >
          <div>
            <h2 className="font-headline font-bold text-lg text-on-surface">{labels.enrolTitle}</h2>
            <p className="text-xs text-on-surface-variant mt-1">{labels.enrolLead}</p>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-on-surface-variant">{labels.secretLabel}</span>
            <code className={CODE_BLOCK_CLASSES}>{secret}</code>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-on-surface-variant">{labels.uriLabel}</span>
            <div className="flex items-center gap-2">
              <code className={`${CODE_BLOCK_CLASSES} flex-1 text-[11px] text-on-surface-variant`}>
                {otpAuthUri}
              </code>
              <button
                className="shrink-0 px-3 py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/35 text-xs font-bold text-on-surface hover:bg-surface-container-highest transition-colors"
                onClick={() => void copyUri()}
                type="button"
              >
                {copied ? labels.copied : labels.copy}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="owner-enrol-code">
              {labels.fieldCode}
            </label>
            <CodeInput
              ariaLabel={labels.fieldCode}
              disabled={loading}
              id="owner-enrol-code"
              onChange={setCode}
              value={code}
            />
          </div>

          {statusBlock}

          <button
            className={PRIMARY_BUTTON_CLASSES}
            disabled={loading || code.length !== 6}
            type="submit"
          >
            {loading ? labels.enrolling : labels.enrolConfirm}
          </button>
        </form>
      ) : null}

      {step === "codes" ? (
        <div className="space-y-4">
          <div>
            <h2 className="font-headline font-bold text-lg text-on-surface">
              {labels.recoveryCodesTitle}
            </h2>
            <p className="text-xs text-on-surface-variant mt-1">{labels.recoveryCodesLead}</p>
          </div>

          <ul className="grid grid-cols-2 gap-2">
            {recoveryCodes.map((recoveryCode) => (
              <li
                key={recoveryCode}
                className="rounded-lg bg-surface-container-low border border-outline-variant/35 px-3 py-2 text-center text-xs font-mono text-on-surface"
              >
                {recoveryCode}
              </li>
            ))}
          </ul>

          <p className="text-[11px] leading-relaxed text-on-surface-variant">
            {labels.recoveryCodesNote}
          </p>

          <button className={PRIMARY_BUTTON_CLASSES} onClick={finishSignIn} type="button">
            {labels.continue}
          </button>
        </div>
      ) : null}
    </div>
  );
}
