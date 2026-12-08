import type { contentMessages } from "../en/content";

type ContentKey = keyof typeof contentMessages;

/** Bangla translations for the `content` area. Exhaustive over the English keys. */
export const contentMessagesBn: Record<ContentKey, string> = {
  // app/content — the public archive index.
  "content.hero.eyebrow": "আবিষ্কার ইঞ্জিন",
  "content.hero.title": "জ্ঞানের",
  "content.hero.titleAccent": "বাস্তুতন্ত্র।",
  "content.hero.lead":
    "প্রতিটি সামগ্রীতে থাকে একটি মূলভাষার সারাংশ ও একটি বাংলা সারসংক্ষেপ, তাই অনুবাদ-সহায়ক ছাড়াই গবেষণা বোধগম্য হয়ে ওঠে।",
  "content.hero.sort": "সাজান: সর্বশেষ",
  "content.filters.aria": "ট্যাগ অনুযায়ী গবেষণা ফিল্টার করুন",
  "content.filters.all": "সব গবেষণা",
  "content.showing.one": "{count}টি গবেষণা সামগ্রী দেখানো হচ্ছে",
  "content.showing.other": "{count}টি গবেষণা সামগ্রী দেখানো হচ্ছে",
  "content.loadMore": "আরও আর্কাইভ লোড করুন",
  "content.footer.privacy": "গোপনীয়তা নীতি",
  "content.footer.terms": "পরিষেবার শর্তাবলী",
  "content.footer.ethics": "গবেষণা নৈতিকতা",
  "content.footer.support": "পণ্ডিত সহায়তা",
  "content.footer.copyright": "© 2024 অক্ষর। Learn Create Impact। সর্বস্বত্ব সংরক্ষিত।",

  // Shared content-views copy (the archive grid and the item detail).
  "content.categoryFallback": "গবেষণা",
  "content.new": "নতুন",
  "content.unpublished": "অপ্রকাশিত",
  "content.readAria": "{title}-এর সারসংক্ষেপ পড়ুন",
  "content.readSummary": "সারসংক্ষেপ পড়ুন",
  "content.openInStudio": "স্টুডিওতে খুলুন",
  "content.empty": "এখনো কোনো প্রকাশিত গবেষণা সামগ্রী পাওয়া যায়নি।",

  "content.detail.readTime": "{minutes} মিনিটে পাঠ",
  "content.detail.published": "প্রকাশিত {date}",
  "content.detail.viewSource": "মূল উৎস দেখুন",
  "content.detail.overview": "গবেষণা পর্যালোচনা",
  "content.detail.abstract": "মূল সারাংশ",
  "content.detail.expertContext": "বিশেষজ্ঞ প্রেক্ষাপট",
  "content.detail.viewProfile": "সম্পূর্ণ প্রোফাইল দেখুন",
  "content.detail.related": "আপনার দিগন্ত প্রসারিত করুন",

  // app/content/[id] — the item detail page and its author role labels.
  "content.role.member": "সদস্য",
  "content.role.scholar": "পণ্ডিত",
  "content.role.admin": "প্রশাসক",
  "content.role.super_admin": "সুপার অ্যাডমিন",
  "content.backToArchive": "আর্কাইভে ফিরে যান",

  // app/content/[id]/not-found.
  "content.notFound.eyebrow": "পাওয়া যায়নি",
  "content.notFound.title": "এই গবেষণা সামগ্রীটি অনুপলব্ধ",
  "content.notFound.lead": "এটি সরিয়ে ফেলা হতে পারে, অথবা এখনো প্রকাশিত হয়নি।",

  // item-editor-form.tsx.
  "content.editor.error": "গবেষণা সামগ্রীটি সংরক্ষণ করা যায়নি।",
  "content.editor.lockedTitle": "এই সামগ্রীটি লক করা আছে",
  "content.editor.lockedLead":
    "{status} অবস্থার একটি সামগ্রী পর্যালোচনা দলের কাছে থাকাকালীন সম্পাদনা করা যায় না। পরিবর্তন অনুরোধ করা হলে এটি আবার সম্পাদনযোগ্য হয়।",
  "content.editor.reviewNote": "পর্যালোচনা নোট: {note}",
  "content.editor.backToStudio": "স্টুডিওতে ফিরে যান",
  "content.editor.headingEdit": "গবেষণা সামগ্রী সম্পাদনা করুন",
  "content.editor.headingNew": "নতুন গবেষণা সামগ্রী",
  "content.editor.lead": "পর্যালোচনা দলে জমা দেওয়ার আগে খসড়াগুলো ব্যক্তিগত থাকে।",
  "content.editor.title": "শিরোনাম",
  "content.editor.sourceLanguage": "মূল ভাষা",
  "content.editor.status": "অবস্থা",
  "content.editor.optionDraft": "খসড়া",
  "content.editor.optionSubmitted": "পর্যালোচনার জন্য জমা দিন",
  "content.editor.tags": "ট্যাগ (কমা দিয়ে আলাদা করা)",
  "content.editor.sourceUrl": "মূল URL",
  "content.editor.abstract": "সারাংশ",
  "content.editor.summaryBn": "বাংলা সারসংক্ষেপ (খালি রাখলে জমা দেওয়ার সময় স্বয়ংক্রিয়ভাবে তৈরি হবে)",
  "content.editor.saving": "সংরক্ষণ হচ্ছে...",
  "content.editor.saveChanges": "পরিবর্তন সংরক্ষণ করুন",
  "content.editor.create": "সামগ্রী তৈরি করুন",
  "content.editor.previewTitle": "AI ইংরেজি সারসংক্ষেপ (প্রাকদর্শন, সংরক্ষিত নয়)",
  "content.editor.previewLead": "জমা দেওয়া সামগ্রীর সাথে বাংলা সারসংক্ষেপটি তৈরি ও সংরক্ষণ করা হয়েছে।",
  "content.editor.continueToStudio": "স্টুডিওতে চালিয়ে যান",

  // content-review.tsx — the reviewer decision island.
  "content.review.error": "সিদ্ধান্তটি সংরক্ষণ করা যায়নি।",
  "content.review.decided": "এই জমাটি ইতিমধ্যে নিষ্পত্তি করা হয়েছে।",
  "content.review.noteLabel": "পর্যালোচনা নোট (পরিবর্তন অনুরোধে লেখকের সাথে শেয়ার করা হয়)",
  "content.review.start": "পর্যালোচনা শুরু করুন",
  "content.review.requestChanges": "পরিবর্তন অনুরোধ করুন",
  "content.review.publish": "প্রকাশ করুন",
  "content.review.saving": "সংরক্ষণ হচ্ছে...",

  // app/search — the discovery page and its form/results islands.
  "search.hero.title": "গভীর আর্কাইভ অনুসন্ধান",
  "search.hero.lead": "অক্ষরের ভান্ডারজুড়ে প্রকাশিত গবেষণা ও সম্প্রদায়ের আলোচনা খুঁজুন।",
  "search.form.heading": "ভান্ডারে অনুসন্ধান করুন",
  "search.form.lead":
    "প্রকাশিত গবেষণা ও সম্প্রদায়ের আলোচনা খুঁজুন, তারপর ধরন, ট্যাগ বা লেখক দিয়ে সংকুচিত করুন।",
  "search.form.queryLabel": "অনুসন্ধান",
  "search.form.placeholder": "গভীরভাবে পাণ্ডুলিপি, ধ্বনিতত্ত্ব বা যুগ খুঁজুন…",
  "search.form.kindLabel": "ধরন",
  "search.form.kindAll": "গবেষণা ও সম্প্রদায়",
  "search.form.kindResearch": "শুধু গবেষণা",
  "search.form.kindThread": "শুধু সম্প্রদায়",
  "search.form.sortLabel": "সাজান",
  "search.form.sortRelevance": "সবচেয়ে প্রাসঙ্গিক",
  "search.form.sortNewest": "নতুন আগে",
  "search.form.tagLabel": "গবেষণা ট্যাগ",
  "search.form.categoryLabel": "থ্রেড বিভাগ",
  "search.form.authorLabel": "লেখক",
  "search.form.anyAuthor": "যেকোনো লেখক",
  "search.form.submit": "অনুসন্ধান",
  "search.results.title": "ফলাফল",
  "search.results.matchOne": "{count}টি মিল",
  "search.results.matchOther": "{count}টি মিল",
  "search.results.query": "“{query}”-এর জন্য",
  "search.results.empty": "আপনার অনুসন্ধানের সাথে কোনো ফলাফল মেলেনি।",
  "search.results.researchBadge": "গবেষণা",
  "search.results.communityBadge": "সম্প্রদায়",
  "search.results.byline": "{name} কর্তৃক",
  "search.results.prompt": "প্রকাশিত গবেষণা ও সম্প্রদায়ের আলোচনা অনুসন্ধান করতে একটি প্রশ্ন লিখুন।",
  "search.unknownAuthor": "অজানা লেখক",
};
