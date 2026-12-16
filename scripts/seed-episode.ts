import type { ResearchItem } from "../src/modules/content/domain/content-types";
import { getContentRepository } from "../src/modules/content/infrastructure/content-repository";
import type { Episode } from "../src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "../src/modules/episodes/infrastructure/episode-repository";
import { getPostgresAuthRepository } from "../src/modules/identity/infrastructure/postgres-auth-repository";
import { closeSharedPostgresPool } from "../src/modules/platform/infrastructure/postgres-config";

/**
 * The first free, paper-backed episode — the phase-one vertical slice.
 *
 * It seeds the whole read path in one idempotent run (the repositories upsert by id):
 * the source research item (whose `sourceUrl` is the paper's official link), and a `published`
 * free episode that links the paper, a playable video, and bilingual caption tracks. Both rows
 * carry fixed ids, so re-running the seed updates the same episode rather than duplicating it.
 *
 * The launch video and captions ship with the app (a bundled MP4 under `public/media/` and the
 * VTT files under `public/captions/`), so the seed is self-contained. Override them for a real
 * episode with:
 *   SEED_EPISODE_VIDEO_URL   the playable video URL (default: the bundled launch clip)
 *   SEED_EPISODE_PAPER_URL   the paper's DOI or official link
 *   SEED_EPISODE_PUBLISHER_PHONE  the admin who approves the episode (default: first admin)
 */

const SOURCE_PAPER_ID = "1f2a3b4c-5d6e-4f70-8a91-b2c3d4e5f607";
const EPISODE_ID = "2b3c4d5e-6f70-4a81-9b02-c3d4e5f60718";

const PAPER_URL =
  process.env.SEED_EPISODE_PAPER_URL?.trim() || "https://doi.org/10.1038/s41467-025-62960-y";

const VIDEO_URL =
  process.env.SEED_EPISODE_VIDEO_URL?.trim() || "/media/first-episode.mp4";

const CAPTIONS_EN = "/captions/first-episode.en.vtt";
const CAPTIONS_BN = "/captions/first-episode.bn.vtt";

const PUBLISHED_AT = "2026-03-12T00:00:00.000Z";

const sourcePaper: ResearchItem = {
  id: SOURCE_PAPER_ID,
  title: "Abrupt weakening of deep Atlantic circulation at the last glacial inception",
  abstract:
    "Zhou and colleagues report three protactinium/thorium (Pa/Th) records from the western and central North Atlantic that show an abrupt weakening of the Atlantic Meridional Overturning Circulation (AMOC) at the last glacial inception, around 113,000 to 119,000 years ago. The slowdown coincides with the delayed decline in atmospheric carbon dioxide, suggesting that a reorganised deep circulation helped set the timing of that drop.",
  summaryBn:
    "প্রায় এক লাখ তেরো থেকে উনিশ হাজার বছর আগে, অর্থাৎ শেষ হিমবাহ শুরুর সময়ে উত্তর আটলান্টিক মহাসাগরের গভীর স্রোতব্যবস্থা (AMOC) আকস্মিকভাবে দুর্বল হয়ে পড়েছিল। গবেষকদল পলির স্তর থেকে প্রোট্যাক্টিনিয়াম/থোরিয়াম (Pa/Th) অনুপাত বিশ্লেষণ করে এই দুর্বলতার প্রমাণ পেয়েছেন। এই পরিবর্তনের সময় বায়ুমণ্ডলের কার্বন ডাই-অক্সাইড কমতে শুরু করে, যা থেকে বোঝা যায় গভীর স্রোতের এই পুনর্বিন্যাস সেই পতনের সময়সীমা নির্ধারণে ভূমিকা রেখেছিল।",
  sourceLanguage: "en",
  tags: ["oceanography", "climate"],
  status: "published",
  sourceUrl: PAPER_URL,
  publishedAt: PUBLISHED_AT,
  createdAt: PUBLISHED_AT,
  updatedAt: PUBLISHED_AT,
};

