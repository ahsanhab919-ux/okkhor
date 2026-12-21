/**
 * The `settings` message area: member settings and feedback (`app/settings`, `app/feedback`) and
 * their islands. Filled by the settings localization wave.
 */
export const settingsMessages = {
  // app/settings — the member settings (account) page.
  "settings.account.eyebrow": "Account",
  "settings.account.title": "Account",
  "settings.account.lead":
    "Personalize your profile and manage how you access the archive. Your data remains encrypted and sovereign.",

  // app/settings/security — the security settings page.
  "settings.security.eyebrow": "Security",
  "settings.security.title": "Security",
  "settings.security.lead":
    "Manage the devices signed in to your account and rotate your password. Changing your password signs out every other session.",

  // The shared settings sub-nav (settings-nav.tsx).
  "settings.nav.ariaLabel": "Settings sections",
  "settings.nav.account": "Account",
  "settings.nav.security": "Security",

  // app/feedback — the share-your-thoughts page.
  "settings.feedback.eyebrow": "Feedback",
  "settings.feedback.title": "Share Your Thoughts",
  "settings.feedback.lead": "Your insights help us illuminate the archive for everyone.",
  "settings.feedback.helpNow.title": "Need help immediately?",
  "settings.feedback.helpNow.body": "Check the community for quick answers to common questions.",
  "settings.feedback.helpNow.link": "Visit the community",
  "settings.feedback.helpExplore.title": "Explore the archive",
  "settings.feedback.helpExplore.body": "Read the research archive while you wait for a reply.",
  "settings.feedback.helpExplore.link": "Browse the archive",

  // settings-workbench.tsx — the /settings island.
  "settings.workbench.statusDefault": "Update your account details and archive preferences, then save.",
  "settings.workbench.statusDiscarded": "Changes discarded.",
  "settings.workbench.errorProfile": "Could not update your account details.",
  "settings.workbench.errorPreferences": "Could not update your preferences.",
  "settings.workbench.statusSaved": "Archive settings saved.",
  "settings.workbench.errorSave": "Could not save your settings.",
  "settings.workbench.fullName": "Full name",
  "settings.workbench.fullNamePlaceholder": "Your name",
  "settings.workbench.emailAddress": "Email address",
  "settings.workbench.emailPlaceholder": "member@example.com",
  "settings.workbench.emailHint":
    "Your email is only used to send your password-reset code and, when Email Dispatch is on, your archive digests. It is never shown on your public profile.",
  "settings.workbench.appearanceTitle": "Appearance",
  "settings.workbench.themeLabel": "Archive theme",
  "settings.workbench.themeDark": "Dark",
  "settings.workbench.themeLight": "Light",
  "settings.workbench.themeSystem": "System",
  "settings.workbench.fontScaleLabel": "Font size",
  "settings.workbench.fontScaleCompact": "Compact",
  "settings.workbench.fontScaleSpacious": "Spacious",
  "settings.workbench.brandSoundLabel": "Brand sting sound",
  "settings.workbench.brandSoundDescription": "Play the Okkhor sonic logo after you sign in",
  "settings.workbench.brandSoundHint": "The sign-in sting still runs its animation; this only controls the sound.",
  "settings.workbench.notificationsTitle": "Notifications",
  "settings.workbench.notificationsEmailTitle": "Email",
  "settings.workbench.notificationsPushTitle": "Push notifications",
  "settings.workbench.notificationsAccountTitle": "Your Account",
  "settings.workbench.emailDispatchLabel": "Email dispatch",
  "settings.workbench.emailDispatchDescription": "Activity reports & archive digests",
  "settings.workbench.systemPushLabel": "System push",
  "settings.workbench.systemPushDescription": "Real-time alerts in your dashboard",
  "settings.workbench.weeklyRoundupsLabel": "Weekly roundups",
  "settings.workbench.weeklyRoundupsDescription": "Curated knowledge from the community",
  "settings.workbench.notifySecurityLabel": "Security alerts",
  "settings.workbench.notifySecurityDescription": "New sign-ins and password changes",
  "settings.workbench.notifySecurityHint":
    "Always on — account-security alerts can't be turned off.",
  "settings.workbench.notifyMembershipLabel": "Membership",
  "settings.workbench.notifyMembershipDescription": "Activation and renewal reminders",
  "settings.workbench.notifyContentLabel": "Content & review",
  "settings.workbench.notifyContentDescription": "Publishing and review outcomes",
  "settings.workbench.notifyCommunityLabel": "Community",
  "settings.workbench.notifyCommunityDescription": "Replies and moderation outcomes",
  "settings.workbench.notifySessionsLabel": "Journal club",
  "settings.workbench.notifySessionsDescription": "RSVP confirmations and session changes",
  "settings.workbench.unsubscribeAll": "Unsubscribe from all",
  "settings.workbench.unsubscribeAllTitle": "Unsubscribe from all notifications?",
  "settings.workbench.unsubscribeAllBody":
    "This turns off every optional notification channel. Security alerts stay on so we can still warn you about account changes.",
  "settings.workbench.unsubscribeAllConfirm": "Unsubscribe from all",
  "settings.workbench.unsubscribeAllCancel": "Keep them on",
  "settings.workbench.accessibilityTitle": "Accessibility",
  "settings.workbench.screenReaderLabel": "Screen reader optimization",
  "settings.workbench.screenReaderDescription":
    "Enhance ARIA labels and semantic structure for screen readers and assistive technologies.",
  "settings.workbench.discard": "Discard changes",
  "settings.workbench.saving": "Saving...",
  "settings.workbench.save": "Save archive settings",

  // feedback-form.tsx — the /feedback island.
  "settings.feedbackForm.statusDefault": "Tell us what's on your mind; we read every note.",
  "settings.feedbackForm.categoryLabel": "Feedback category",
  "settings.feedbackForm.categoryBug": "Bug Report",
  "settings.feedbackForm.categoryFeature": "Feature Suggestion",
  "settings.feedbackForm.categoryGeneral": "General Comment",
  "settings.feedbackForm.categoryAccuracy": "Content Accuracy",
  "settings.feedbackForm.messageLabel": "Tell us what's on your mind...",
  "settings.feedbackForm.messagePlaceholder": "Tell us what's on your mind...",
  "settings.feedbackForm.emailLabel": "Email address (optional)",
  "settings.feedbackForm.emailPlaceholder": "scholar@example.ok",
  "settings.feedbackForm.sending": "Sending...",
  "settings.feedbackForm.send": "Send feedback",
  "settings.feedbackForm.note": "We typically respond to inquiries within 48 hours.",
  "settings.feedbackForm.statusSuccess": "Thank you — your feedback is on its way to the archive team.",
  "settings.feedbackForm.error": "Could not send your feedback.",
} as const;
