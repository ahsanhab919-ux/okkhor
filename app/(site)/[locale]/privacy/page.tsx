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
    path: "/privacy",
    title: locale === "bn" ? "গোপনীয়তা নীতি · অক্ষর" : "Privacy Policy · Okkhor",
    description:
      locale === "bn"
        ? "অক্ষর কীভাবে আপনার ব্যক্তিগত তথ্য সংগ্রহ, ব্যবহার ও সুরক্ষা করে।"
        : "How Okkhor collects, uses, and protects your personal information.",
  });
}

export default async function PrivacyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const isBn = locale === "bn";

  return (
    <LegalDocumentPage
      locale={locale}
      active="privacy"
      title={isBn ? "গোপনীয়তা নীতি" : "Privacy Policy"}
      updatedLabel={isBn ? "সর্বশেষ হালনাগাদ: ডিসেম্বর ২০২৬" : "Last updated: December 2026"}
      intro={
        isBn
          ? "অক্ষর (okkhor.io) আপনার গোপনীয়তা রক্ষায় প্রতিশ্রুতিবদ্ধ। এই নীতিমালায় ব্যাখ্যা করা হয়েছে আমরা কোন তথ্য সংগ্রহ করি, কীভাবে তা ব্যবহার করি এবং আপনার অধিকার কী।"
          : "Okkhor (okkhor.io) is committed to protecting your privacy. This policy explains what data we collect, how we use it, and the controls available to you."
      }
      sections={
        isBn
          ? [
              {
                heading: "১. আমরা যে তথ্য সংগ্রহ করি",
                body: [
                  "অ্যাকাউন্ট তৈরি ও পরিচালনার জন্য আমরা আপনার নাম, ইমেইল ঠিকানা, ঐচ্ছিক মোবাইল নম্বর এবং পছন্দের ভাষা (বাংলা বা ইংরেজি) সংগ্রহ করি।",
                  "সদস্যপদ ও পেমেন্ট প্রক্রিয়াকরণের সময় bKash বা অনুমোদিত পেমেন্ট গেটওয়ে থেকে প্রাপ্ত লেনদেনের রেফারেন্স সংরক্ষণ করা হয়। আমরা কখনোই আপনার bKash পিন বা কার্ডের পূর্ণ তথ্য সংরক্ষণ করি না।",
                  "নিরাপত্তা ও ভিডিও প্লেব্যাক মান উন্নয়নের জন্য ডিভাইসের ধরন, সেশন লগ, এবং দেখার অগ্রগতি (watch progress) সংরক্ষণ করা হয়।",
                ],
              },
              {
                heading: "২. তথ্যের ব্যবহার ও সুরক্ষা",
                body: [
                  "আপনার তথ্য কেবল অ্যাকাউন্ট যাচাইকরণ, সাবস্ক্রিপশন সক্রিয়করণ, নিরাপত্তা সতর্কতা, এবং আপনার দেখার তালিকা ও অগ্রগতি সিঙ্ক করতে ব্যবহৃত হয়।",
                  "আমরা আপনার ব্যক্তিগত তথ্য কোনো তৃতীয় পক্ষের কাছে বিক্রি বা বিজ্ঞাপনের জন্য ভাগাভাগি করি না। সব পাসওয়ার্ড এনক্রিপ্টেড হ্যাশ আকারে এবং ডেটা HTTPS ও Row-Level Security (RLS) দ্বারা সুরক্ষিত থাকে।",
                ],
              },
              {
                heading: "৩. আপনার অধিকার ও অ্যাকাউন্ট মুছে ফেলা",
                body: [
                  "আপনি যেকোনো সময় অ্যাকাউন্ট সেটিংস থেকে আপনার তথ্য হালনাগাদ করতে, সক্রিয় সেশন বাতিল করতে, অথবা support@okkhor.io-এ যোগাযোগ করে অ্যাকাউন্ট ও ব্যক্তিগত ডেটা স্থায়ীভাবে মুছে ফেলার অনুরোধ করতে পারেন।",
                ],
              },
            ]
          : [
              {
                heading: "1. Information We Collect",
                body: [
                  "When you create an Okkhor account, we collect your display name, email address, optional phone number, and language preference (English or Bengali).",
                  "When you subscribe to a membership plan, payment transactions are processed securely through bKash or authorized payment providers. We store payment reference IDs and plan status only — we never store your bKash PIN or full card credentials.",
                  "To protect your account and improve video playback, we record active device/session metadata, security audit events, and your watch progress and library bookmarks.",
                ],
              },
              {
                heading: "2. How We Use & Protect Data",
                body: [
                  "We use your information strictly to authenticate your sessions, deliver verification and security notices, activate memberships, and personalize your learning archive.",
                  "We never sell your personal data to advertisers or third parties. All traffic is encrypted via TLS, passwords are stored as salted bcrypt hashes, and database tables are protected with PostgreSQL Row-Level Security (RLS).",
                ],
              },
              {
                heading: "3. Cookies & Your Rights",
                body: [
                  "Okkhor uses strictly necessary HttpOnly, SameSite=Strict cookies for authentication, device trust, and signed media playback.",
                  "You can update your profile, revoke active devices/sessions at any time from Account Settings, or request permanent account deletion by emailing support@okkhor.io.",
                ],
              },
            ]
      }
    />
  );
}
