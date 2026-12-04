/**
 * The `identity` message area: auth, profile, public member pages, scholar verification
 * (`app/auth`, `app/profile`, `app/u/[id]`, `app/scholar-verify`) and their islands. Filled by the
 * identity localization wave.
 */
export const identityMessages = {
  // app/auth/page.tsx — the auth frame.
  "identity.auth.language": "English",
  "identity.auth.welcome": "Welcome",
  "identity.auth.intro": "Access the illuminated archives of collective knowledge.",
  "identity.auth.copyright": "© 2024 Okkhor. Learn Create Impact.",
  "identity.auth.footerPrivacy": "Privacy Policy",
  "identity.auth.footerTerms": "Terms of Service",
  "identity.auth.footerHelp": "Help Center",
  "identity.auth.landingLink": "Landing Page",
  "identity.auth.federatedNote": "Okkhor Federated Authentication • End-to-End Archival Integrity",
  "identity.auth.signInTitle": "Sign In to Okkhor",
  "identity.auth.signInLead":
    "Access your illuminated monographs, saved paths, and peer discussions.",
  "identity.auth.forgotPassword": "Forgot Password?",
  "identity.auth.rememberSession": "Remember my session for 30 days",
  "identity.auth.orContinueWith": "Or continue with",
  "identity.auth.federatedUnavailable":
    "Federated sign-in isn't enabled for this workspace yet. Use your email and password.",
  "identity.auth.newToArchive": "New to Okkhor?",
  "identity.auth.createAccount": "Create an account",

  // credential-auth-panel.tsx — the credential sign-in island.
  "identity.credential.requestFailed": "Authentication request failed.",
  "identity.credential.eyebrow": "Backend Account Access",
  "identity.credential.title": "Credential-backed authentication slice",
  "identity.credential.tabAria": "Credential auth mode",
  "identity.credential.tabLogin": "Login",
  "identity.credential.tabRegister": "Register",
  "identity.credential.tabReset": "Reset",
  "identity.credential.statusInitial": "Use your email address plus password for the backend-authenticated path.",
  "identity.credential.sessionRestored": "Session restored for {name}. Redirecting to your requested workspace.",
  "identity.credential.sessionFound": "Active session found for {name}. You can continue directly.",
  "identity.credential.loginSuccess": "Login successful. Redirecting to your protected destination.",
  "identity.credential.loginFailed": "Login failed.",
  "identity.credential.registerSuccess": "Registration successful. Redirecting to the protected experience.",
  "identity.credential.registerFailed": "Registration failed.",
  "identity.credential.resetIssued":
    "Reset code issued for this development environment. Enter it below with a new password.",
  "identity.credential.resetSent":
    "If the account exists, we sent a 6-digit code to the email address on file. Enter it below with a new password.",
  "identity.credential.resetRequestFailed": "Password reset request failed.",
  "identity.credential.passwordUpdated": "Password updated. You can now sign in with the new credential.",
  "identity.credential.resetConfirmFailed": "Password reset confirmation failed.",
  "identity.credential.sessionCleared": "Session cleared. You can sign in again.",
  "identity.credential.continue": "Continue",
  "identity.credential.logout": "Logout",
  "identity.credential.fieldEmail": "Email address",
  "identity.credential.fieldDisplayName": "Display name",
  "identity.credential.fieldPhoneOptional": "Phone number (optional)",
  "identity.credential.fieldPassword": "Password",
  "identity.credential.fieldResetCode": "Reset code",
  "identity.credential.fieldNewPassword": "New password",
  "identity.credential.signingIn": "Signing In...",
  "identity.credential.loginContinue": "Login and Continue",
  "identity.credential.creatingAccount": "Creating Account...",
  "identity.credential.registerContinue": "Register and Continue",
  "identity.credential.sendingCode": "Sending Code...",
  "identity.credential.sendResetCode": "Send Reset Code",
  "identity.credential.updatingPassword": "Updating Password...",
  "identity.credential.confirmReset": "Confirm Password Reset",

  // app/(okhor)/auth/verify/page.tsx + email-verification-panel.tsx — the proof-of-ownership screen.
  "identity.verify.title": "Verify your email",
  "identity.verify.lead": "We sent a 6-digit code to {email}. Enter it to unlock your account.",
  "identity.verify.fieldCode": "Verification code",
  "identity.verify.submit": "Verify email",
  "identity.verify.submitting": "Verifying...",
  "identity.verify.resend": "Resend code",
  "identity.verify.resendIn": "Resend in {seconds}s",
  "identity.verify.resent": "A new code is on its way.",
  "identity.verify.invalid": "That code is incorrect or has expired.",
  "identity.verify.requestFailed": "Could not send the code. Please try again.",
  "identity.verify.signOut": "Sign out and start over",

  // email-settings-form.tsx — the account-email island on /profile.
  "identity.emailForm.statusSet": "Your account email is set. It is only used to send your password-reset code.",
  "identity.emailForm.statusUnset": "Add an email to also receive your password-reset code by email.",
  "identity.emailForm.errorUpdate": "Could not update your email.",
  "identity.emailForm.saved": "Email saved.",
  "identity.emailForm.cleared": "Email cleared.",
  "identity.emailForm.fieldEmail": "Email address",
  "identity.emailForm.saving": "Saving...",
  "identity.emailForm.save": "Save email",

  // phone-enrollment-form.tsx — the account-mobile island on /profile.
  "identity.phoneForm.fieldPhone": "Mobile number",
  "identity.phoneForm.statusNone": "Add a mobile number to receive account alerts by SMS.",
  "identity.phoneForm.statusUnverified": "This number is waiting for verification.",
  "identity.phoneForm.statusVerified": "This mobile number is verified.",
  "identity.phoneForm.send": "Send code",
  "identity.phoneForm.sending": "Sending...",
  "identity.phoneForm.fieldCode": "Verification code",
  "identity.phoneForm.confirm": "Confirm",
  "identity.phoneForm.confirming": "Confirming...",
  "identity.phoneForm.resend": "Resend code",
  "identity.phoneForm.resendIn": "Resend in {seconds}s",
  "identity.phoneForm.resent": "A new code is on its way.",
  "identity.phoneForm.change": "Change number",
  "identity.phoneForm.remove": "Remove number",
  "identity.phoneForm.removing": "Removing...",
  "identity.phoneForm.invalid": "That code is incorrect or has expired.",
  "identity.phoneForm.requestFailed": "Could not send the code. Please try again.",
  "identity.phoneForm.saved": "Mobile number saved. Enter the code we sent you.",
  "identity.phoneForm.savedVerified": "Mobile number verified.",

  // profile-card.tsx — the shared member hero.
  "identity.profileCard.memberSince": "Member since {date}",

  // app/profile/page.tsx — the owner's profile.
  "identity.profile.accountEyebrow": "Account",
  "identity.profile.accountTitle": "Account Email",
  "identity.profile.accountLead":
    "Used only to send your password-reset code. It is never shown on your public profile.",
  "identity.profile.readingListEyebrow": "Reading List",
  "identity.profile.libraryTitle": "My Library",
  "identity.profile.savedOne": "{count} saved item",
  "identity.profile.savedOther": "{count} saved items",
  "identity.profile.authoredEyebrow": "Authored",
  "identity.profile.researchItemsTitle": "Research Items",
  "identity.profile.emptyResearch": "You have not authored any research items yet.",
  "identity.profile.threadsTitle": "Community Threads",
  "identity.profile.emptyThreads": "You have not started a thread yet.",

  // app/u/[id]/page.tsx — the public member profile.
  "identity.memberProfile.emptyResearch": "{name} has not published any research items yet.",
  "identity.memberProfile.emptyThreads": "{name} has not started a thread yet.",
  "identity.memberProfile.signIn": "Sign in",
  "identity.memberProfile.threadsSignInSuffix": "to see {name}'s community threads.",

  // app/u/[id]/not-found.tsx.
  "identity.memberNotFound.eyebrow": "Not Found",
  "identity.memberNotFound.title": "This member profile is unavailable",
  "identity.memberNotFound.lead": "We could not find a member with that identifier.",
  "identity.memberNotFound.backToArchive": "Back to the archive",

  // app/scholar-verify/page.tsx — the scholar verification surface.
  "identity.scholarVerify.eyebrow": "SCHOLAR VERIFICATION",
  "identity.scholarVerify.title": "Credentials Review",
  "identity.scholarVerify.step.identity.title": "Identity",
  "identity.scholarVerify.step.identity.description": "Confirm who you are and how learners should recognize you.",
  "identity.scholarVerify.step.credentials.title": "Credentials",
  "identity.scholarVerify.step.credentials.description": "Share verifiable academic and professional evidence.",
  "identity.scholarVerify.step.specialization.title": "Specialization",
  "identity.scholarVerify.step.specialization.description":
    "Declare research areas, languages, and teaching strength.",
  "identity.scholarVerify.step.verification.title": "Verification",
  "identity.scholarVerify.step.verification.description": "Final review by the Okkhor scholarly committee.",
  "identity.scholarVerify.privilegesTitle": "Faculty Privileges",
  "identity.scholarVerify.privilegesLead": "What an approved scholar status unlocks.",
  "identity.scholarVerify.privilegePublishingTitle": "Publishing Rights",
  "identity.scholarVerify.privilegePublishingDescription":
    "Publish research items through the authoring studio once your scholar status is active.",
  "identity.scholarVerify.privilegeClubTitle": "Journal Club Hosting",
  "identity.scholarVerify.privilegeClubDescription":
    "Schedule live journal-club sessions on published research items for the community.",
  "identity.scholarVerify.privilegeStandingTitle": "Verified Standing",
  "identity.scholarVerify.privilegeStandingDescription":
    "A verified scholar badge beside your name across research and discussion.",
  "identity.scholarVerify.approved": "Approved",
  "identity.scholarVerify.inReview": "In review",
  "identity.scholarVerify.completeTitle": "Verification complete",
  "identity.scholarVerify.submittedTitle": "Application submitted",
  "identity.scholarVerify.completeLead":
    "Your scholar status is active, so the authoring studio is now open to you.",
  "identity.scholarVerify.reviewLead":
    "The Okkhor scholarly committee is reviewing your credentials. You cannot edit the application while it is under review.",
  "identity.scholarVerify.committeeNote": "Committee note",
  "identity.scholarVerify.identityHeading": "Identity",
  "identity.scholarVerify.academicDegrees": "Academic Degrees",
  "identity.scholarVerify.noDegrees": "No degrees recorded.",
  "identity.scholarVerify.professionalAffiliations": "Professional Affiliations",
  "identity.scholarVerify.noAffiliations": "No affiliations recorded.",
  "identity.scholarVerify.affiliationSince": "since {date}",
  "identity.scholarVerify.researchPortfolio": "Research Portfolio",
  "identity.scholarVerify.noPortfolio": "No portfolio provided.",
  "identity.scholarVerify.specializationHeading": "Specialization",
  "identity.scholarVerify.specializationsLabel": "Specializations:",
  "identity.scholarVerify.languagesLabel": "Languages:",
  "identity.scholarVerify.none": "None",
  "identity.scholarVerify.restrictedEyebrow": "Restricted",
  "identity.scholarVerify.gateTitle": "Sign in to verify your credentials",
  "identity.scholarVerify.gateLead": "Sign in to start or review your scholar verification application.",
  "identity.scholarVerify.openReviewQueue": "Open the review queue",

  // security-workbench.tsx — the /settings/security island.
  "identity.securityWorkbench.statusIntro":
    "Review the devices signed in to your account, then change your password if you need to.",
  "identity.securityWorkbench.sessionSignedOut": "That session has been signed out.",
  "identity.securityWorkbench.sessionSignOutFailed": "Could not sign that session out.",
  "identity.securityWorkbench.passwordMismatch": "The new passwords do not match.",
  "identity.securityWorkbench.passwordChangeFailed": "Could not change your password.",
  "identity.securityWorkbench.passwordChanged": "Your password has been changed. Other devices have been signed out.",
  "identity.securityWorkbench.activeSessions": "Active sessions",
  "identity.securityWorkbench.started": "Started {date}",
  "identity.securityWorkbench.expires": "Expires {date}",
  "identity.securityWorkbench.thisDevice": "This device",
  "identity.securityWorkbench.signOut": "Sign out",
  "identity.securityWorkbench.changePasswordTitle": "Change password",
  "identity.securityWorkbench.fieldCurrentPassword": "Current password",
  "identity.securityWorkbench.fieldNewPassword": "New password",
  "identity.securityWorkbench.fieldConfirmPassword": "Confirm new password",
  "identity.securityWorkbench.passwordHint":
    "At least 8 characters, including a letter and a number. Common or breached passwords are rejected. Changing your password signs out every other session.",
  "identity.securityWorkbench.working": "Working...",
  "identity.securityWorkbench.changePassword": "Change password",

  // app/(okhor)/auth/step-up/page.tsx + step-up-panel.tsx — the new-device step-up screen (2d §6.5/§6.9).
  "identity.stepUp.title": "Confirm it's you",
  "identity.stepUp.subtitle":
    "This looks like a new device. Enter the 6-digit code we sent you to continue.",
  "identity.stepUp.sentToEmail": "We sent a 6-digit code to {destination}.",
  "identity.stepUp.sentToEmailAndPhone":
    "We sent a 6-digit code to {destination} and to your mobile number.",
  "identity.stepUp.fieldCode": "Sign-in code",
  "identity.stepUp.submit": "Confirm and sign in",
  "identity.stepUp.submitting": "Confirming...",
  "identity.stepUp.resend": "Resend code",
  "identity.stepUp.resendIn": "Resend in {seconds}s",
  "identity.stepUp.resent": "A new code is on its way.",
  "identity.stepUp.invalid": "That code is incorrect or has expired.",
  "identity.stepUp.requestFailed": "Could not send the code. Please try again.",
  "identity.stepUp.signOut": "Start over",
} as const;
