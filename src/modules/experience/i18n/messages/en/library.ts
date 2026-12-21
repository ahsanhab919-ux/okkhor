/**
 * The `library` message area: the reading list (`app/library`), the journal-club sessions
 * (`app/sessions`) and the notifications inbox (`app/notifications`) and their islands.
 *
 * Every value keeps its current English wording byte-identical (it is what the default-locale
 * visitor sees today). `{name}` placeholders are filled by `t()` server-side; per-item values
 * (a date, a title, a count) ride in as templates the island replaces.
 */
export const libraryMessages = {
  // app/library — the saved-items page.
  "library.breadcrumbAria": "Breadcrumb",
  "library.crumb.personal": "Personal",
  "library.crumb.current": "Library",
  "library.hero.title": "My Library",
  "library.hero.lead":
    "Everything you saved, newest first. Items that are no longer published drop off the list.",
  "library.hero.count.one": "{count} saved item",
  "library.hero.count.other": "{count} saved items",

  // library-list.tsx — the saved-items grid and its remove island.
  "library.list.emptyLead": "Nothing saved yet. Browse the",
  "library.list.emptyLink": "research archive",
  "library.list.emptyTrail": "and tap Save on anything you want to read again.",
  "library.list.badge": "Saved",
  "library.list.savedOn": "Saved {date}",
  "library.list.readSummary": "Read the summary",
  "library.list.remove": "Remove",
  "library.list.removing": "Removing...",
  "library.list.removeError": "The request could not be completed.",

  // library-screen.tsx — the Saved / Continue Watching tab set on `app/library`.
  "library.tabs.aria": "Library sections",
  "library.tabs.saved": "Saved",
  "library.tabs.watching": "Continue Watching",
  "library.watching.emptyLead": "Nothing in progress yet. Open a title in the",
  "library.watching.emptyLink": "research archive",
  "library.watching.emptyTrail": "and anything you leave unfinished appears here.",
  "library.watching.resume": "Resume",

  // save-item-button.tsx — the detail-page save island.
  "library.save.signIn": "Sign in to save",
  "library.save.saved": "Saved",
  "library.save.save": "Save",
  "library.save.error": "The request could not be completed.",

  // app/sessions — the sessions list.
  "library.sessions.restricted.eyebrow": "Restricted",
  "library.sessions.restricted.title": "Sign in to view sessions",
  "library.sessions.restricted.lead": "Sign in to see the journal-club schedule and to RSVP.",
  "library.sessions.hero.eyebrow": "Live Reading",
  "library.sessions.hero.title": "Journal Club Sessions",
  "library.sessions.hero.lead":
    "Scheduled readings on published research items, soonest first. Open a session to RSVP and see its join details.",

  // session-list.tsx — the sessions grid.
  "library.sessions.list.emptyLead": "No sessions are scheduled yet. When a scholar opens a",
  "library.sessions.list.emptyLink": "journal-club session",
  "library.sessions.list.emptyTrail": "on a research item it will appear here.",
  "library.sessions.list.cancelled": "Cancelled",
  "library.sessions.list.on": "On {title}",
  "library.sessions.list.going": "{count} going",
  "library.sessions.list.view": "View session",

  // app/sessions/[id] — the session detail.
  "library.session.status.scheduled": "Scheduled",
  "library.session.status.cancelled": "Cancelled",
  "library.session.scheduledAt": "Scheduled {date}",
  "library.session.back": "Back to sessions",
  "library.session.noDescription": "No description was added for this session.",
  "library.session.when": "When",
  "library.session.duration": "Duration",
  "library.session.durationValue": "{minutes} minutes",
  "library.session.location": "Location",
  "library.session.host": "Host",
  "library.session.hostFallback": "A member",
  "library.session.going": "Going",
  "library.session.going.one": "{count} member",
  "library.session.going.other": "{count} members",
  "library.session.on": "On",
  "library.session.signInToRsvp": "Sign in to RSVP to this session.",
  "library.session.signInToRsvpCta": "Sign in",

  // session-actions.tsx — the RSVP island.
  "library.sessionActions.cancelled": "This session was cancelled by its host.",
  "library.sessionActions.going": "Going",
  "library.sessionActions.notGoing": "Not going",
  "library.sessionActions.error": "The RSVP could not be saved.",

  // app/sessions/[id]/not-found.
  "library.sessionNotFound.eyebrow": "Not Found",
  "library.sessionNotFound.title": "This session is unavailable",
  "library.sessionNotFound.lead": "It may have been removed, or the link is incorrect.",

  // app/notifications — the inbox page.
  "library.notifications.hero.title": "Notifications",
  "library.notifications.hero.lead": "Stay updated with your research journey and community interactions.",

  // notification-list.tsx — the recency-grouped inbox and its mark-read islands.
  "library.notifications.emptyLead":
    "You have no notifications yet. When a moderator acts on your community content, or a report you filed is closed, the outcome appears here. Head to the",
  "library.notifications.emptyLink": "community",
  "library.notifications.emptyTrail": "to join the discussion.",
  "library.notifications.group.today": "Today",
  "library.notifications.group.yesterday": "Yesterday",
  "library.notifications.group.earlier": "Earlier",
  "library.notifications.view": "View",
  "library.notifications.markRead": "Mark read",
  "library.notifications.marking": "Marking...",
  "library.notifications.markAllRead": "Mark all read",
  "library.notifications.error": "The request could not be completed.",

  // app/(okhor)/inbox — the okhor-new Notification Center screen (`ADR-010`).
  "library.inbox.title": "Notification Center",
  "library.inbox.unread": "{count} Unread Alerts",
  "library.inbox.allCaughtUp": "All Caught Up",
  "library.inbox.markAllRead": "Mark all as read",
  "library.inbox.marking": "Marking...",
  "library.inbox.error": "The request could not be completed.",
  "library.inbox.unreadDot": "Unread",
  "library.inbox.filter.all": "All",
  "library.inbox.filter.unread": "Unread",
  "library.inbox.filter.security": "Security",
  "library.inbox.filter.membership": "Membership",
  "library.inbox.filter.content": "Content",
  "library.inbox.filter.community": "Community",
  "library.inbox.filter.sessions": "Sessions",
  "library.inbox.filter.announcement": "Announcements",
  "library.inbox.filter.empty": "Nothing in this filter yet.",
  "library.inbox.loadMore": "Load more",
  "library.inbox.loadingMore": "Loading more...",
  "library.inbox.dismiss": "Dismiss",
  "library.inbox.group.today": "Today",
  "library.inbox.group.earlierThisWeek": "Earlier This Week",
  "library.inbox.group.archiveUpdates": "Archive Updates",
  "library.inbox.empty.title": "You are all caught up",
  "library.inbox.empty.lead":
    "No notifications yet. Outcomes from moderation, publishing, and journal-club sessions appear here.",
} as const;
