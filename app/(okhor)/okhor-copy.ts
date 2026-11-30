import type { Locale } from "@/src/modules/experience/i18n/locale";
import type { LocaleSwitchLabels } from "@/src/modules/experience/ui/locale-switch";

export type ConsumerShellLabels = {
  brand: string;
  nav: Record<string, string>;
  searchPlaceholder: string;
  scholarOs: string;
  admin: string;
  signIn: string;
  localeSwitch: LocaleSwitchLabels;
};

export type GuestHeroLabels = {
  eyebrow: string;
  headingStart: string;
  headingAccent: string;
  description: string;
  getStarted: string;
  exploreArchive: string;
  meetScholars: string;
  statBilingualLabel: string;
  statCuratedTitle: string;
  statCuratedLabel: string;
  statOpenAccess: string;
  statPublishedSuffix: string;
  statArchiveLabel: string;
  cardBadge: string;
  cardTitle: string;
  cardSubtitle: string;
};

export type AdminShellLabels = {
  brandTitle: string;
  brandSubtitle: string;
  liveBadge: string;
  legacyAdmin: string;
  roleBadge: string;
  scholarOs: string;
  masterArchive: string;
  nav: Record<string, string>;
  gateBadge: string;
  gateTitle: string;
  gateDescription: string;
  gateCta: string;
  localeSwitch: LocaleSwitchLabels;
};

const LOCALE_SWITCH_LABELS: Record<Locale, LocaleSwitchLabels> = {
  en: { label: "Language", en: "EN", bn: "বাংলা" },
  bn: { label: "ভাষা", en: "EN", bn: "বাংলা" },
};

export function getConsumerShellLabels(locale: Locale): ConsumerShellLabels {
  if (locale === "bn") {
    return {
      brand: "অক্ষর",
      nav: {
        "/home": "হোম",
        "/archive": "মাস্টার আর্কাইভ",
        "/scholars": "গবেষকবৃন্দ",
        "/community": "কমিউনিটি",
        "/sessions": "সেশন",
        "/library": "লাইব্রেরি",
      },
      searchPlaceholder: "আর্কাইভ খুঁজুন…",
      scholarOs: "স্কলার ওএস",
      admin: "অ্যাডমিন",
      signIn: "সাইন ইন",
      localeSwitch: LOCALE_SWITCH_LABELS.bn,
    };
  }

  return {
    brand: "Okkhor",
    nav: {
      "/home": "Home",
      "/archive": "Master Archive",
      "/scholars": "Scholars",
      "/community": "Community",
      "/sessions": "Sessions",
      "/library": "Library",
    },
    searchPlaceholder: "Search archive…",
    scholarOs: "Scholar OS",
    admin: "Admin",
    signIn: "Sign In",
    localeSwitch: LOCALE_SWITCH_LABELS.en,
  };
}

export function getGuestHeroLabels(locale: Locale): GuestHeroLabels {
  if (locale === "bn") {
    return {
      eyebrow: "আলোকিত গবেষণা আর্কাইভ",
      headingStart: "গভীর গবেষণার সাথে",
      headingAccent: "জীবন্ত জিজ্ঞাসার মিলন",
      description:
        "যাচাইকৃত গবেষকদের পিয়ার-কিউরেটেড মনোগ্রাফ, বাংলা বোধগম্যতা নির্দেশিকা এবং আধুনিক ডিজিটাল গবেষণা আর্কাইভ অন্বেষণ করুন।",
      getStarted: "শুরু করুন",
      exploreArchive: "আর্কাইভ দেখুন",
      meetScholars: "যাচাইকৃত গবেষকবৃন্দ",
      statBilingualLabel: "দ্বিভাষিক সংরক্ষণ",
      statCuratedTitle: "পিয়ার-কিউরেটেড",
      statCuratedLabel: "যাচাইকৃত গবেষক পর্যালোচনা",
      statOpenAccess: "উন্মুক্ত প্রবেশাধিকার",
      statPublishedSuffix: "প্রকাশিত",
      statArchiveLabel: "জীবন্ত গবেষণা আর্কাইভ",
      cardBadge: "আলোকিত সংস্করণ",
      cardTitle: "আধুনিক বিজ্ঞান থেকে প্রাচীন বাংলা পুঁথি",
      cardSubtitle: "সমন্বিত ইংরেজি সারসংক্ষেপ, বাংলা নির্দেশিকা ও BibTeX সাইটেশন",
    };
  }

  return {
    eyebrow: "The Illuminated Research Archive",
    headingStart: "Where Scholarly Depth Meets",
    headingAccent: "Living Inquiry",
    description:
      "Explore peer-curated research monographs, Bangla comprehension guides, and verified scholar fellowships crafted for researchers, educators, and lifelong learners.",
    getStarted: "Get Started",
    exploreArchive: "Explore Archive",
    meetScholars: "Meet Verified Scholars",
    statBilingualLabel: "Bilingual Preservation",
    statCuratedTitle: "Peer-Curated",
    statCuratedLabel: "Verified Scholar Review",
    statOpenAccess: "Open Access",
    statPublishedSuffix: "Published",
    statArchiveLabel: "Living Research Archive",
    cardBadge: "Illuminated Edition",
    cardTitle: "From Frontier Science to Bengali Vellum",
    cardSubtitle: "Synchronized English abstracts, Bangla comprehension guides & BibTeX citations",
  };
}

