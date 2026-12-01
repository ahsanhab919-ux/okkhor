"use client";

import { useState } from "react";

import {
  CredentialAuthPanel,
  type CredentialAuthPanelLabels,
} from "./credential-auth-panel";
import { PhoneAuthFlow, type PhoneAuthFlowLabels } from "./phone-auth-flow";

const DEFAULT_PHONE_NUMBER = "01712345678";

/**
 * The `okhor-new` split sign-in card: the phone OTP island as the editorial column and the
 * credential island as the form column. Holds the shared prefill so a verified OTP carries the
 * confirmed number into the credential form (the `#credential-auth-panel` hand-off).
 */
export function AuthPageShell({
  credentialLabels,
  phoneLabels,
}: {
  credentialLabels: CredentialAuthPanelLabels;
  phoneLabels: PhoneAuthFlowLabels;
}) {
  const [prefilledPhoneNumber, setPrefilledPhoneNumber] = useState(DEFAULT_PHONE_NUMBER);

  return (
    <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden bg-surface-container border border-outline-variant/30 shadow-2xl">
      <PhoneAuthFlow
        credentialPanelId="credential-auth-panel"
        labels={phoneLabels}
        onOtpVerified={setPrefilledPhoneNumber}
      />
      <CredentialAuthPanel
        initialPhoneNumber={prefilledPhoneNumber}
        labels={credentialLabels}
        panelId="credential-auth-panel"
      />
    </div>
  );
}