async function resolvePublisherId(): Promise<string> {
  const repository = getPostgresAuthRepository();
  const phone = process.env.SEED_EPISODE_PUBLISHER_PHONE?.trim();

  if (phone) {
    const user = await repository.getUserByPhone(phone);

    if (!user) {
      throw new Error(`SEED_EPISODE_PUBLISHER_PHONE ${phone} does not match an existing account.`);
    }

    return user.id;
  }

  // A staff account is the approver: staff-ness is the `accountKind`/`staffTier` pair, not a member
  // role (spec §3.1), so the retired administrator-role lookup becomes an account-kind scan.
  // `listUsersPage` orders newest-first, so the bootstrap account can sit past the first page; page
  // until a staff account is found or the results run out.
  let admin = (await repository.listUsersPage({ limit: 200, offset: 0 })).find(
    (user) => user.accountKind === "staff",
  );
  for (let offset = 200; !admin; offset += 200) {
    const users = await repository.listUsersPage({ limit: 200, offset });
    admin = users.find((user) => user.accountKind === "staff");
    if (users.length < 200) break;
  }

  if (!admin) {
    throw new Error(
      "No administrator account exists yet. Run `npm run db:bootstrap-admin` first, or set SEED_EPISODE_PUBLISHER_PHONE to an existing admin's phone number.",
    );
  }

  return admin.id;
}

function buildEpisode(approvedBy: string): Episode {
  return {
    id: EPISODE_ID,
    researchItemId: SOURCE_PAPER_ID,
    title: "Why did the deep Atlantic circulation weaken 115,000 years ago?",
    narrationLanguage: "en",
    videoProvider: "url",
    videoReference: VIDEO_URL,
    durationSeconds: 15,
    accessLevel: "free",
    status: "published",
    discipline: "oceanography",
    notesEn:
      "Three sediment cores in the western and central North Atlantic record an abrupt slowdown of the Atlantic overturning circulation at the last glacial inception. The Pa/Th and benthic δ18O signals line up with the delayed fall in atmospheric CO2, so the reshuffled deep circulation helps explain the timing of that drop.",
    notesBn:
      "উত্তর আটলান্টিকের পশ্চিম ও মধ্যাঞ্চল থেকে সংগৃহীত তিনটি পলির স্তরে শেষ হিমবাহ শুরুর সময়ে মহাসাগরের স্রোতব্যবস্থার আকস্মিক দুর্বলতার প্রমাণ মেলে। Pa/Th ও বেন্থিক δ18O সংকেত বায়ুমণ্ডলের কার্বন ডাই-অক্সাইড হ্রাসের সাথে মিলে যায়, ফলে গভীর স্রোতের এই পরিবর্তনই সেই পতনের সময়সীমা ব্যাখ্যা করতে সহায়তা করে।",
    editorialBrief:
      "Findings: Pa/Th records from three cores show an abrupt AMOC weakening at the last glacial inception, coincident with the delayed CO2 decline. Why it matters: it links deep-circulation reorganisation to a major atmospheric change. What remains uncertain: the exact freshwater forcing and the amplitude of the slowdown.",
    description:
      "Three North Atlantic sediment cores show the deep ocean circulation weakening just as the last ice age began — a clue to why atmospheric carbon dioxide fell when it did.",
    tags: ["oceanography", "climate"],
    captionTracks: [
      { language: "en", providerReference: CAPTIONS_EN },
      { language: "bn", providerReference: CAPTIONS_BN },
    ],
    approvedBy,
    publishedAt: PUBLISHED_AT,
    reviewedAt: PUBLISHED_AT,
    createdAt: PUBLISHED_AT,
    updatedAt: PUBLISHED_AT,
  };
}

async function main() {
  const approvedBy = await resolvePublisherId();

  await getContentRepository().createItem(sourcePaper);
  await getEpisodeRepository().saveEpisode(buildEpisode(approvedBy));

  console.log(`Seeded the source paper (${SOURCE_PAPER_ID}) — ${PAPER_URL}`);
  console.log(`Seeded 1 free published episode (${EPISODE_ID}) with EN + BN captions.`);
  console.log(`Video: ${VIDEO_URL}`);
}

main()
  .catch((error: unknown) => {
    console.error("Episode seed failed.");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeSharedPostgresPool();
  });