export function getAdminShellLabels(locale: Locale): AdminShellLabels {
  if (locale === "bn") {
    return {
      brandTitle: "অক্ষর অ্যাডমিন",
      brandSubtitle: "গভর্নেন্স কনসোল",
      liveBadge: "লাইভ প্রোডাকশন গভর্নেন্স",
      legacyAdmin: "লিগ্যাসি অ্যাডমিন",
      roleBadge: "অ্যাডমিনিস্ট্রেটর",
      scholarOs: "স্কলার ওএস",
      masterArchive: "মাস্টার আর্কাইভ",
      nav: {
        "/admin-console": "সারসংক্ষেপ",
        "/admin-console/users": "সদস্য ও ভূমিকা",
        "/admin-console/scholars": "গবেষক যাচাই",
        "/admin-console/content": "কনটেন্ট পর্যালোচনা",
        "/admin-console/upload": "বাল্ক আপলোড (R2)",
        "/admin-console/payments": "পেমেন্ট লেজার",
        "/admin-console/analytics": "বিশ্লেষণ",
        "/admin-console/communications": "যোগাযোগ",
        "/admin-console/tasks": "কাজ বণ্টন",
        "/admin-console/permissions": "অনুমতি ও RBAC",
        "/admin-console/settings": "সিস্টেম সেটিংস",
      },
      gateBadge: "সংরক্ষিত · শুধুমাত্র অ্যাডমিনিস্ট্রেটর",
      gateTitle: "অ্যাডমিনিস্ট্রেটর অ্যাক্সেস প্রয়োজন",
      gateDescription: "অক্ষর গভর্নেন্স কনসোল শুধুমাত্র প্ল্যাটফর্ম অ্যাডমিনিস্ট্রেটরদের জন্য সংরক্ষিত।",
      gateCta: "মাস্টার আর্কাইভে ফিরে যান",
      localeSwitch: LOCALE_SWITCH_LABELS.bn,
    };
  }

  return {
    brandTitle: "Okkhor Admin",
    brandSubtitle: "Governance Console",
    liveBadge: "Live Production Governance",
    legacyAdmin: "Legacy Admin",
    roleBadge: "Administrator",
    scholarOs: "Scholar OS",
    masterArchive: "Master Archive",
    nav: {
      "/admin-console": "Overview",
      "/admin-console/users": "Users & Roles",
      "/admin-console/scholars": "Scholars",
      "/admin-console/content": "Content Review",
      "/admin-console/upload": "Bulk Upload (R2)",
      "/admin-console/payments": "Payments Ledger",
      "/admin-console/analytics": "Analytics",
      "/admin-console/communications": "Communications",
      "/admin-console/tasks": "Task Delegation",
      "/admin-console/permissions": "Permissions & RBAC",
      "/admin-console/settings": "System Settings",
    },
    gateBadge: "Restricted · Administrators Only",
    gateTitle: "Administrator access required",
    gateDescription: "The Okkhor Governance Console is restricted to platform administrators.",
    gateCta: "Return to Master Archive",
    localeSwitch: LOCALE_SWITCH_LABELS.en,
  };
}
