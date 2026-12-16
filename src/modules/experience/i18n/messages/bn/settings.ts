import type { settingsMessages } from "../en/settings";

type SettingsKey = keyof typeof settingsMessages;

/** Bangla translations for the `settings` area. Exhaustive over the English keys. */
export const settingsMessagesBn: Record<SettingsKey, string> = {
  // app/settings — the member settings (account) page.
  "settings.account.eyebrow": "অ্যাকাউন্ট",
  "settings.account.title": "অ্যাকাউন্ট",
  "settings.account.lead":
    "আপনার প্রোফাইল ব্যক্তিগতকৃত করুন এবং কীভাবে আপনি আর্কাইভ ব্যবহার করবেন তা পরিচালনা করুন। আপনার তথ্য এনক্রিপ্টেড ও সুরক্ষিত থাকে।",

  // app/settings/security — the security settings page.
  "settings.security.eyebrow": "নিরাপত্তা",
  "settings.security.title": "নিরাপত্তা",
  "settings.security.lead":
    "আপনার অ্যাকাউন্টে সাইন ইন করা ডিভাইসগুলি পরিচালনা করুন এবং পাসওয়ার্ড পরিবর্তন করুন। পাসওয়ার্ড পরিবর্তন করলে অন্য সব সেশন সাইন আউট হয়ে যাবে।",

  // The shared settings sub-nav (settings-nav.tsx).
  "settings.nav.ariaLabel": "সেটিংস বিভাগসমূহ",
  "settings.nav.account": "অ্যাকাউন্ট",
  "settings.nav.security": "নিরাপত্তা",

  // app/feedback — the share-your-thoughts page.
  "settings.feedback.eyebrow": "মতামত",
  "settings.feedback.title": "আপনার ভাবনা জানান",
  "settings.feedback.lead": "আপনার মতামত সবার জন্য আর্কাইভকে আরও আলোকিত করতে সহায়তা করে।",
  "settings.feedback.helpNow.title": "সাথে সাথে সাহায্য দরকার?",
  "settings.feedback.helpNow.body": "সাধারণ প্রশ্নের দ্রুত উত্তর পেতে কমিউনিটি দেখুন।",
  "settings.feedback.helpNow.link": "কমিউনিটিতে যান",
  "settings.feedback.helpExplore.title": "আর্কাইভ ঘুরে দেখুন",
  "settings.feedback.helpExplore.body": "উত্তরের অপেক্ষায় থাকার সময় গবেষণা আর্কাইভ পড়ুন।",
  "settings.feedback.helpExplore.link": "আর্কাইভ ব্রাউজ করুন",

  // settings-workbench.tsx — the /settings island.
  "settings.workbench.statusDefault": "আপনার অ্যাকাউন্টের তথ্য ও আর্কাইভ পছন্দ আপডেট করুন, তারপর সংরক্ষণ করুন।",
  "settings.workbench.statusDiscarded": "পরিবর্তন বাতিল করা হয়েছে।",
  "settings.workbench.errorProfile": "আপনার অ্যাকাউন্টের তথ্য আপডেট করা যায়নি।",
  "settings.workbench.errorPreferences": "আপনার পছন্দ আপডেট করা যায়নি।",
  "settings.workbench.statusSaved": "আর্কাইভ সেটিংস সংরক্ষিত হয়েছে।",
  "settings.workbench.errorSave": "আপনার সেটিংস সংরক্ষণ করা যায়নি।",
  "settings.workbench.fullName": "পূর্ণ নাম",
  "settings.workbench.fullNamePlaceholder": "আপনার নাম",
  "settings.workbench.emailAddress": "ইমেইল ঠিকানা",
  "settings.workbench.emailPlaceholder": "member@example.com",
  "settings.workbench.emailHint":
    "আপনার ইমেইল শুধু পাসওয়ার্ড রিসেট কোড পাঠাতে এবং ইমেইল ডিসপ্যাচ চালু থাকলে আপনার আর্কাইভ ডাইজেস্ট পাঠাতে ব্যবহৃত হয়। এটি কখনও আপনার প্রকাশ্য প্রোফাইলে দেখানো হয় না।",
  "settings.workbench.appearanceTitle": "চেহারা",
  "settings.workbench.themeLabel": "আর্কাইভ থিম",
  "settings.workbench.themeDark": "ডার্ক",
  "settings.workbench.themeLight": "লাইট",
  "settings.workbench.themeSystem": "সিস্টেম",
  "settings.workbench.fontScaleLabel": "ফন্ট আকার",
  "settings.workbench.fontScaleCompact": "সংকুচিত",
  "settings.workbench.fontScaleSpacious": "প্রশস্ত",
  "settings.workbench.brandSoundLabel": "ব্র্যান্ড স্টিং শব্দ",
  "settings.workbench.brandSoundDescription": "সাইন ইন করার পর ওকখোর সনিক লোগো বাজান",
  "settings.workbench.brandSoundHint": "সাইন-ইন স্টিংয়ের অ্যানিমেশন আগের মতোই চলবে; এটি শুধু শব্দ নিয়ন্ত্রণ করে।",
  "settings.workbench.notificationsTitle": "বিজ্ঞপ্তি",
  "settings.workbench.notificationsEmailTitle": "ইমেইল",
  "settings.workbench.notificationsPushTitle": "পুশ বিজ্ঞপ্তি",
  "settings.workbench.notificationsAccountTitle": "আপনার অ্যাকাউন্ট",
  "settings.workbench.emailDispatchLabel": "ইমেইল ডিসপ্যাচ",
  "settings.workbench.emailDispatchDescription": "কার্যক্রম রিপোর্ট ও আর্কাইভ ডাইজেস্ট",
  "settings.workbench.systemPushLabel": "সিস্টেম পুশ",
  "settings.workbench.systemPushDescription": "আপনার ড্যাশবোর্ডে রিয়েল-টাইম সতর্কতা",
  "settings.workbench.weeklyRoundupsLabel": "সাপ্তাহিক রাউন্ডআপ",
  "settings.workbench.weeklyRoundupsDescription": "কমিউনিটি থেকে নির্বাচিত জ্ঞান",
  "settings.workbench.notifySecurityLabel": "নিরাপত্তা সতর্কতা",
  "settings.workbench.notifySecurityDescription": "নতুন সাইন-ইন ও পাসওয়ার্ড পরিবর্তন",
  "settings.workbench.notifySecurityHint":
    "সর্বদা চালু — অ্যাকাউন্ট-নিরাপত্তা সতর্কতা বন্ধ করা যায় না।",
  "settings.workbench.notifyMembershipLabel": "সদস্যপদ",
  "settings.workbench.notifyMembershipDescription": "সক্রিয়করণ ও নবায়ন রিমাইন্ডার",
  "settings.workbench.notifyContentLabel": "কনটেন্ট ও পর্যালোচনা",
  "settings.workbench.notifyContentDescription": "প্রকাশনা ও পর্যালোচনার ফলাফল",
  "settings.workbench.notifyCommunityLabel": "কমিউনিটি",
  "settings.workbench.notifyCommunityDescription": "উত্তর ও মডারেশনের ফলাফল",
  "settings.workbench.notifySessionsLabel": "জার্নাল ক্লাব",
  "settings.workbench.notifySessionsDescription": "RSVP নিশ্চিতকরণ ও সেশনের পরিবর্তন",
  "settings.workbench.unsubscribeAll": "সব থেকে আনসাবস্ক্রাইব",
  "settings.workbench.unsubscribeAllTitle": "সব বিজ্ঞপ্তি থেকে আনসাবস্ক্রাইব করবেন?",
  "settings.workbench.unsubscribeAllBody":
    "এটি সব ঐচ্ছিক বিজ্ঞপ্তি চ্যানেল বন্ধ করে দেবে। অ্যাকাউন্ট-নিরাপত্তা সতর্কতা চালু থাকবে যাতে আমরা অ্যাকাউন্ট পরিবর্তন সম্পর্কে আপনাকে জানাতে পারি।",
  "settings.workbench.unsubscribeAllConfirm": "সব থেকে আনসাবস্ক্রাইব",
  "settings.workbench.unsubscribeAllCancel": "চালু রাখুন",
  "settings.workbench.accessibilityTitle": "অভিগম্যতা",
  "settings.workbench.screenReaderLabel": "স্ক্রিন রিডার অপ্টিমাইজেশন",
  "settings.workbench.screenReaderDescription":
    "স্ক্রিন রিডার ও সহায়ক প্রযুক্তির জন্য ARIA লেবেল এবং সেমান্টিক কাঠামো উন্নত করুন।",
  "settings.workbench.discard": "পরিবর্তন বাতিল করুন",
  "settings.workbench.saving": "সংরক্ষণ হচ্ছে...",
  "settings.workbench.save": "আর্কাইভ সেটিংস সংরক্ষণ করুন",

  // feedback-form.tsx — the /feedback island.
  "settings.feedbackForm.statusDefault": "আপনার মনের কথা জানান; আমরা প্রতিটি নোট পড়ি।",
  "settings.feedbackForm.categoryLabel": "মতামতের ধরন",
  "settings.feedbackForm.categoryBug": "বাগ রিপোর্ট",
  "settings.feedbackForm.categoryFeature": "ফিচার প্রস্তাব",
  "settings.feedbackForm.categoryGeneral": "সাধারণ মন্তব্য",
  "settings.feedbackForm.categoryAccuracy": "বিষয়বস্তুর নির্ভুলতা",
  "settings.feedbackForm.messageLabel": "আপনার মনের কথা আমাদের জানান...",
  "settings.feedbackForm.messagePlaceholder": "আপনার মনের কথা আমাদের জানান...",
  "settings.feedbackForm.emailLabel": "ইমেইল ঠিকানা (ঐচ্ছিক)",
  "settings.feedbackForm.emailPlaceholder": "scholar@example.ok",
  "settings.feedbackForm.sending": "পাঠানো হচ্ছে...",
  "settings.feedbackForm.send": "মতামত পাঠান",
  "settings.feedbackForm.note": "আমরা সাধারণত ৪৮ ঘণ্টার মধ্যে অনুসন্ধানের উত্তর দিই।",
  "settings.feedbackForm.statusSuccess": "ধন্যবাদ — আপনার মতামত আর্কাইভ টিমের কাছে পৌঁছে যাচ্ছে।",
  "settings.feedbackForm.error": "আপনার মতামত পাঠানো যায়নি।",
};
