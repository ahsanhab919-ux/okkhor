import type { identityMessages } from "../en/identity";

type IdentityKey = keyof typeof identityMessages;

/** Bangla translations for the `identity` area. Exhaustive over the English keys. */
export const identityMessagesBn: Record<IdentityKey, string> = {
  // app/auth/page.tsx — the auth frame.
  "identity.auth.language": "বাংলা",
  "identity.auth.welcome": "স্বাগতম",
  "identity.auth.intro": "যৌথ জ্ঞানের আলোকিত আর্কাইভে প্রবেশ করুন।",
  "identity.auth.copyright": "© ২০২৪ অক্ষর। Learn Create Impact।",
  "identity.auth.footerPrivacy": "গোপনীয়তা নীতি",
  "identity.auth.footerTerms": "পরিষেবার শর্তাবলি",
  "identity.auth.footerHelp": "সহায়তা কেন্দ্র",
  "identity.auth.landingLink": "ল্যান্ডিং পেজ",
  "identity.auth.federatedNote": "অক্ষর ফেডারেটেড প্রমাণীকরণ • প্রান্ত-থেকে-প্রান্ত আর্কাইভিক অখণ্ডতা",
  "identity.auth.signInTitle": "অক্ষরে সাইন ইন করুন",
  "identity.auth.signInLead":
    "আপনার আলোকিত মনোগ্রাফ, সংরক্ষিত পথ ও সহকর্মী আলোচনায় প্রবেশ করুন।",
  "identity.auth.forgotPassword": "পাসওয়ার্ড ভুলে গেছেন?",
  "identity.auth.rememberSession": "৩০ দিনের জন্য আমার সেশন মনে রাখুন",
  "identity.auth.orContinueWith": "অথবা চালিয়ে যান",
  "identity.auth.federatedUnavailable":
    "এই ওয়ার্কস্পেসে ফেডারেটেড সাইন-ইন এখনো চালু হয়নি। আপনার ইমেইল ও পাসওয়ার্ড ব্যবহার করুন।",
  "identity.auth.newToArchive": "অক্ষরে নতুন?",
  "identity.auth.createAccount": "একটি অ্যাকাউন্ট তৈরি করুন",

  // credential-auth-panel.tsx — the credential sign-in island.
  "identity.credential.requestFailed": "প্রমাণীকরণের অনুরোধ ব্যর্থ হয়েছে।",
  "identity.credential.eyebrow": "ব্যাকএন্ড অ্যাকাউন্ট প্রবেশ",
  "identity.credential.title": "ক্রেডেনশিয়াল-ভিত্তিক প্রমাণীকরণ স্লাইস",
  "identity.credential.tabAria": "ক্রেডেনশিয়াল প্রমাণীকরণ মোড",
  "identity.credential.tabLogin": "লগইন",
  "identity.credential.tabRegister": "নিবন্ধন",
  "identity.credential.tabReset": "রিসেট",
  "identity.credential.statusInitial": "ব্যাকএন্ড-প্রমাণিত পথের জন্য ইমেইল ঠিকানা ও পাসওয়ার্ড ব্যবহার করুন।",
  "identity.credential.sessionRestored":
    "{name}-এর জন্য সেশন পুনরুদ্ধার হয়েছে। আপনার অনুরোধকৃত কর্মক্ষেত্রে পুনর্নির্দেশ করা হচ্ছে।",
  "identity.credential.sessionFound": "{name}-এর জন্য সক্রিয় সেশন পাওয়া গেছে। আপনি সরাসরি চালিয়ে যেতে পারেন।",
  "identity.credential.loginSuccess": "লগইন সফল। আপনার সুরক্ষিত গন্তব্যে পুনর্নির্দেশ করা হচ্ছে।",
  "identity.credential.loginFailed": "লগইন ব্যর্থ হয়েছে।",
  "identity.credential.registerSuccess": "নিবন্ধন সফল। সুরক্ষিত অভিজ্ঞতায় পুনর্নির্দেশ করা হচ্ছে।",
  "identity.credential.registerFailed": "নিবন্ধন ব্যর্থ হয়েছে।",
  "identity.credential.resetIssued":
    "এই ডেভেলপমেন্ট পরিবেশের জন্য রিসেট কোড ইস্যু করা হয়েছে। নিচে নতুন পাসওয়ার্ডের সাথে এটি লিখুন।",
  "identity.credential.resetSent":
    "অ্যাকাউন্টটি থাকলে, নথিভুক্ত ইমেইল ঠিকানায় আমরা একটি ৬ সংখ্যার কোড পাঠিয়েছি। নিচে নতুন পাসওয়ার্ডের সাথে এটি লিখুন।",
  "identity.credential.resetRequestFailed": "পাসওয়ার্ড রিসেটের অনুরোধ ব্যর্থ হয়েছে।",
  "identity.credential.passwordUpdated": "পাসওয়ার্ড হালনাগাদ হয়েছে। এখন নতুন ক্রেডেনশিয়াল দিয়ে সাইন ইন করতে পারেন।",
  "identity.credential.resetConfirmFailed": "পাসওয়ার্ড রিসেট নিশ্চিতকরণ ব্যর্থ হয়েছে।",
  "identity.credential.sessionCleared": "সেশন মুছে ফেলা হয়েছে। আপনি আবার সাইন ইন করতে পারেন।",
  "identity.credential.continue": "চালিয়ে যান",
  "identity.credential.logout": "লগআউট",
  "identity.credential.fieldEmail": "ইমেইল ঠিকানা",
  "identity.credential.fieldDisplayName": "প্রদর্শিত নাম",
  "identity.credential.fieldPhoneOptional": "ফোন নম্বর (ঐচ্ছিক)",
  "identity.credential.fieldPassword": "পাসওয়ার্ড",
  "identity.credential.fieldResetCode": "রিসেট কোড",
  "identity.credential.fieldNewPassword": "নতুন পাসওয়ার্ড",
  "identity.credential.signingIn": "সাইন ইন হচ্ছে...",
  "identity.credential.loginContinue": "লগইন করে চালিয়ে যান",
  "identity.credential.creatingAccount": "অ্যাকাউন্ট তৈরি হচ্ছে...",
  "identity.credential.registerContinue": "নিবন্ধন করে চালিয়ে যান",
  "identity.credential.sendingCode": "কোড পাঠানো হচ্ছে...",
  "identity.credential.sendResetCode": "রিসেট কোড পাঠান",
  "identity.credential.updatingPassword": "পাসওয়ার্ড হালনাগাদ হচ্ছে...",
  "identity.credential.confirmReset": "পাসওয়ার্ড রিসেট নিশ্চিত করুন",

  // app/(okhor)/auth/verify/page.tsx + email-verification-panel.tsx — the proof-of-ownership screen.
  "identity.verify.title": "আপনার ইমেইল যাচাই করুন",
  "identity.verify.lead": "আমরা {email}-এ একটি ৬ সংখ্যার কোড পাঠিয়েছি। আপনার অ্যাকাউন্ট খুলতে এটি লিখুন।",
  "identity.verify.fieldCode": "যাচাইকরণ কোড",
  "identity.verify.submit": "ইমেইল যাচাই করুন",
  "identity.verify.submitting": "যাচাই হচ্ছে...",
  "identity.verify.resend": "কোড পুনরায় পাঠান",
  "identity.verify.resendIn": "{seconds} সেকেন্ডে পুনরায় পাঠান",
  "identity.verify.resent": "একটি নতুন কোড পাঠানো হয়েছে।",
  "identity.verify.invalid": "কোডটি ভুল বা মেয়াদোত্তীর্ণ।",
  "identity.verify.requestFailed": "কোড পাঠানো যায়নি। আবার চেষ্টা করুন।",
  "identity.verify.signOut": "সাইন আউট করে আবার শুরু করুন",

  // email-settings-form.tsx — the account-email island on /profile.
  "identity.emailForm.statusSet": "আপনার অ্যাকাউন্ট ইমেইল সেট করা আছে। এটি শুধু আপনার পাসওয়ার্ড-রিসেট কোড পাঠাতে ব্যবহৃত হয়।",
  "identity.emailForm.statusUnset": "ইমেইলেও পাসওয়ার্ড-রিসেট কোড পেতে একটি ইমেইল যোগ করুন।",
  "identity.emailForm.errorUpdate": "আপনার ইমেইল হালনাগাদ করা যায়নি।",
  "identity.emailForm.saved": "ইমেইল সংরক্ষিত হয়েছে।",
  "identity.emailForm.cleared": "ইমেইল মুছে ফেলা হয়েছে।",
  "identity.emailForm.fieldEmail": "ইমেইল ঠিকানা",
  "identity.emailForm.saving": "সংরক্ষণ হচ্ছে...",
  "identity.emailForm.save": "ইমেইল সংরক্ষণ করুন",

  // profile-card.tsx — the shared member hero.
  "identity.profileCard.memberSince": "{date} থেকে সদস্য",

  // app/profile/page.tsx — the owner's profile.
  "identity.profile.accountEyebrow": "অ্যাকাউন্ট",
  "identity.profile.accountTitle": "অ্যাকাউন্ট ইমেইল",
  "identity.profile.accountLead":
    "শুধু আপনার পাসওয়ার্ড-রিসেট কোড পাঠাতে ব্যবহৃত হয়। এটি আপনার পাবলিক প্রোফাইলে কখনও দেখানো হয় না।",
  "identity.profile.readingListEyebrow": "পাঠতালিকা",
  "identity.profile.libraryTitle": "আমার লাইব্রেরি",
  "identity.profile.savedOne": "{count}টি সংরক্ষিত আইটেম",
  "identity.profile.savedOther": "{count}টি সংরক্ষিত আইটেম",
  "identity.profile.authoredEyebrow": "লিখিত",
  "identity.profile.researchItemsTitle": "গবেষণা আইটেম",
  "identity.profile.emptyResearch": "আপনি এখনও কোনো গবেষণা আইটেম লেখেননি।",
  "identity.profile.threadsTitle": "কমিউনিটি থ্রেড",
  "identity.profile.emptyThreads": "আপনি এখনও কোনো থ্রেড শুরু করেননি।",

  // app/u/[id]/page.tsx — the public member profile.
  "identity.memberProfile.emptyResearch": "{name} এখনও কোনো গবেষণা আইটেম প্রকাশ করেননি।",
  "identity.memberProfile.emptyThreads": "{name} এখনও কোনো থ্রেড শুরু করেননি।",
  "identity.memberProfile.signIn": "সাইন ইন করুন",
  "identity.memberProfile.threadsSignInSuffix": "{name}-এর কমিউনিটি থ্রেড দেখতে",

  // app/u/[id]/not-found.tsx.
  "identity.memberNotFound.eyebrow": "পাওয়া যায়নি",
  "identity.memberNotFound.title": "এই সদস্য প্রোফাইলটি অনুপলব্ধ",
  "identity.memberNotFound.lead": "এই শনাক্তকারী দিয়ে কোনো সদস্য খুঁজে পাওয়া যায়নি।",
  "identity.memberNotFound.backToArchive": "আর্কাইভে ফিরে যান",

  // app/scholar-verify/page.tsx — the scholar verification surface.
  "identity.scholarVerify.eyebrow": "পণ্ডিত যাচাইকরণ",
  "identity.scholarVerify.title": "ক্রেডেনশিয়াল পর্যালোচনা",
  "identity.scholarVerify.step.identity.title": "পরিচয়",
  "identity.scholarVerify.step.identity.description": "আপনি কে এবং শিক্ষার্থীরা আপনাকে কীভাবে চিনবে তা নিশ্চিত করুন।",
  "identity.scholarVerify.step.credentials.title": "ক্রেডেনশিয়াল",
  "identity.scholarVerify.step.credentials.description": "যাচাইযোগ্য একাডেমিক ও পেশাগত প্রমাণ ভাগ করুন।",
  "identity.scholarVerify.step.specialization.title": "বিশেষায়ন",
  "identity.scholarVerify.step.specialization.description": "গবেষণা ক্ষেত্র, ভাষা ও শিক্ষাদানের সক্ষমতা ঘোষণা করুন।",
  "identity.scholarVerify.step.verification.title": "যাচাইকরণ",
  "identity.scholarVerify.step.verification.description": "অক্ষর পণ্ডিত কমিটির চূড়ান্ত পর্যালোচনা।",
  "identity.scholarVerify.privilegesTitle": "অধ্যাপক সুবিধা",
  "identity.scholarVerify.privilegesLead": "অনুমোদিত পণ্ডিত মর্যাদা যা উন্মোচন করে।",
  "identity.scholarVerify.privilegePublishingTitle": "প্রকাশনার অধিকার",
  "identity.scholarVerify.privilegePublishingDescription":
    "আপনার পণ্ডিত মর্যাদা সক্রিয় হলে লেখনী স্টুডিও দিয়ে গবেষণা আইটেম প্রকাশ করুন।",
  "identity.scholarVerify.privilegeClubTitle": "জার্নাল ক্লাব আয়োজন",
  "identity.scholarVerify.privilegeClubDescription":
    "সম্প্রদায়ের জন্য প্রকাশিত গবেষণা আইটেমে সরাসরি জার্নাল-ক্লাব সেশন নির্ধারণ করুন।",
  "identity.scholarVerify.privilegeStandingTitle": "যাচাইকৃত মর্যাদা",
  "identity.scholarVerify.privilegeStandingDescription": "গবেষণা ও আলোচনায় আপনার নামের পাশে একটি যাচাইকৃত পণ্ডিত ব্যাজ।",
  "identity.scholarVerify.approved": "অনুমোদিত",
  "identity.scholarVerify.inReview": "পর্যালোচনায়",
  "identity.scholarVerify.completeTitle": "যাচাইকরণ সম্পন্ন",
  "identity.scholarVerify.submittedTitle": "আবেদন জমা হয়েছে",
  "identity.scholarVerify.completeLead": "আপনার পণ্ডিত মর্যাদা সক্রিয়, তাই লেখনী স্টুডিও এখন আপনার জন্য উন্মুক্ত।",
  "identity.scholarVerify.reviewLead":
    "অক্ষর পণ্ডিত কমিটি আপনার ক্রেডেনশিয়াল পর্যালোচনা করছে। পর্যালোচনার সময় আপনি আবেদন সম্পাদনা করতে পারবেন না।",
  "identity.scholarVerify.committeeNote": "কমিটির নোট",
  "identity.scholarVerify.identityHeading": "পরিচয়",
  "identity.scholarVerify.academicDegrees": "একাডেমিক ডিগ্রি",
  "identity.scholarVerify.noDegrees": "কোনো ডিগ্রি নথিভুক্ত নেই।",
  "identity.scholarVerify.professionalAffiliations": "পেশাগত সংযুক্তি",
  "identity.scholarVerify.noAffiliations": "কোনো সংযুক্তি নথিভুক্ত নেই।",
  "identity.scholarVerify.affiliationSince": "{date} থেকে",
  "identity.scholarVerify.researchPortfolio": "গবেষণা পোর্টফোলিও",
  "identity.scholarVerify.noPortfolio": "কোনো পোর্টফোলিও দেওয়া হয়নি।",
  "identity.scholarVerify.specializationHeading": "বিশেষায়ন",
  "identity.scholarVerify.specializationsLabel": "বিশেষায়ন:",
  "identity.scholarVerify.languagesLabel": "ভাষা:",
  "identity.scholarVerify.none": "নেই",
  "identity.scholarVerify.restrictedEyebrow": "সীমাবদ্ধ",
  "identity.scholarVerify.gateTitle": "আপনার ক্রেডেনশিয়াল যাচাই করতে সাইন ইন করুন",
  "identity.scholarVerify.gateLead": "আপনার পণ্ডিত যাচাইকরণ আবেদন শুরু বা পর্যালোচনা করতে সাইন ইন করুন।",
  "identity.scholarVerify.openReviewQueue": "পর্যালোচনা সারি খুলুন",

  // security-workbench.tsx — the /settings/security island.
  "identity.securityWorkbench.statusIntro":
    "আপনার অ্যাকাউন্টে সাইন ইন করা ডিভাইসগুলো পর্যালোচনা করুন, প্রয়োজনে পাসওয়ার্ড পরিবর্তন করুন।",
  "identity.securityWorkbench.sessionSignedOut": "সেই সেশনটি সাইন আউট করা হয়েছে।",
  "identity.securityWorkbench.sessionSignOutFailed": "সেই সেশনটি সাইন আউট করা যায়নি।",
  "identity.securityWorkbench.passwordMismatch": "নতুন পাসওয়ার্ড দুটি মিলছে না।",
  "identity.securityWorkbench.passwordChangeFailed": "আপনার পাসওয়ার্ড পরিবর্তন করা যায়নি।",
  "identity.securityWorkbench.passwordChanged": "আপনার পাসওয়ার্ড পরিবর্তন করা হয়েছে। অন্য ডিভাইসগুলো সাইন আউট করা হয়েছে।",
  "identity.securityWorkbench.activeSessions": "সক্রিয় সেশন",
  "identity.securityWorkbench.started": "শুরু {date}",
  "identity.securityWorkbench.expires": "মেয়াদ শেষ {date}",
  "identity.securityWorkbench.thisDevice": "এই ডিভাইস",
  "identity.securityWorkbench.signOut": "সাইন আউট",
  "identity.securityWorkbench.changePasswordTitle": "পাসওয়ার্ড পরিবর্তন",
  "identity.securityWorkbench.fieldCurrentPassword": "বর্তমান পাসওয়ার্ড",
  "identity.securityWorkbench.fieldNewPassword": "নতুন পাসওয়ার্ড",
  "identity.securityWorkbench.fieldConfirmPassword": "নতুন পাসওয়ার্ড নিশ্চিত করুন",
  "identity.securityWorkbench.passwordHint":
    "কমপক্ষে ৮টি অক্ষর, যার মধ্যে একটি বর্ণ ও একটি সংখ্যা থাকবে। পাসওয়ার্ড পরিবর্তন করলে বাকি প্রতিটি সেশন সাইন আউট হয়ে যাবে।",
  "identity.securityWorkbench.working": "কাজ চলছে...",
  "identity.securityWorkbench.changePassword": "পাসওয়ার্ড পরিবর্তন করুন",
};
