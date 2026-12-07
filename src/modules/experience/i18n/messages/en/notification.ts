/**
 * The `notification` message area: the system-authored inbox copy (`app/notifications`) that the
 * producers persist as English at rest and this area resolves at **render** time
 * (`bangla-localization-slice.md` §5, §8, §9, §13.3(3)). The stable key is the notification's own
 * `type`; the stored row is never rewritten.
 *
 * The `announcement` type is deliberately absent: an announcement's `title`/`body` are
 * human-authored and render verbatim (§3, §4, §13.2), so the render layer falls back to the stored
 * copy when no `notification.<type>.title` key exists.
 *
 * Every value copies the producer's English sentence verbatim (the default-locale visitor sees the
 * same copy as before); `{name}` placeholders are filled by `t()` from the notification's `params`.
 */
export const notificationMessages = {
  // content_hidden — community/thread moderation (`app/api/community/notify-producers.ts`).
  "notification.content_hidden.title": "Your thread was hidden",
  "notification.content_hidden.body":
    "An administrator hid your thread in the community. Review the community guidelines before reposting.",

  // report_resolved / report_dismissed — report outcomes (`app/api/community/notify-producers.ts`).
  "notification.report_resolved.title": "Your report was resolved",
  "notification.report_resolved.body":
    "Thanks for flagging. An administrator reviewed your report and took action.",
  "notification.report_dismissed.title": "Your report was dismissed",
  "notification.report_dismissed.body":
    "Thanks for flagging. An administrator reviewed your report and found no action was needed.",

  // reply_posted — a new reply on a thread you are part of (`app/api/community/notify-producers.ts`).
  "notification.reply_posted.title": "New reply in a discussion you're part of",
  "notification.reply_posted.body":
    "Someone replied to a community thread you're part of. Open it to catch up.",

  // content_approved / content_changes_requested — review outcomes (`app/api/content/notify-producers.ts`).
  "notification.content_approved.title": "Your submission was published",
  "notification.content_approved.body":
    "An editor approved and published your research submission. It now appears in the public archive.",
  "notification.content_changes_requested.title": "Changes were requested on your submission",
  "notification.content_changes_requested.body":
    "A reviewer requested changes to your research submission. Open it in the Studio to revise and resubmit.",

  // verification_approved / verification_rejected — scholar decisions (`app/api/verification/notify-producers.ts`).
  "notification.verification_approved.title": "Your scholar verification was approved",
  "notification.verification_approved.body":
    "An administrator approved your scholar verification. Your profile now shows the Scholar badge.",
  "notification.verification_rejected.title": "Your scholar verification was rejected",
  "notification.verification_rejected.body":
    "An administrator reviewed your scholar verification and did not approve it. You can update and resubmit your application.",

  // session_confirmed — a member's own RSVP (`app/api/sessions/session-notify.ts`).
  "notification.session_confirmed.title": "You're registered",
  "notification.session_confirmed.body":
    "Your RSVP is confirmed. Open the session to see the time and join details.",

  // session_updated / session_cancelled — session changes (`app/api/sessions/session-notify.ts`).
  // The quoted title and the scheduled instant ride in as `params`.
  "notification.session_updated.title": "A journal-club session was rescheduled",
  "notification.session_updated.body": 'The session "{title}" is now scheduled for {scheduledAt}.',
  "notification.session_cancelled.title": "A journal-club session was cancelled",
  "notification.session_cancelled.body": 'The session "{title}" was cancelled by its host.',

  // weekly_roundup — the weekly digest (`app/api/notifications/roundup-producers.ts`). The digest's
  // real counts ride in as `params`.
  "notification.weekly_roundup.title": "Your weekly roundup",
  "notification.weekly_roundup.body":
    "{published} new items, {community} community posts, and {sessions} sessions this week.",

  // security_new_device / security_password_changed / security_reset_requested — account security
  // (`app/api/security/notify-producers.ts`). Transactional (`D9`); the device name rides as `params`.
  "notification.security_new_device.title": "New sign-in to your account",
  "notification.security_new_device.body":
    'Your account was accessed from a new device ({deviceName}). If this was you, no action is needed; otherwise change your password now.',
  "notification.security_password_changed.title": "Your password was changed",
  "notification.security_password_changed.body":
    "Your Okkhor password was changed and your other sessions were signed out. If this wasn't you, reset your password immediately.",
  "notification.security_reset_requested.title": "Password reset requested",
  "notification.security_reset_requested.body":
    "A password reset was requested for your account. If this wasn't you, you can safely ignore this message.",

  // membership_activated / membership_expiring — membership lifecycle
  // (`app/api/membership/notify-producers.ts`). The plan label and the renewal date ride as `params`.
  "notification.membership_activated.title": "Your membership is active",
  "notification.membership_activated.body":
    "Your {planLabel} membership is now active. Enjoy the full archive.",
  "notification.membership_expiring.title": "Your membership is expiring soon",
  "notification.membership_expiring.body":
    "Your archive access ends on {accessEndsAt}. Renew to keep watching without interruption.",
} as const;

export type NotificationKey = keyof typeof notificationMessages;
