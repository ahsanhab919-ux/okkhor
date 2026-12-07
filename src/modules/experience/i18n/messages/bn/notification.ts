import type { NotificationKey } from "../en/notification";

/** Bangla translations for the `notification` area. Exhaustive over the English keys. */
export const notificationMessagesBn: Record<NotificationKey, string> = {
  // content_hidden — community/thread moderation.
  "notification.content_hidden.title": "আপনার থ্রেড লুকানো হয়েছে",
  "notification.content_hidden.body":
    "একজন অ্যাডমিনিস্ট্রেটর সম্প্রদায়ে আপনার থ্রেড লুকিয়ে দিয়েছেন। পুনরায় পোস্ট করার আগে সম্প্রদায়ের নীতিমালা দেখে নিন।",

  // report_resolved / report_dismissed — report outcomes.
  "notification.report_resolved.title": "আপনার রিপোর্ট নিষ্পত্তি হয়েছে",
  "notification.report_resolved.body":
    "চিহ্নিত করার জন্য ধন্যবাদ। একজন অ্যাডমিনিস্ট্রেটর আপনার রিপোর্ট পর্যালোচনা করে ব্যবস্থা নিয়েছেন।",
  "notification.report_dismissed.title": "আপনার রিপোর্ট খারিজ হয়েছে",
  "notification.report_dismissed.body":
    "চিহ্নিত করার জন্য ধন্যবাদ। একজন অ্যাডমিনিস্ট্রেটর আপনার রিপোর্ট পর্যালোচনা করে দেখেছেন কোনো ব্যবস্থার প্রয়োজন নেই।",

  // reply_posted — a new reply on a thread you are part of.
  "notification.reply_posted.title": "আপনি যে আলোচনার অংশ সেখানে নতুন উত্তর এসেছে",
  "notification.reply_posted.body":
    "আপনি যে সম্প্রদায় থ্রেডের অংশ সেখানে কেউ উত্তর দিয়েছেন। হালনাগাদ দেখতে এটি খুলুন।",

  // content_approved / content_changes_requested — review outcomes.
  "notification.content_approved.title": "আপনার জমা প্রকাশিত হয়েছে",
  "notification.content_approved.body":
    "একজন সম্পাদক আপনার গবেষণা জমা অনুমোদন ও প্রকাশ করেছেন। এটি এখন প্রকাশ্য আর্কাইভে দেখা যাচ্ছে।",
  "notification.content_changes_requested.title": "আপনার জমায় পরিবর্তন চাওয়া হয়েছে",
  "notification.content_changes_requested.body":
    "একজন পর্যালোচক আপনার গবেষণা জমায় পরিবর্তন চেয়েছেন। সংশোধন করে পুনরায় জমা দিতে এটি স্টুডিওতে খুলুন।",

  // verification_approved / verification_rejected — scholar decisions.
  "notification.verification_approved.title": "আপনার পণ্ডিত যাচাই অনুমোদিত হয়েছে",
  "notification.verification_approved.body":
    "একজন অ্যাডমিনিস্ট্রেটর আপনার পণ্ডিত যাচাই অনুমোদন করেছেন। আপনার প্রোফাইলে এখন পণ্ডিত ব্যাজ দেখা যাচ্ছে।",
  "notification.verification_rejected.title": "আপনার পণ্ডিত যাচাই প্রত্যাখ্যাত হয়েছে",
  "notification.verification_rejected.body":
    "একজন অ্যাডমিনিস্ট্রেটর আপনার পণ্ডিত যাচাই পর্যালোচনা করে অনুমোদন করেননি। আপনি আবেদন হালনাগাদ করে পুনরায় জমা দিতে পারেন।",

  // session_confirmed — a member's own RSVP.
  "notification.session_confirmed.title": "আপনি নিবন্ধিত হয়েছেন",
  "notification.session_confirmed.body":
    "আপনার RSVP নিশ্চিত হয়েছে। সময় ও যোগদানের বিবরণ দেখতে সেশনটি খুলুন।",

  // session_updated / session_cancelled — session changes; title/instant ride in as params.
  "notification.session_updated.title": "একটি জার্নাল-ক্লাব সেশনের সময় পরিবর্তন হয়েছে",
  "notification.session_updated.body": '"{title}" সেশনটি এখন {scheduledAt}-এ নির্ধারিত হয়েছে।',
  "notification.session_cancelled.title": "একটি জার্নাল-ক্লাব সেশন বাতিল হয়েছে",
  "notification.session_cancelled.body": '"{title}" সেশনটি আয়োজক বাতিল করেছেন।',

  // weekly_roundup — the weekly digest; the real counts ride in as params.
  "notification.weekly_roundup.title": "আপনার সাপ্তাহিক রাউন্ডআপ",
  "notification.weekly_roundup.body":
    "এই সপ্তাহে {published}টি নতুন সামগ্রী, {community}টি সম্প্রদায় পোস্ট, এবং {sessions}টি সেশন।",

  // security_new_device / security_password_changed / security_reset_requested — account security.
  "notification.security_new_device.title": "আপনার অ্যাকাউন্টে নতুন সাইন-ইন",
  "notification.security_new_device.body":
    "আপনার অ্যাকাউন্টে একটি নতুন ডিভাইস ({deviceName}) থেকে প্রবেশ করা হয়েছে। এটি আপনি হয়ে থাকলে কোনো পদক্ষেপের প্রয়োজন নেই; নাহলে এখনই পাসওয়ার্ড পরিবর্তন করুন।",
  "notification.security_password_changed.title": "আপনার পাসওয়ার্ড পরিবর্তিত হয়েছে",
  "notification.security_password_changed.body":
    "আপনার Okkhor পাসওয়ার্ড পরিবর্তন করা হয়েছে এবং আপনার অন্য সেশনগুলো সাইন আউট করা হয়েছে। এটি আপনি না করে থাকলে এখনই পাসওয়ার্ড রিসেট করুন।",
  "notification.security_reset_requested.title": "পাসওয়ার্ড রিসেটের অনুরোধ",
  "notification.security_reset_requested.body":
    "আপনার অ্যাকাউন্টের জন্য পাসওয়ার্ড রিসেটের অনুরোধ করা হয়েছে। এটি আপনি না করে থাকলে এই বার্তাটি উপেক্ষা করতে পারেন।",

  // membership_activated / membership_expiring — membership lifecycle.
  "notification.membership_activated.title": "আপনার সদস্যপদ সক্রিয় হয়েছে",
  "notification.membership_activated.body":
    "আপনার {planLabel} সদস্যপদ এখন সক্রিয়। সম্পূর্ণ আর্কাইভ উপভোগ করুন।",
  "notification.membership_expiring.title": "আপনার সদস্যপদ শীঘ্রই শেষ হবে",
  "notification.membership_expiring.body":
    "আপনার আর্কাইভ অ্যাক্সেস {accessEndsAt}-এ শেষ হবে। নিরবচ্ছিন্নভাবে দেখতে নবায়ন করুন।",
};
