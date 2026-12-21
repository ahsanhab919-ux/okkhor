/**
 * Domain types and canonical defaults for Okkhor's additive Content Strategy
 * ("One Content, Multiple Discovery Zones").
 */

export type OrganizationKind = "company" | "university";
export type ScholarIdentityType = "human" | "ai_virtual";
export type SeriesStatus = "draft" | "published" | "archived";

export interface DiscoveryOrganization {
  id: string;
  slug: string;
  name: string;
  kind: OrganizationKind;
  logoUrl?: string;
  focusSummary: string;
  disclaimerText: string;
  displayOrder: number;
  isActive: boolean;
}

export interface EditorialCollection {
  id: string;
  slug: string;
  titleEn: string;
  titleBn: string;
  subtitleEn: string;
  subtitleBn: string;
  badgeLabel?: string;
  displayOrder: number;
  isVisible: boolean;
  autoHideEmpty: boolean;
}

export interface DiscoverySeason {
  id: string;
  seriesId: string;
  seasonNumber: number;
  titleEn: string;
  titleBn: string;
}

export interface DiscoverySeries {
  id: string;
  slug: string;
  titleEn: string;
  titleBn: string;
  descriptionEn: string;
  descriptionBn: string;
  collectionSlug?: string;
  discipline?: string;
  coverUrl?: string;
  isOriginal: boolean;
  isExclusive: boolean;
  status: SeriesStatus;
  displayOrder: number;
  seasons: DiscoverySeason[];
}

export interface ScholarPersona {
  id: string;
  slug: string;
  name: string;
  roleTitle: string;
  identityType: ScholarIdentityType;
  avatarUrl?: string;
  bioEn: string;
  bioBn: string;
  isSpotlight: boolean;
  displayOrder: number;
}

export interface WatchSectionConfig {
  sectionKey: string;
  labelEn: string;
  labelBn: string;
  displayOrder: number;
  isEnabled: boolean;
  autoHideEmpty: boolean;
}

/** Per-episode additive discovery metadata (zero duplication of episodes). */
export interface EpisodeDiscoveryAssignment {
  episodeId: string;
  researchItemId: string;
  isOriginal: boolean;
  isExclusive: boolean;
  exclusiveUntil?: string;
  seriesId?: string;
  seasonId?: string;
  episodeNumber?: number;
  scholarPersonaId?: string;
  collectionSlugs: string[];
  organizationSlugs: string[];
  extraDisciplines: string[];
  previewClipUrl?: string;
}

export interface WatchDiscoveryCatalog {
  sections: WatchSectionConfig[];
  collections: EditorialCollection[];
  organizations: DiscoveryOrganization[];
  series: DiscoverySeries[];
  scholarPersonas: ScholarPersona[];
  assignments: EpisodeDiscoveryAssignment[];
}

export const DEFAULT_ORG_DISCLAIMER =
  "Independent research analysis of published work. No official affiliation or endorsement is implied.";

