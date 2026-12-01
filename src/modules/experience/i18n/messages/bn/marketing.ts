import type { marketingMessages } from "../en/marketing";

type MarketingKey = keyof typeof marketingMessages;

/** Bangla translations for the `marketing` area. Exhaustive over the English keys. */
export const marketingMessagesBn: Record<MarketingKey, string> = {
  // Home (`app/page.tsx`).
  "marketing.home.featuredBadge": "নির্বাচিত গবেষণা",
  "marketing.home.heroTitleLead": "বিশ্বের সেরা গবেষণা,",
  "marketing.home.heroTitleAccent": "বাংলায় সরলীকৃত।",
  "marketing.home.heroLead":
    "একটি প্রিমিয়াম মার্কেটপ্লেস, যেখানে পণ্ডিতেরা জ্ঞান থেকে আয় করেন আর শিক্ষার্থীরা উচ্চ-আস্থা ও সহজ গল্পের মাধ্যমে ভবিষ্যৎ রপ্ত করে।",
  "marketing.home.exploreArchive": "আর্কাইভ ঘুরে দেখুন",
  "marketing.home.signInWithPhone": "ফোন দিয়ে সাইন ইন করুন",
  "marketing.home.curatedEyebrow": "নির্বাচিত কনটেন্ট",
  "marketing.home.curatedTitle": "জ্ঞানের নেটফ্লিক্স",
  "marketing.home.curatedLead":
    "উচ্চ-উৎপাদনমানের গবেষণা ডকুমেন্টারি ও গভীর আলোচনা, দক্ষিণ এশিয়ার শিক্ষার্থীদের জন্য একটানা দেখার মতো পর্বে সাজানো।",
  "marketing.home.researchBadge": "গবেষণা",
  "marketing.home.browseArchive": "সম্পূর্ণ আর্কাইভ দেখুন",
  "marketing.home.discourseEyebrow": "পাণ্ডিত্যপূর্ণ আলোচনা",
  "marketing.home.discourseTitle": "আলোচনা, বিতর্ক ও নির্দেশিত গবেষণার জন্য সম্প্রদায় হাব।",
  "marketing.home.discourseLead":
    "শিক্ষার্থীদের বিশ্বমানের গবেষকদের সঙ্গে যুক্ত করুন, নিষ্ক্রিয় দর্শন থেকে সক্রিয় অনুসন্ধানে যান, এবং অংশগ্রহণমূলক জ্ঞানের পৃষ্ঠতলের মাধ্যমে দৃশ্যমান আস্থা গড়ুন।",
  "marketing.home.trendingTitle": "জনপ্রিয় আলোচনা",
  "marketing.home.trendingBody": "ঐতিহাসিক পদ্ধতি, এআই সাক্ষরতা এবং আঞ্চলিক আর্কাইভ নিয়ে বিতর্ক।",
  "marketing.home.notesTitle": "পণ্ডিতের নোট",
  "marketing.home.notesBody": "সুসংগঠিত উত্তর, টীকাযুক্ত প্রমাণ এবং পরবর্তী পাঠের প্রেরণা।",
  "marketing.home.growthEyebrow": "পণ্ডিতের বিকাশ",
  "marketing.home.growthTitle": "অন্যদের জন্য পথ আলোকিত করতে প্রস্তুত?",
  "marketing.home.growthLead":
    "যাচাইকৃত পণ্ডিত হিসেবে অক্ষরে যোগ দিন, প্রিমিয়াম গবেষণা ব্যাখ্যায় অবদান রাখুন এবং বাংলা-প্রথম শিক্ষার পরবর্তী প্রজন্মকে পথ দেখান।",
  "marketing.home.startJourney": "আপনার যাত্রা শুরু করুন",
  "marketing.home.talkToStrategist": "কৌশলীর সঙ্গে কথা বলুন",
  "marketing.home.footerPrivacy": "গোপনীয়তা নীতি",
  "marketing.home.footerTerms": "পরিষেবার শর্তাবলি",
  "marketing.home.footerEthics": "গবেষণা নীতি",
  "marketing.home.footerSupport": "পণ্ডিত সহায়তা",
  "marketing.home.copyright": "© ২০২৪ অক্ষর। Learn Create Impact। সর্বস্বত্ব সংরক্ষিত।",

  // Learning path (`app/learning/page.tsx`).
  "marketing.learning.eyebrow": "শেখার পথ",
  "marketing.learning.title": "শেখার পথ",
  "marketing.learning.lead":
    "প্রকাশিত সিলেবাস, শ্রেণি অনুযায়ী — ষষ্ঠ শ্রেণি থেকে এইচএসসি পর্যন্ত। এখানকার প্রতিটি ইউনিট আর্কাইভ দল বাছাই করে প্রকাশ করেছে।",
  "marketing.learning.publishedUnits": "প্রকাশিত ইউনিট",
  "marketing.learning.filterAria": "শ্রেণি অনুযায়ী শেখার পথ ফিল্টার করুন",
  "marketing.learning.allLevels": "সব শ্রেণি",
  "marketing.learning.empty": "এখনো কোনো প্রকাশিত ইউনিট নেই।",

  // Topics (`app/topics/page.tsx`).
  "marketing.topics.eyebrow": "আবিষ্কার",
  "marketing.topics.title": "বিষয়সমূহ",
  "marketing.topics.lead":
    "আর্কাইভের প্রতিটি গবেষণা ট্যাগ, তার অধীনে থাকা প্রকাশিত আইটেমের সংখ্যাসহ। যেকোনো বিষয় বেছে নিয়ে সেটি সম্পর্কে সবকিছু পড়ুন।",
  "marketing.topics.empty": "এখনো কোনো গবেষণা বিষয় নেই।",
  "marketing.topics.communityEyebrow": "সম্প্রদায়",
  "marketing.topics.categoriesTitle": "বিভাগসমূহ",
  "marketing.topics.categoriesEmpty": "এখনো কোনো সম্প্রদায় বিভাগ নেই।",
  "marketing.topics.itemCount": "{count}টি আইটেম",
  "marketing.topics.itemsCount": "{count}টি আইটেম",
  "marketing.topics.threadCount": "{count}টি থ্রেড",
  "marketing.topics.threadsCount": "{count}টি থ্রেড",
  "marketing.topics.signIn": "সাইন ইন করুন",
  "marketing.topics.signInSuffix": "সম্প্রদায়ের বিভাগগুলো ব্রাউজ করতে।",

  // Tag browse (`app/tags/[tag]/page.tsx`).
  "marketing.tags.eyebrow": "গবেষণা বিষয়",
  "marketing.tags.lead": "এই বিষয়ের অধীনে প্রকাশিত গবেষণা, নতুনটি আগে।",
  "marketing.tags.backToTopics": "সব বিষয়ে ফিরে যান",
  "marketing.tags.empty": 'এখনো "{tag}" ট্যাগে কোনো প্রকাশিত গবেষণা নেই।',
};
