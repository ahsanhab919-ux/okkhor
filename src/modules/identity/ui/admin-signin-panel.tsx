"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { CodeInput } from "@/src/modules/identity/ui/code-input";
import {
  confirmAdminRecovery,
  confirmAdminTotp,
  confirmTotpEnrollment,
  login,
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

/** The localized copy the admin island needs, resolved server-side (`ADR-002`). */
export type AdminSigninPanelLabels = {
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
  notAdmin: string;
  backToMember: string;
  invalid: string;
  requestFailed: string;
};

type AdminStep = "credentials" | "totp" | "enrol" | "recovery" | "codes" | "notAdmin";

/**
 * The dedicated admin sign-in island on `/auth/admin` (WP-C, C2/C3/C4). It walks the four admin
 * states in one place: credentials → (an enrolled admin's) authenticator, or a first-time admin's
 * enrolment (secret + `otpauth://` URI, then a confirm code → the one-time recovery codes), or a
 * recovery-code fallback. The second-factor handle rides in the `okkhor_admin_totp` cookie, so the
 * island only ever sends the code. `markSignInSting()` fires only once a sign-in has completed.
 */
export function AdminSigninPanel({
  nextPath,
  labels,
}: {
  nextPath: string;
  labels: AdminSigninPanelLabels;
}) {
  const router = useRouter();
  const [step, setStep] = useState<AdminStep>("credentials");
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
   * fresh sign-in can proceed. Otherwise the admin stays on the step to retry.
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
      const result = await login(email, password, "admin");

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

      if (result.status === "authenticated") {
        // The dev-only `ADMIN_TOTP_BYPASS` signs an admin in on the first factor, so an
        // `authenticated` result from the admin portal is a completed sign-in. `assertPortal`
        // answers a member or owner credential with a 401, never this body, so no non-admin can
        // reach here. In production the bypass is inert and an admin always gets `totp_required`.
        finishSignIn();
        return;
      }

      // `step_up_required` means the account is a member, not an administrator.
      setStep("notAdmin");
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
      await confirmAdminTotp(code.trim());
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
      await confirmAdminRecovery(recoveryInput.trim());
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
      const result = await confirmTotpEnrollment(code.trim());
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
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="admin-email">
              {labels.fieldEmail}
            </label>
            <input
              autoComplete="email"
              className={INPUT_CLASSES}
              id="admin-email"
              name="admin-email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="admin-password">
              {labels.fieldPassword}
            </label>
            <div className="relative">
              <input
                autoComplete="current-password"
                className={`${INPUT_CLASSES} pr-16`}
                id="admin-password"
                name="admin-password"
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
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="admin-totp-code">
              {labels.fieldCode}
            </label>
            <CodeInput
              ariaLabel={labels.fieldCode}
              autoFocus
              disabled={loading}
              id="admin-totp-code"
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
              htmlFor="admin-recovery-code"
            >
              {labels.recoveryField}
            </label>
            <input
              autoComplete="off"
              className={`${INPUT_CLASSES} font-mono uppercase tracking-widest`}
              id="admin-recovery-code"
              name="admin-recovery-code"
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
            <label className="text-xs font-semibold text-on-surface-variant" htmlFor="admin-enrol-code">
              {labels.fieldCode}
            </label>
            <CodeInput
              ariaLabel={labels.fieldCode}
              disabled={loading}
              id="admin-enrol-code"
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

      {step === "notAdmin" ? (
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-error" role="alert">
            {labels.notAdmin}
          </p>
          <Link className={`${PRIMARY_BUTTON_CLASSES} block text-center`} href="/auth">
            {labels.backToMember}
          </Link>
        </div>
      ) : null}
    </div>
  );
}