export const DEFAULT_WATCH_SECTIONS: readonly WatchSectionConfig[] = [
  { sectionKey: "hero", labelEn: "Featured / Spotlight", labelBn: "ফিচার্ড স্পটলাইট", displayOrder: 10, isEnabled: true, autoHideEmpty: false },
  { sectionKey: "continue-watching", labelEn: "Continue Watching", labelBn: "দেখা চালিয়ে যান", displayOrder: 20, isEnabled: true, autoHideEmpty: true },
  { sectionKey: "trending-now", labelEn: "Trending Now", labelBn: "এখন জনপ্রিয়", displayOrder: 30, isEnabled: true, autoHideEmpty: true },
  { sectionKey: "new-releases", labelEn: "New Releases", labelBn: "নতুন প্রকাশনা", displayOrder: 40, isEnabled: true, autoHideEmpty: true },
  { sectionKey: "okkhor-originals", labelEn: "Okkhor Originals", labelBn: "অক্ষর অরিজিনালস", displayOrder: 50, isEnabled: true, autoHideEmpty: true },
  { sectionKey: "okkhor-exclusives", labelEn: "Okkhor Exclusives", labelBn: "অক্ষর এক্সক্লুসিভস", displayOrder: 60, isEnabled: true, autoHideEmpty: true },
  { sectionKey: "inside-big-tech", labelEn: "Inside Big Tech", labelBn: "ইনসাইড বিগ টেক", displayOrder: 70, isEnabled: true, autoHideEmpty: true },
  { sectionKey: "university-research", labelEn: "University Research", labelBn: "বিশ্ববিদ্যালয়ের গবেষণা", displayOrder: 80, isEnabled: true, autoHideEmpty: true },
  { sectionKey: "forgotten-gems", labelEn: "Forgotten Gems", labelBn: "হারিয়ে যাওয়া রত্ন", displayOrder: 90, isEnabled: true, autoHideEmpty: true },
  { sectionKey: "learning-series", labelEn: "Learning Series", labelBn: "লার্নিং সিরিজ", displayOrder: 100, isEnabled: true, autoHideEmpty: true },
  { sectionKey: "research-radar", labelEn: "Research Radar", labelBn: "রিসার্চ রাডার", displayOrder: 110, isEnabled: true, autoHideEmpty: true },
  { sectionKey: "career-micro-skills", labelEn: "Career & Micro Skills", labelBn: "ক্যারিয়ার ও মাইক্রো স্কিল", displayOrder: 120, isEnabled: true, autoHideEmpty: true },
  { sectionKey: "scholar-spotlight", labelEn: "Scholar Spotlight", labelBn: "স্কলার স্পটলাইট", displayOrder: 130, isEnabled: true, autoHideEmpty: true },
  { sectionKey: "free-to-watch", labelEn: "Free to Watch", labelBn: "বিনামূল্যে দেখুন", displayOrder: 140, isEnabled: true, autoHideEmpty: true },
  { sectionKey: "discipline-rails", labelEn: "Discipline Rails", labelBn: "বিষয়ভিত্তিক আর্কাইভ", displayOrder: 150, isEnabled: true, autoHideEmpty: true },
];

export const DEFAULT_EDITORIAL_COLLECTIONS: readonly EditorialCollection[] = [
  { id: "col-originals", slug: "okkhor-originals", titleEn: "Okkhor Originals", titleBn: "অক্ষর অরিজিনালস", subtitleEn: "Original research series produced by Okkhor Studio", subtitleBn: "অক্ষরের নিজস্ব গবেষণা ও প্রযোজনা", badgeLabel: "Original", displayOrder: 50, isVisible: true, autoHideEmpty: true },
  { id: "col-exclusives", slug: "okkhor-exclusives", titleEn: "Okkhor Exclusives", titleBn: "অক্ষর এক্সক্লুসিভস", subtitleEn: "Verified first-release interviews, documentaries & masterclasses", subtitleBn: "একচ্ছত্র প্রকাশনা ও বিশেষজ্ঞ মাস্টারক্লাস", badgeLabel: "Exclusive", displayOrder: 60, isVisible: true, autoHideEmpty: true },
  { id: "col-big-tech", slug: "inside-big-tech", titleEn: "Inside Big Tech", titleBn: "ইনসাইড বিগ টেক", subtitleEn: "Engineering papers & architectures from leading tech labs", subtitleBn: "বিশ্বের শীর্ষ প্রযুক্তি প্রতিষ্ঠানের গবেষণা", badgeLabel: "Big Tech", displayOrder: 70, isVisible: true, autoHideEmpty: true },
  { id: "col-university", slug: "university-research", titleEn: "University Research", titleBn: "বিশ্ববিদ্যালয়ের গবেষণা", subtitleEn: "Peer-reviewed breakthroughs from leading universities", subtitleBn: "বিশ্ববিদ্যালয়ের যাচাইকৃত গবেষণাপত্র", badgeLabel: "University", displayOrder: 80, isVisible: true, autoHideEmpty: true },
  { id: "col-gems", slug: "forgotten-gems", titleEn: "Forgotten Gems", titleBn: "হারিয়ে যাওয়া রত্ন", subtitleEn: "Landmark papers that reshaped science and civilization", subtitleBn: "পৃথিবী বদলে দেওয়া যুগান্তকারী গবেষণাপত্র", badgeLabel: "Classic", displayOrder: 90, isVisible: true, autoHideEmpty: true },
  { id: "col-learning", slug: "learning-series", titleEn: "Learning Series", titleBn: "লার্নিং সিরিজ", subtitleEn: "Structured multi-episode deep dives from fundamentals to mastery", subtitleBn: "ধারাবাহিক এপিসোডে ধাপে ধাপে জ্ঞান অর্জন", badgeLabel: "Series", displayOrder: 100, isVisible: true, autoHideEmpty: true },
  { id: "col-radar", slug: "research-radar", titleEn: "Research Radar", titleBn: "রিসার্চ রাডার", subtitleEn: "Short verified briefings on new papers & breakthroughs", subtitleBn: "সাম্প্রতিক গবেষণার সংক্ষিপ্ত যাচাইকৃত ব্যাখ্যা", badgeLabel: "Radar", displayOrder: 110, isVisible: true, autoHideEmpty: true },
  { id: "col-skills", slug: "career-micro-skills", titleEn: "Career & Micro Skills", titleBn: "ক্যারিয়ার ও মাইক্রো স্কিল", subtitleEn: "Applied research translated into practical career skills", subtitleBn: "গবেষণার জ্ঞানকে বাস্তব দক্ষতায় রূপান্তর", badgeLabel: "Skill", displayOrder: 120, isVisible: true, autoHideEmpty: true },
  { id: "col-scholars", slug: "scholar-spotlight", titleEn: "Scholar Spotlight", titleBn: "স্কলার স্পটলাইট", subtitleEn: "Human researchers and transparent AI Scholars guiding deep study", subtitleBn: "গবেষক ও ভার্চুয়াল এআই স্কলারদের বিশেষ কনটেন্ট", badgeLabel: "Spotlight", displayOrder: 130, isVisible: true, autoHideEmpty: true },
];

