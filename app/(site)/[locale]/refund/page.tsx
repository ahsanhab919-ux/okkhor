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
    path: "/refund",
    title: locale === "bn" ? "রিফান্ড ও বাতিল নীতি · অক্ষর" : "Refund & Cancellation Policy · Okkhor",
    description:
      locale === "bn"
        ? "অক্ষর সদস্যপদ বাতিল এবং রিফান্ড প্রক্রিয়া সম্পর্কিত নীতিমালা।"
        : "Okkhor membership cancellation and refund eligibility policy.",
  });
}

export default async function RefundPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const isBn = locale === "bn";

  return (
    <LegalDocumentPage
      locale={locale}
      active="refund"
      title={isBn ? "রিফান্ড ও বাতিল নীতি" : "Refund & Cancellation Policy"}
      updatedLabel={isBn ? "সর্বশেষ হালনাগাদ: ডিসেম্বর ২০২৬" : "Last updated: December 2026"}
      intro={
        isBn
          ? "আমরা স্বচ্ছ ও ন্যায্য বিলিং নিশ্চিত করতে প্রতিশ্রুতিবদ্ধ। নিচে সদস্যপদ বাতিল ও রিফান্ড সংক্রান্ত নিয়মাবলি দেওয়া হলো।"
          : "We aim to keep membership billing clear and fair. Below is our policy for cancellations, duplicate charges, and refund requests."
      }
      sections={
        isBn
          ? [
              {
                heading: "১. সদস্যপদ বাতিল",
                body: [
                  "আপনি যেকোনো সময় অ্যাকাউন্টের Membership সেকশন থেকে আপনার সদস্যপদ বাতিল করতে পারবেন। বাতিল করার পর বর্তমান বিলিং মেয়াদ শেষ না হওয়া পর্যন্ত আপনি সকল প্রিমিয়াম কনটেন্ট উপভোগ করতে পারবেন।",
                ],
              },
              {
                heading: "২. রিফান্ডের যোগ্যতা",
                body: [
                  "দ্বৈত পেমেন্ট (duplicate charge), কারিগরি ত্রুটির কারণে পেমেন্ট কেটে নেওয়ার পর সদস্যপদ সক্রিয় না হওয়া, অথবা প্রথম সাবস্ক্রিপশনের ৪৮ ঘণ্টার মধ্যে কোনো প্রিমিয়াম ভিডিও না দেখে থাকলে আপনি সম্পূর্ণ রিফান্ডের জন্য যোগ্য হবেন।",
                ],
              },
              {
                heading: "৩. রিফান্ড প্রক্রিয়া ও সময়সীমা",
                body: [
                  "রিফান্ড অনুরোধের জন্য আপনার রেজিস্টার্ড ইমেইল ও bKash/পেমেন্ট ট্রানজেকশন আইডি সহ support@okkhor.io-এ ইমেইল করুন।",
                  "অনুমোদিত রিফান্ড সাধারণত ৭ থেকে ১০ কার্যদিবসের মধ্যে মূল পেমেন্ট মাধ্যমে (যেমন bKash) ফেরত পাঠানো হয়।",
                ],
              },
            ]
          : [
              {
                heading: "1. Subscription Cancellation",
                body: [
                  "You may cancel your membership at any time from your Account Membership page. Your access to paid series and archives continues through the end of your current billing period.",
                ],
              },
              {
                heading: "2. Refund Eligibility",
                body: [
                  "You are eligible for a full refund in the event of an accidental duplicate charge, a verified technical failure where payment was deducted without activating your membership, or within 48 hours of an initial subscription if no paid episodes have been streamed.",
                ],
              },
              {
                heading: "3. How to Request a Refund & Timeline",
                body: [
                  "Email support@okkhor.io with your registered account email and payment transaction ID (e.g., bKash TrxID).",
                  "Approved refunds are processed back to the original payment method within 7 to 10 business days in accordance with bKash and banking settlement timelines.",
                ],
              },
            ]
      }
    />
  );
}
