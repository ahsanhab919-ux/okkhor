import type { accountMessages } from "../en/account";

type AccountKey = keyof typeof accountMessages;

/** Bangla translations for the `account` area. Exhaustive over the English keys. */
export const accountMessagesBn: Record<AccountKey, string> = {
  "account.nav.ariaLabel": "অ্যাকাউন্ট বিভাগসমূহ",
  "account.nav.profile": "প্রোফাইল",
  "account.nav.plan": "প্ল্যান ও বিলিং",
  "account.nav.devices": "ডিভাইস",
  "account.nav.security": "নিরাপত্তা",
  "account.nav.notifications": "বিজ্ঞপ্তি",
  "account.nav.preferences": "পছন্দ",

  "account.menu.ariaLabel": "অ্যাকাউন্ট মেনু",
  "account.menu.profile": "প্রোফাইল",
  "account.menu.plan": "প্ল্যান ও বিলিং",
  "account.menu.devices": "ডিভাইস",
  "account.menu.security": "নিরাপত্তা",
  "account.menu.notifications": "বিজ্ঞপ্তি",
  "account.menu.preferences": "পছন্দ",
  "account.menu.signOut": "সাইন আউট",
  "account.menu.signingOut": "সাইন আউট হচ্ছে…",
  "account.menu.planFree": "ফ্রি",
  "account.menu.planMember": "সদস্য",

  "account.page.profile.title": "আপনার প্রোফাইল",
  "account.page.profile.lead": "আর্কাইভ ও কমিউনিটিতে আপনি যেভাবে দেখা যান।",
  "account.page.plan.title": "প্ল্যান ও বিলিং",
  "account.page.plan.lead": "আপনার সদস্যপদ, সীমা এবং আপগ্রেডের সুযোগ।",
  "account.page.devices.title": "অ্যাক্সেস ও ডিভাইস পরিচালনা",
  "account.page.devices.lead": "আপনার অ্যাকাউন্টে সাইন ইন করা ডিভাইস এবং আপনি কোথায় সক্রিয়।",
  "account.page.security.title": "নিরাপত্তা",
  "account.page.security.lead": "পাসওয়ার্ড পরিবর্তন করুন এবং সাইন ইন করা ডিভাইস পর্যালোচনা করুন।",
  "account.page.notifications.title": "বিজ্ঞপ্তি",
  "account.page.notifications.lead": "মডারেশন, প্রকাশনা ও সেশনের ফলাফল।",
  "account.page.preferences.title": "পছন্দ",
  "account.page.preferences.lead": "চেহারা, অভিগম্যতা ও ভাষা।",

  "account.devices.activeSessions": "সক্রিয় সেশন",
  "account.devices.started": "শুরু {date}",
  "account.devices.expires": "মেয়াদ শেষ {date}",
  "account.devices.lastSeen": "সর্বশেষ দেখা {date}",
  "account.devices.thisDevice": "এই ডিভাইস",
  "account.devices.signOut": "সাইন আউট",
  "account.devices.signedOut": "সেই সেশন সাইন আউট করা হয়েছে।",
  "account.devices.signOutFailed": "সেই সেশন সাইন আউট করা যায়নি।",
  "account.devices.empty": "অন্য কোনো ডিভাইস সাইন ইন করা নেই।",
};
