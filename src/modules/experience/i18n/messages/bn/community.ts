import type { communityMessages } from "../en/community";

type CommunityKey = keyof typeof communityMessages;

/** Bangla translations for the `community` area. Exhaustive over the English keys. */
export const communityMessagesBn: Record<CommunityKey, string> = {
  "community.hero.eyebrow": "আলোচনা",
  "community.hero.title": "সম্প্রদায় হাব",
  "community.hero.lead":
    "পণ্ডিতদের সঙ্গে যুক্ত হোন, ধারণাকে চ্যালেঞ্জ করুন, এবং দক্ষিণ এশীয় শিক্ষার্থীদের জন্য গবেষণাকে কীভাবে জীবন্ত পাঠক্রমে রূপান্তর করা উচিত তা নিয়ে বিতর্ক করুন।",
  "community.hero.startThread": "একটি থ্রেড শুরু করুন",

  "community.feed.popular": "জনপ্রিয় আলোচনা",
  "community.feed.saved": "সংরক্ষিত আলোচনা",
  "community.feed.savedAria": "সংরক্ষিত আলোচনা",
  "community.feed.sortAria": "আলোচনা সাজান",
  "community.feed.savedLink": "সংরক্ষিত",

  "community.count.threadOne": "{count}টি থ্রেড",
  "community.count.threadOther": "{count}টি থ্রেড",
  "community.count.replyOne": "{count}টি উত্তর",
  "community.count.replyOther": "{count}টি উত্তর",

  "community.sort.trending": "ট্রেন্ডিং",
  "community.sort.newest": "নতুনতম",
  "community.sort.top": "শীর্ষ",

  "community.list.empty": "এখনো কোনো আলোচনা নেই। প্রথম থ্রেডটি শুরু করুন।",
  "community.list.emptyTrending": "গত ৭ দিনে কোনো আলোচনা ট্রেন্ডিং নয়।",
  "community.list.emptySaved": "আপনি এখনো কোনো আলোচনা সংরক্ষণ করেননি।",

  "community.rail.recentComments": "সাম্প্রতিক মন্তব্য",
  "community.rail.aMember": "একজন সদস্য",
  "community.rail.commentIn": "—",
  "community.rail.knowledgeDomains": "জ্ঞানের ক্ষেত্র",
  "community.rail.ctaEyebrow": "এলিট অবদানকারী কর্মসূচি",
  "community.rail.ctaTitle": "আপনার গবেষণা আর্কাইভে নিয়ে আসুন।",
  "community.rail.ctaBody":
    "যাচাইকৃত পণ্ডিতেরা সারসংক্ষেপ প্রকাশ করেন, জমা দেওয়া সামগ্রী পর্যালোচনা করেন এবং দক্ষিণ এশিয়ার শিক্ষার্থীদের কাছে পৌঁছানো পাঠক্রম গড়ে তোলেন।",
  "community.rail.applyNow": "এখনই আবেদন করুন",

  "community.card.hidden": "লুকানো",
  "community.card.locked": "লক করা",
  "community.card.postedBy": "পোস্ট করেছেন",
  "community.card.justNow": "এইমাত্র",
  "community.card.minutesAgo": "{count} মিনিট আগে",
  "community.card.hoursAgo": "{count} ঘণ্টা আগে",
  "community.card.daysAgo": "{count} দিন আগে",

  "community.save.save": "সংরক্ষণ",
  "community.save.saved": "সংরক্ষিত",
  "community.save.signIn": "সংরক্ষণ করতে সাইন ইন করুন",
  "community.save.error": "আপনার সংরক্ষণ নথিভুক্ত করা যায়নি।",

  "community.vote.upvote": "আপ-ভোট",
  "community.vote.downvote": "ডাউন-ভোট",
  "community.vote.signIn": "ভোট দিতে সাইন ইন করুন",
  "community.vote.error": "আপনার ভোট নথিভুক্ত করা যায়নি।",

  "community.thread.started": "{date} তারিখে শুরু",
  "community.thread.lockedNotice": "এই থ্রেডটি লক করা হয়েছে। নতুন উত্তর বন্ধ।",
  "community.thread.repliesTitle": "উত্তরসমূহ",
  "community.thread.noReplies": "এখনো কোনো উত্তর নেই। সবার আগে উত্তর দিন।",
  "community.back": "সম্প্রদায়ে ফিরে যান",

  "community.reply.title": "একটি উত্তর যোগ করুন",
  "community.reply.lead": "আলোচনাটি গঠনমূলক ও বিষয়সংগত রাখুন।",
  "community.reply.label": "উত্তর",
  "community.reply.posting": "পোস্ট হচ্ছে...",
  "community.reply.post": "উত্তর পোস্ট করুন",
  "community.reply.signIn": "উত্তর দিতে সাইন ইন করুন",
  "community.reply.error": "উত্তর পোস্ট করা যায়নি।",

  "community.new.title": "নতুন আলোচনা শুরু করুন",
  "community.new.lead": "অক্ষরে আপনার অন্তর্দৃষ্টি যোগ করুন।",

  "community.gate.newThread.eyebrow": "শুধু সদস্যদের জন্য",
  "community.gate.newThread.title": "থ্রেড শুরু করতে সাইন ইন করুন",
  "community.gate.newThread.lead":
    "নতুন আলোচনা শুরু করে অক্ষর সম্প্রদায়ের সঙ্গে ভাগ করে নিতে সাইন ইন করুন।",

  "community.form.title": "শিরোনাম",
  "community.form.titlePlaceholder": "যেমন: ব্রোঞ্জ যুগের পতন নিয়ে নতুন ভাবনা...",
  "community.form.category": "বিভাগ",
  "community.form.categoryAria": "বিভাগ",
  "community.form.suggestedAria": "প্রস্তাবিত বিভাগ",
  "community.form.categoryPlaceholder": "অথবা নিজের ক্ষেত্রের নাম দিন",
  "community.form.body": "মূল অংশ",
  "community.form.bodyPlaceholder": "এখানে আপনার ভাবনা বিস্তারিত লিখুন। থ্রেড সাধারণ টেক্সট।",
  "community.form.cancel": "বাতিল",
  "community.form.posting": "পোস্ট হচ্ছে...",
  "community.form.post": "থ্রেড পোস্ট করুন",
  "community.form.error": "থ্রেড তৈরি করা যায়নি।",

  "community.report.report": "রিপোর্ট",
  "community.report.reason": "কারণ",
  "community.report.detail": "বিস্তারিত (ঐচ্ছিক)",
  "community.report.submit": "রিপোর্ট জমা দিন",
  "community.report.cancel": "বাতিল",
  "community.report.confirmed": "রিপোর্ট করা হয়েছে। ধন্যবাদ — একজন মডারেটর এটি পর্যালোচনা করবেন।",
  "community.report.error": "রিপোর্ট জমা দেওয়া যায়নি।",
  "community.report.reason.spam": "স্প্যাম",
  "community.report.reason.harassment": "হয়রানি",
  "community.report.reason.misinformation": "ভুল তথ্য",
  "community.report.reason.offTopic": "বিষয়বহির্ভূত",
  "community.report.reason.other": "অন্যান্য",

  "community.triage.note": "সমাধান নোট (ঐচ্ছিক)",
  "community.triage.resolve": "সমাধান করুন",
  "community.triage.dismiss": "খারিজ করুন",
  "community.triage.error": "রিপোর্ট বন্ধ করা যায়নি।",

  "community.moderation.title": "মডারেশন",
  "community.moderation.hidden": "সদস্যদের কাছ থেকে লুকানো।",
  "community.moderation.visible": "সদস্যদের কাছে দৃশ্যমান।",
  "community.moderation.note": "মডারেশন নোট (ঐচ্ছিক)",
  "community.moderation.restore": "পুনরুদ্ধার করুন",
  "community.moderation.hide": "লুকান",
  "community.moderation.unlock": "আনলক করুন",
  "community.moderation.lock": "লক করুন",
  "community.moderation.error": "মডারেশন ক্রিয়া সংরক্ষণ করা যায়নি।",

  "community.category.pill": "বিভাগ",
  "community.category.lead":
    "এই বিভাগে নথিভুক্ত থ্রেড, নতুনটি আগে। লুকানো আলোচনা এখানে কখনো দেখানো হয় না।",
  "community.category.back": "সব বিষয়ে ফিরে যান",
  "community.category.empty": '"{category}" বিভাগে এখনো কোনো দৃশ্যমান আলোচনা নেই।',
};