export const DEFAULT_ORGANIZATIONS: readonly DiscoveryOrganization[] = [
  { id: "org-google", slug: "google", name: "Google", kind: "company", focusSummary: "AI, Transformer, Distributed Systems", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 10, isActive: true },
  { id: "org-nvidia", slug: "nvidia", name: "NVIDIA", kind: "company", focusSummary: "GPU, CUDA, Robotics, AI Computing", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 20, isActive: true },
  { id: "org-deepseek", slug: "deepseek", name: "DeepSeek", kind: "company", focusSummary: "LLMs, Reasoning, Model Optimization", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 30, isActive: true },
  { id: "org-microsoft", slug: "microsoft", name: "Microsoft", kind: "company", focusSummary: "Cloud, AI, Enterprise Technology", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 40, isActive: true },
  { id: "org-meta", slug: "meta", name: "Meta", kind: "company", focusSummary: "Open-source AI, Computer Vision", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 50, isActive: true },
  { id: "org-openai", slug: "openai", name: "OpenAI", kind: "company", focusSummary: "Language Models, Reasoning, AI Agents", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 60, isActive: true },
  { id: "org-netflix", slug: "netflix", name: "Netflix", kind: "company", focusSummary: "Streaming, CDN, System Design", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 70, isActive: true },
  { id: "org-amazon", slug: "amazon", name: "Amazon", kind: "company", focusSummary: "Cloud Computing, Distributed Systems", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 80, isActive: true },
  { id: "org-mit", slug: "mit", name: "MIT", kind: "university", focusSummary: "Robotics, Engineering, AI", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 110, isActive: true },
  { id: "org-oxford", slug: "oxford", name: "Oxford", kind: "university", focusSummary: "History, Medicine, Philosophy", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 120, isActive: true },
  { id: "org-cambridge", slug: "cambridge", name: "Cambridge", kind: "university", focusSummary: "Physics, Mathematics, Genetics", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 130, isActive: true },
  { id: "org-stanford", slug: "stanford", name: "Stanford", kind: "university", focusSummary: "AI, Computer Science, Innovation", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 140, isActive: true },
  { id: "org-harvard", slug: "harvard", name: "Harvard", kind: "university", focusSummary: "Medicine, Economics, Neuroscience", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 150, isActive: true },
  { id: "org-eth", slug: "eth-zurich", name: "ETH Zürich", kind: "university", focusSummary: "Robotics, Engineering, Computing", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 160, isActive: true },
  { id: "org-buet", slug: "buet", name: "BUET", kind: "university", focusSummary: "Engineering, Technology", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 170, isActive: true },
  { id: "org-du", slug: "university-of-dhaka", name: "University of Dhaka", kind: "university", focusSummary: "Science, History, Social Research", disclaimerText: DEFAULT_ORG_DISCLAIMER, displayOrder: 180, isActive: true },
];
