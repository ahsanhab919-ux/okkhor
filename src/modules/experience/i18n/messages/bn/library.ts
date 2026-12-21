import type { libraryMessages } from "../en/library";

type LibraryKey = keyof typeof libraryMessages;

/** Bangla translations for the `library` area. Exhaustive over the English keys. */
export const libraryMessagesBn: Record<LibraryKey, string> = {
  // app/library — the saved-items page.
  "library.breadcrumbAria": "ব্রেডক্রাম্ব",
  "library.crumb.personal": "ব্যক্তিগত",
  "library.crumb.current": "লাইব্রেরি",
  "library.hero.title": "আমার লাইব্রেরি",
  "library.hero.lead":
    "আপনি যা সংরক্ষণ করেছেন সব, নতুনটি আগে। যেসব সামগ্রী আর প্রকাশিত নেই সেগুলো তালিকা থেকে বাদ পড়ে।",
  "library.hero.count.one": "{count}টি সংরক্ষিত সামগ্রী",
  "library.hero.count.other": "{count}টি সংরক্ষিত সামগ্রী",

  // library-list.tsx — the saved-items grid and its remove island.
  "library.list.emptyLead": "এখনো কিছু সংরক্ষিত হয়নি। ব্রাউজ করুন",
  "library.list.emptyLink": "গবেষণা আর্কাইভ",
  "library.list.emptyTrail": "এবং যা আবার পড়তে চান তার পাশে সংরক্ষণ চাপুন।",
  "library.list.badge": "সংরক্ষিত",
  "library.list.savedOn": "সংরক্ষিত {date}",
  "library.list.readSummary": "সারসংক্ষেপ পড়ুন",
  "library.list.remove": "সরান",
  "library.list.removing": "সরানো হচ্ছে...",
  "library.list.removeError": "অনুরোধটি সম্পন্ন করা যায়নি।",

  // library-screen.tsx — `app/library` এর সংরক্ষিত / দেখতে থাকা ট্যাব সেট।
  "library.tabs.aria": "লাইব্রেরি বিভাগসমূহ",
  "library.tabs.saved": "সংরক্ষিত",
  "library.tabs.watching": "দেখা চালিয়ে যান",
  "library.watching.emptyLead": "এখনো কিছু অসম্পূর্ণ নেই। একটি শিরোনাম খুলুন",
  "library.watching.emptyLink": "গবেষণা আর্কাইভে",
  "library.watching.emptyTrail": "এবং আপনি যা অসম্পূর্ণ রেখে যান তা এখানে দেখা যাবে।",
  "library.watching.resume": "পুনরায় শুরু করুন",

  // save-item-button.tsx — the detail-page save island.
  "library.save.signIn": "সংরক্ষণ করতে সাইন ইন করুন",
  "library.save.saved": "সংরক্ষিত",
  "library.save.save": "সংরক্ষণ করুন",
  "library.save.error": "অনুরোধটি সম্পন্ন করা যায়নি।",

  // app/sessions — the sessions list.
  "library.sessions.restricted.eyebrow": "সীমাবদ্ধ",
  "library.sessions.restricted.title": "সেশন দেখতে সাইন ইন করুন",
  "library.sessions.restricted.lead": "জার্নাল-ক্লাবের সূচি দেখতে ও RSVP করতে সাইন ইন করুন।",
  "library.sessions.hero.eyebrow": "সরাসরি পাঠ",
  "library.sessions.hero.title": "জার্নাল ক্লাব সেশন",
  "library.sessions.hero.lead":
    "প্রকাশিত গবেষণা সামগ্রীর ওপর নির্ধারিত পাঠ, নিকটতমটি আগে। RSVP করতে ও যোগদানের বিবরণ দেখতে একটি সেশন খুলুন।",

  // session-list.tsx — the sessions grid.
  "library.sessions.list.emptyLead": "এখনো কোনো সেশন নির্ধারিত হয়নি। একজন পণ্ডিত যখন একটি",
  "library.sessions.list.emptyLink": "জার্নাল-ক্লাব সেশন",
  "library.sessions.list.emptyTrail": "কোনো গবেষণা সামগ্রীতে খোলেন, তখন তা এখানে দেখা যাবে।",
  "library.sessions.list.cancelled": "বাতিল",
  "library.sessions.list.on": "{title}-এর ওপর",
  "library.sessions.list.going": "{count} জন যাচ্ছেন",
  "library.sessions.list.view": "সেশন দেখুন",

  // app/sessions/[id] — the session detail.
  "library.session.status.scheduled": "নির্ধারিত",
  "library.session.status.cancelled": "বাতিল",
  "library.session.scheduledAt": "নির্ধারিত {date}",
  "library.session.back": "সেশনে ফিরে যান",
  "library.session.noDescription": "এই সেশনের জন্য কোনো বিবরণ যোগ করা হয়নি।",
  "library.session.when": "কখন",
  "library.session.duration": "সময়কাল",
  "library.session.durationValue": "{minutes} মিনিট",
  "library.session.location": "স্থান",
  "library.session.host": "আয়োজক",
  "library.session.hostFallback": "একজন সদস্য",
  "library.session.going": "যাচ্ছেন",
  "library.session.going.one": "{count} জন সদস্য",
  "library.session.going.other": "{count} জন সদস্য",
  "library.session.on": "যার ওপর",
  "library.session.signInToRsvp": "এই সেশনে RSVP করতে সাইন ইন করুন।",
  "library.session.signInToRsvpCta": "সাইন ইন করুন",

  // session-actions.tsx — the RSVP island.
  "library.sessionActions.cancelled": "এই সেশনটি আয়োজক বাতিল করেছেন।",
  "library.sessionActions.going": "যাচ্ছি",
  "library.sessionActions.notGoing": "যাচ্ছি না",
  "library.sessionActions.error": "RSVP সংরক্ষণ করা যায়নি।",

  // app/sessions/[id]/not-found.
  "library.sessionNotFound.eyebrow": "পাওয়া যায়নি",
  "library.sessionNotFound.title": "এই সেশনটি পাওয়া যাচ্ছে না",
  "library.sessionNotFound.lead": "এটি সরিয়ে ফেলা হতে পারে, অথবা লিংকটি ভুল।",

  // app/notifications — the inbox page.
  "library.notifications.hero.title": "বিজ্ঞপ্তি",
  "library.notifications.hero.lead": "আপনার গবেষণা যাত্রা ও সম্প্রদায়ের মিথস্ক্রিয়া সম্পর্কে হালনাগাদ থাকুন।",

  // notification-list.tsx — the recency-grouped inbox and its mark-read islands.
  "library.notifications.emptyLead":
    "আপনার এখনো কোনো বিজ্ঞপ্তি নেই। যখন কোনো মডারেটর আপনার সম্প্রদায়ের কনটেন্টে ব্যবস্থা নেন, বা আপনার দায়ের করা কোনো রিপোর্ট নিষ্পত্তি হয়, ফলাফল এখানে দেখা যায়। আলোচনায় যোগ দিতে",
  "library.notifications.emptyLink": "সম্প্রদায়ে",
  "library.notifications.emptyTrail": "যান।",
  "library.notifications.group.today": "আজ",
  "library.notifications.group.yesterday": "গতকাল",
  "library.notifications.group.earlier": "আগে",
  "library.notifications.view": "দেখুন",
  "library.notifications.markRead": "পঠিত হিসেবে চিহ্নিত করুন",
  "library.notifications.marking": "চিহ্নিত করা হচ্ছে...",
  "library.notifications.markAllRead": "সব পঠিত হিসেবে চিহ্নিত করুন",
  "library.notifications.error": "অনুরোধটি সম্পন্ন করা যায়নি।",

  // app/(okhor)/inbox — the okhor-new Notification Center screen (`ADR-010`).
  "library.inbox.title": "নোটিফিকেশন কেন্দ্র",
  "library.inbox.unread": "{count} টি অপঠিত সতর্কতা",
  "library.inbox.allCaughtUp": "সব পড়া হয়ে গেছে",
  "library.inbox.markAllRead": "সবগুলো পঠিত হিসেবে চিহ্নিত করুন",
  "library.inbox.marking": "চিহ্নিত করা হচ্ছে...",
  "library.inbox.error": "অনুরোধটি সম্পন্ন করা যায়নি।",
  "library.inbox.unreadDot": "অপঠিত",
  "library.inbox.filter.all": "সব",
  "library.inbox.filter.unread": "অপঠিত",
  "library.inbox.filter.security": "নিরাপত্তা",
  "library.inbox.filter.membership": "সদস্যপদ",
  "library.inbox.filter.content": "কনটেন্ট",
  "library.inbox.filter.community": "কমিউনিটি",
  "library.inbox.filter.sessions": "জার্নাল ক্লাব",
  "library.inbox.filter.announcement": "ঘোষণা",
  "library.inbox.filter.empty": "এই ফিল্টারে এখনও কিছু নেই।",
  "library.inbox.loadMore": "আরও লোড করুন",
  "library.inbox.loadingMore": "আরও লোড হচ্ছে...",
  "library.inbox.dismiss": "খারিজ করুন",
  "library.inbox.group.today": "আজ",
  "library.inbox.group.earlierThisWeek": "এই সপ্তাহের আগে",
  "library.inbox.group.archiveUpdates": "আর্কাইভ আপডেট",
  "library.inbox.empty.title": "সব পড়া হয়ে গেছে",
  "library.inbox.empty.lead":
    "এখনও কোনো নোটিফিকেশন নেই। মডারেশন, প্রকাশনা এবং জার্নাল-ক্লাব সেশনের ফলাফল এখানে দেখা যাবে।",
};
