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
  "marketing.learning.metaTitle": "শেখার পথ · অক্ষর",
  "marketing.learning.metaDescription":
    "প্রকাশিত শ্রেণি-ভিত্তিক সিলেবাস অনুসরণ করুন — ষষ্ঠ শ্রেণি থেকে এইচএসসি পর্যন্ত।",

  // Scholars directory (`app/scholars/page.tsx`).
  "marketing.scholars.metaTitle": "পণ্ডিত ও বিশেষজ্ঞ তালিকা · অক্ষর",
  "marketing.scholars.metaDescription":
    "অক্ষরে প্রকাশ করা যাচাইকৃত গবেষক ও সম্পাদকীয় ফেলোদের ঘুরে দেখুন।",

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
  "marketing.topics.metaTitle": "বিষয়সমূহ | অক্ষর",
  "marketing.topics.metaDescription": "ট্যাগ অনুযায়ী গবেষণা এবং বিভাগ অনুযায়ী সম্প্রদায় আলোচনা ব্রাউজ করুন।",

  // Tag browse (`app/tags/[tag]/page.tsx`).
  "marketing.tags.eyebrow": "গবেষণা বিষয়",
  "marketing.tags.lead": "এই বিষয়ের অধীনে প্রকাশিত গবেষণা, নতুনটি আগে।",
  "marketing.tags.backToTopics": "সব বিষয়ে ফিরে যান",
  "marketing.tags.empty": 'এখনো "{tag}" ট্যাগে কোনো প্রকাশিত গবেষণা নেই।',

  // The public landing (`app/(site)/[locale]/page.tsx`) — the cinematic archive landing screen.
  "marketing.landing.badge": "জ্ঞানের নতুন বর্ণমালা",
  "marketing.landing.heroTitleLead": "সর্বশেষ গবেষণা,",
  "marketing.landing.heroTitleAccent": "সহজ ইংরেজি ও বাংলায় ব্যাখ্যা।",
  "marketing.landing.heroPriceAnchor": "৳১৪৯ / মাস থেকে শুরু। যেকোনো সময় বাতিল করুন।",
  "marketing.landing.heroPrompt": "পড়তে প্রস্তুত? আপনার ফ্রি আর্কাইভ খুলতে ইমেইল দিন।",
  "marketing.landing.heroEmailPlaceholder": "ইমেইল ঠিকানা",
  "marketing.landing.heroGetStarted": "শুরু করুন",
  "marketing.landing.exploreLibrary": "লাইব্রেরি ঘুরে দেখুন",
  "marketing.landing.learnerDashboard": "শিক্ষার্থীর ড্যাশবোর্ড",
  "marketing.landing.scholarOs": "স্কলার OS",
  "marketing.landing.statEpisodes": "আর্কাইভাল পর্ব",
  "marketing.landing.statScholars": "যাচাইকৃত পণ্ডিত",
  "marketing.landing.statBilingualPair": "EN • বাংলা",
  "marketing.landing.statBilingual": "দ্বিভাষিক সংরক্ষণ",
  "marketing.landing.playPreviewAria": "নির্বাচিত আর্কাইভ প্রিভিউ চালান",
  "marketing.landing.featuredMonograph": "নির্বাচিত মোনোগ্রাফ",
  "marketing.landing.featuredFallbackTitle": "Learn Create Impact",
  "marketing.landing.featuredMeta": "{minutes} মিনিট সংক্ষিপ্ত বিবরণ • দ্বিভাষিক বাংলা ও ইংরেজি টীকা",
  "marketing.landing.trendingTitle": "এখন ট্রেন্ডিং",
  "marketing.landing.previewDialogAria": "{title} এর প্রিভিউ",
  "marketing.landing.previewWatch": "দেখুন",
  "marketing.landing.previewReadPaper": "গবেষণাপত্র পড়ুন",
  "marketing.landing.previewCloseAria": "প্রিভিউ বন্ধ করুন",
  "marketing.landing.previewPrevAria": "পূর্ববর্তী ট্রেন্ডিং মোনোগ্রাফ",
  "marketing.landing.previewNextAria": "পরবর্তী ট্রেন্ডিং মোনোগ্রাফ",
  "marketing.landing.ctaBandTitle": "আজই ফ্রি পড়া শুরু করুন",
  "marketing.landing.featuredEpisodes": "নির্বাচিত গবেষণা পর্ব",
  "marketing.landing.browseFullArchive": "সম্পূর্ণ আর্কাইভ ব্রাউজ করুন",
  "marketing.landing.emptyTitle": "আর্কাইভ প্রস্তুত করা হচ্ছে",
  "marketing.landing.emptyLead": "সম্পাদকীয় দল প্রথম মোনোগ্রাফগুলো প্রকাশ করছে। শীঘ্রই আবার দেখুন।",
  "marketing.landing.episodeLabel": "পর্ব {number}",
  "marketing.landing.cardMeta": "{tag} • {minutes} মি",
  "marketing.landing.tagFallback": "সাধারণ",
  "marketing.landing.ecosystemEyebrow": "একাডেমিক নিষ্ঠা ও ঐতিহ্য",
  "marketing.landing.ecosystemTitle": "নতুন বিজ্ঞান থেকে পুরোনো পাণ্ডুলিপি পর্যন্ত।",
  "marketing.landing.ecosystemLead":
    "অক্ষর নতুন বিজ্ঞান আর পুরোনো বাংলা লেখাকে এক জায়গায় আনে। প্রতিটি গবেষণা ইংরেজি ও বাংলায় পড়ুন, গবেষকের ব্যাখ্যা শুনুন, আর যে উদ্ধৃতি দরকার তা সংরক্ষণ করুন।",
  "marketing.landing.pullQuoteAttribution": "— অক্ষর সম্পাদকীয় বোর্ড, ঢাকা ও জুরিখ",
  "marketing.landing.meetScholars": "আমাদের পণ্ডিতদের সঙ্গে পরিচিত হন",
  "marketing.landing.joinScholar": "পণ্ডিত হিসেবে যোগ দিন",
  "marketing.landing.applyToTeach": "শেখানোর জন্য আবেদন করুন",
  "marketing.landing.partnershipsTitle": "প্রাতিষ্ঠানিক ও বিশ্ববিদ্যালয় অংশীদারিত্ব",
  "marketing.landing.partnershipsLead":
    "আপনার বিভাগ বা ল্যাবরেটরিকে ফেডারেটেড পাণ্ডুলিপি ইনডেক্সিং ও যাচাইকৃত ফেলোশিপ আসন দিয়ে সজ্জিত করুন।",
  "marketing.landing.talkToStrategist": "কৌশলীর সঙ্গে কথা বলুন",
  "marketing.landing.browseCatalog": "ক্যাটালগ ব্রাউজ করুন",
  "marketing.landing.reasonsTitle": "যোগ দেওয়ার আরও কারণ",
  "marketing.landing.reason1Title": "দ্বিভাষিক পাঠের জন্য তৈরি",
  "marketing.landing.reason1Body":
    "প্রতিটি মোনোগ্রাফ ইংরেজি ও বাংলায় পাশাপাশি পড়ুন, সিঙ্ক্রোনাইজড পণ্ডিত-টীকাসহ।",
  "marketing.landing.reason2Title": "যেকোনো জায়গায়, অফলাইনে পড়ুন",
  "marketing.landing.reason2Body":
    "PDF ও লসলেস পণ্ডিত-বর্ণনা ডাউনলোড করে আপনার গবেষণা প্রতিটি ডিভাইসে সঙ্গে রাখুন।",
  "marketing.landing.reason3Title": "যাচাইকৃত ফেলোদের কাছ থেকে শিখুন",
  "marketing.landing.reason3Body":
    "প্রতিটি পর্ব যাচাইকৃত গবেষক প্রস্তুত করেন, সরাসরি উদ্ধৃত করার মতো সূত্রসহ।",
  "marketing.landing.reason4Title": "ফ্রি শুরু করুন, পড়ার সঙ্গে বাড়ান",
  "marketing.landing.reason4Body":
    "সম্পূর্ণ পাবলিক আর্কাইভ বিনামূল্যে ব্রাউজ করুন। সম্পূর্ণ ডসিয়ার লাইব্রেরির জন্য আপগ্রেড করুন।",
  "marketing.landing.faqTitle": "প্রায়শই জিজ্ঞাসিত প্রশ্ন",
  "marketing.landing.faq1Question": "অক্ষর কী?",
  "marketing.landing.faq1Answer":
    "অক্ষর একটি দ্বিভাষিক গবেষণা আর্কাইভ, যা সর্বশেষ গবেষণা সহজ ইংরেজি ও বাংলায় ব্যাখ্যা করে, যাতে যে কেউ মূল গবেষণা পড়তে পারেন।",
  "marketing.landing.faq2Question": "অক্ষরের খরচ কত?",
  "marketing.landing.faq2Answer":
    "ব্রাউজিং ফ্রি। মোবাইল ৳১৪৯ / মাস থেকে শুরু, স্ট্যান্ডার্ড ৳২৯৯, আর প্রিমিয়াম ৳৫৪৯ — বার্ষিক প্ল্যানে ২৫% সাশ্রয়। যেকোনো সময় বাতিল করুন।",
  "marketing.landing.faq3Question": "অক্ষর কোথায় পড়তে পারব?",
  "marketing.landing.faq3Answer":
    "যেকোনো ডিভাইসে — ফোন, ট্যাবলেট বা ডেস্কটপ। একবার সাইন ইন করুন, আপনার লাইব্রেরি, নোট ও অগ্রগতি সব জায়গায় সঙ্গে থাকবে।",
  "marketing.landing.faq4Question": "কীভাবে বাতিল করব?",
  "marketing.landing.faq4Answer":
    "অ্যাকাউন্ট, তারপর মেম্বারশিপ খুলে এক ট্যাপে বাতিল করুন। আপনি যে সময়ের জন্য ইতিমধ্যে পরিশোধ করেছেন, সেই সময় শেষ পর্যন্ত অ্যাক্সেস থাকবে।",
  "marketing.landing.footerTagline": "— Learn Create Impact",
  "marketing.landing.footerWatch": "দেখুন",
  "marketing.landing.footerScholars": "পণ্ডিত",
  "marketing.landing.footerCommunity": "কমিউনিটি হাব",
  "marketing.landing.footerAppearance": "অ্যাপিয়ারেন্স",
  "marketing.landing.footerPrivacy": "গোপনীয়তা নীতি",
  "marketing.landing.footerTerms": "ব্যবহারের শর্তাবলি",
  "marketing.landing.footerRefund": "রিফান্ড ও বাতিল নীতি",
  "marketing.landing.institutionalDesk": "প্রাতিষ্ঠানিক ডেস্ক",
  "marketing.landing.closeDeskAria": "প্রাতিষ্ঠানিক ডেস্ক বন্ধ করুন",
  "marketing.landing.deskLead":
    "আপনার প্রাতিষ্ঠানিক ইমেইল শেয়ার করুন, একজন অক্ষর আর্কাইভাল কৌশলী একটি বিভাগীয় ব্রিফিং সমন্বয় করবেন।",
  "marketing.landing.deskPlaceholder": "chair@university.edu",
  "marketing.landing.requestBriefing": "ব্রিফিং অনুরোধ করুন",
  "marketing.landing.sending": "পাঠানো হচ্ছে…",
  "marketing.landing.briefingReceived": "প্রাতিষ্ঠানিক ব্রিফিং অনুরোধ পাওয়া গেছে। একজন কৌশলী যোগাযোগ করবেন।",
  "marketing.landing.briefingFailed": "ব্রিফিং অনুরোধ পাঠানো যায়নি।",
  "marketing.landing.metaTitle": "অক্ষর — দ্বিভাষিক গবেষণা আর্কাইভ",
  "marketing.landing.metaDescription":
    "অক্ষরে নির্বাচিত দ্বিভাষিক গবেষণা মোনোগ্রাফ, বাংলা বোধগম্যতা গাইড এবং যাচাইকৃত পণ্ডিতদের ঘুরে দেখুন।",

  // The signed-in learner desk (`app/(site)/[locale]/home`) — the personal research dashboard.
  "marketing.desk.metaTitle": "হোম · অক্ষর",
  "marketing.desk.metaDescription": "আপনার ব্যক্তিগতকৃত অক্ষর গবেষণা বোধগম্যতা ডেস্ক।",
  "marketing.desk.eyebrow": "ব্যক্তিগত গবেষণা ডেস্ক",
  "marketing.desk.welcome": "স্বাগতম, {name}",
  "marketing.desk.lead":
    "আপনার সংরক্ষিত মোনোগ্রাফ থেকে শুরু করুন, বাংলা গবেষণা গাইড ঘুরে দেখুন, বা আসন্ন জার্নাল ক্লাব সেশনে যোগ দিন।",
  "marketing.desk.exploreWatch": "দেখুন",
  "marketing.desk.scholarsDirectory": "পণ্ডিত তালিকা",
  "marketing.desk.openScholarOs": "স্কলার OS খুলুন",
  "marketing.desk.adminConsole": "অ্যাডমিন কনসোল",
  "marketing.desk.statSaved": "সংরক্ষিত",
  "marketing.desk.statArchive": "আর্কাইভ",
  "marketing.desk.statSessions": "সেশন",
  "marketing.desk.continueReading": "পড়া চালিয়ে যান",
  "marketing.desk.viewAllSaved": "সব সংরক্ষিত দেখুন →",
  "marketing.desk.continueWatching": "দেখা চালিয়ে যান",
  "marketing.desk.continueWatchingAll": "সব দেখুন →",
  "marketing.desk.becauseYouWatched": "আপনি {title} দেখেছিলেন বলে",
  "marketing.desk.resume": "পুনরায় শুরু করুন",
  "marketing.desk.latestTitle": "অক্ষরের সর্বশেষ",
  "marketing.desk.fullCatalog": "সম্পূর্ণ ক্যাটালগ →",
  "marketing.desk.latestEmpty": "এখনো কোনো প্রকাশিত গবেষণা মোনোগ্রাফ নেই।",
  "marketing.desk.sessionsTitle": "জার্নাল ক্লাব সেশন",
  "marketing.desk.sessionsAll": "সব",
  "marketing.desk.sessionsEmpty": "এখনো কোনো আসন্ন সেশন নির্ধারিত হয়নি।",
  "marketing.desk.going": "{count} জন যাচ্ছেন",
  "marketing.desk.threadsTitle": "জনপ্রিয় আলোচনা",
  "marketing.desk.threadsHub": "হাব",
  "marketing.desk.threadsEmpty": "এখনো কোনো আলোচনা শুরু হয়নি।",
  "marketing.desk.threadMeta": "{replies}টি উত্তর · {votes}টি ভোট",
};
