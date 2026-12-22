import type { Metadata } from "next";

import { getLocaleFromParams } from "@/app/i18n";
import { LegalDocumentPage } from "@/src/modules/experience/ui/consumer/legal-document-page";
import { buildPageMetadata } from "@/src/shared/site-metadata";

export const revalidate = 86400;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);
  return buildPageMetadata({
    locale,
    path: "/terms",
    title: locale === "bn" ? "ব্যবহারের শর্তাবলি · অক্ষর" : "Terms of Service · Okkhor",
    description:
      locale === "bn"
        ? "অক্ষর প্ল্যাটফর্ম ও সদস্যপদ ব্যবহারের শর্তাবলি।"
        : "Terms governing your use of the Okkhor platform and memberships.",
  });
}

export default async function TermsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const isBn = locale === "bn";

  return (
    <LegalDocumentPage
      locale={locale}
      active="terms"
      title={isBn ? "ব্যবহারের শর্তাবলি" : "Terms of Service"}
      updatedLabel={isBn ? "সর্বশেষ হালনাগাদ: ডিসেম্বর ২০২৬" : "Last updated: December 2026"}
      intro={
        isBn
          ? "অক্ষর (okkhor.io) ব্যবহার করার মাধ্যমে আপনি নিম্নলিখিত শর্তাবলিতে সম্মত হচ্ছেন।"
          : "By accessing or subscribing to Okkhor (okkhor.io), you agree to the following terms of service."
      }
      sections={
        isBn
          ? [
              {
                heading: "১. অ্যাকাউন্ট ও ডিভাইস সীমা",
                body: [
                  "প্রতিটি সদস্যপদ ব্যক্তিগত ও অ-বাণিজ্যিক শিক্ষার জন্য প্রযোজ্য। আপনার সাবস্ক্রিপশন প্ল্যান অনুযায়ী নির্ধারিত সর্বোচ্চ ডিভাইস ও সমসাময়িক স্ট্রিম সীমা মেনে চলতে হবে।",
                  "অ্যাকাউন্টের পাসওয়ার্ড বা সেশন অননুমোদিতভাবে ভাগাভাগি করা বা স্বয়ংক্রিয়ভাবে ভিডিও ডাউনলোড/পুনঃপ্রচার করা নিষিদ্ধ।",
                ],
              },
              {
                heading: "২. মেধাস্বত্ব ও কনটেন্ট ব্যবহার",
                body: [
                  "অক্ষরে প্রকাশিত সকল ভিডিও সিরিজ, গবেষণামূলক ব্যাখ্যা, এবং রেফারেন্স উপাদান অক্ষর ও সংশ্লিষ্ট স্কলারদের মেধাস্বত্ব দ্বারা সুরক্ষিত। লিখিত অনুমতি ছাড়া বাণিজ্যিক পুনঃব্যবহার বা পুনঃবিতরণ করা যাবে না।",
                ],
              },
              {
                heading: "৩. সদস্যপদ ও বিলিং",
                body: [
                  "পেমেন্ট নিশ্চিত হওয়ার সাথে সাথেই আপনার সদস্যপদ সক্রিয় হয়। প্ল্যানের মূল্য বাংলাদেশি টাকা (BDT) বা প্রদর্শিত মুদ্রায় নির্ধারিত এবং পূর্বঘোষণাসহ পরিবর্তিত হতে পারে।",
                  "কমিউনিটি নীতিমালা লঙ্ঘন বা অপব্যবহারের ক্ষেত্রে অক্ষর অ্যাকাউন্ট সাময়িক বা স্থায়ীভাবে স্থগিত করার অধিকার সংরক্ষণ করে।",
                ],
              },
            ]
          : [
              {
                heading: "1. Accounts & Device Limits",
                body: [
                  "Each Okkhor membership is for personal, non-commercial educational use. Active device and concurrent playback limits apply according to your selected plan.",
                  "Account credential sharing, bypassing signed media controls, scraping, or redistributing paid video streams is strictly prohibited.",
                ],
              },
              {
                heading: "2. Intellectual Property",
                body: [
                  "All original series, episodes, transcripts, downloadable study assets, and platform software on Okkhor remain the intellectual property of Okkhor and its contributing scholars. Downloadable reference assets are licensed for personal study only.",
                ],
              },
              {
                heading: "3. Subscriptions, Billing & Conduct",
                body: [
                  "Paid memberships activate immediately upon confirmed payment through bKash or our supported payment gateways. Pricing is displayed transparently in BDT (or applicable regional currency) before checkout.",
                  "We reserve the right to suspend or terminate accounts that engage in abuse, payment fraud, or community guideline violations.",
                ],
              },
            ]
      }
    />
  );
}
