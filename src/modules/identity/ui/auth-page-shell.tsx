"use client";

import React from "react";
import { useState } from "react";

import {
  CredentialAuthPanel,
  type CredentialAuthPanelLabels,
} from "@/src/modules/identity/ui/credential-auth-panel";
import { PhoneAuthFlow, type PhoneAuthFlowLabels } from "@/src/modules/identity/ui/phone-auth-flow";

const DEFAULT_PHONE_NUMBER = "01712345678";

export function AuthPageShell({
  credentialLabels,
  phoneLabels,
}: {
  credentialLabels: CredentialAuthPanelLabels;
  phoneLabels: PhoneAuthFlowLabels;
}) {
  const [prefilledPhoneNumber, setPrefilledPhoneNumber] = useState(DEFAULT_PHONE_NUMBER);

  return (
    <div className="auth-page-stack">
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
