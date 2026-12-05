"use client";

import { CredentialAuthPanel, type CredentialAuthPanelLabels } from "./credential-auth-panel";

/**
 * The sign-in card. The former phone-OTP demo island was removed (audit M4, spec §6.8); the
 * credential island is the sign-in surface until the server-backed step-up flow lands in sub-phase 2d.
 */
export function AuthPageShell({ credentialLabels }: { credentialLabels: CredentialAuthPanelLabels }) {
  return (
    <div className="w-full max-w-md rounded-2xl overflow-hidden bg-surface-container border border-outline-variant/30 shadow-2xl">
      <CredentialAuthPanel labels={credentialLabels} panelId="credential-auth-panel" />
    </div>
  );
}
