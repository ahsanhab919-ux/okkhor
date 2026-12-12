import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, relative, sep } from "node:path";

import { hash } from "bcryptjs";

import { buildHlsTranscodeArgs } from "../src/modules/media/application/ffmpeg-ladder";
import { getObjectStore } from "../src/modules/media/infrastructure/object-store";
import {
  closeSharedPostgresPool,
  getSharedPostgresPool,
} from "../src/modules/platform/infrastructure/postgres-config";

const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD?.trim() || "OkkhorDemo2026";

const DEMO_USERS = [
  {
    id: "11111111-1111-4111-8111-111111110101",
    phoneNumber: "+8801711000101",
    displayName: "Dr. Miriam Gault",
    email: "miriam.gault@demo.okkhor.io",
    locale: "en-BD",
    roles: ["learner", "scholar"],
    verificationId: "22222222-2222-4222-8222-222222220101",
    degrees: [
      { degreeType: "PhD in South Asian Philology", institution: "SOAS University of London", year: "2018" },
    ],
    affiliations: [
      { role: "Curator of Epigraphy", organization: "Dhaka Illuminated Archive Collective", since: "2021" },
    ],
    portfolio: "https://okkhor.io/scholars/miriam-gault",
    specializations: ["Bangla Paleography", "Multispectral Imaging", "Comparative Philology"],
    languages: ["en", "bn"],
  },
  {
    id: "11111111-1111-4111-8111-111111110102",
    phoneNumber: "+8801711000102",
    displayName: "Dr. Elena Rostova",
    email: "elena.rostova@demo.okkhor.io",
    locale: "en-BD",
    roles: ["learner", "scholar"],
    verificationId: "22222222-2222-4222-8222-222222220102",
    degrees: [
      { degreeType: "PhD in Quantum Nanophotonics", institution: "ETH Zürich", year: "2019" },
    ],
    affiliations: [
      { role: "Visiting Research Fellow", organization: "Okkhor Frontier Science Desk", since: "2023" },
    ],
    portfolio: "https://okkhor.io/scholars/elena-rostova",
    specializations: ["Quantum Optics", "CRISPR Kinetics", "Climate Telemetry"],
    languages: ["en", "bn"],
  },
  {
    id: "11111111-1111-4111-8111-111111110103",
    phoneNumber: "+8801711000103",
    displayName: "Dr. Arnab Chatterjee",
    email: "arnab.chatterjee@demo.okkhor.io",
    locale: "bn-BD",
    roles: ["learner", "scholar"],
    verificationId: "22222222-2222-4222-8222-222222220103",
    degrees: [
      { degreeType: "PhD in Computational Linguistics", institution: "University of Dhaka", year: "2020" },
    ],
    affiliations: [
      { role: "Principal Research Lead", organization: "Bengal Digital Humanities Lab", since: "2022" },
    ],
    portfolio: "https://okkhor.io/scholars/arnab-chatterjee",
    specializations: ["Neural Linguistics", "Bangla NLP", "Post-Quantum Archives"],
    languages: ["bn", "en"],
  },
  {
    id: "11111111-1111-4111-8111-111111110104",
    phoneNumber: "+8801711000104",
    displayName: "Nadia Rahman",
    email: "nadia.rahman@demo.okkhor.io",
    locale: "bn-BD",
    roles: ["learner"],
    verificationId: null,
    degrees: [],
    affiliations: [],
    portfolio: "",
    specializations: [],
    languages: ["bn", "en"],
  },
] as const;

type DemoMonograph = {
  id: string;
  scholarIndex: 0 | 1 | 2;
  title: string;
  abstract: string;
  summaryBn: string;
  sourceLanguage: "en" | "bn";
  tags: string[];
  status: "published" | "submitted" | "under_review";
  daysAgo: number;
  sourceUrl: string;
};

const DEMO_MONOGRAPHS: DemoMonograph[] = [
  {
    id: "33333333-3333-4333-8333-333333330101",
    scholarIndex: 0,
    title: "Decoding the Vellum: Lost Dialects of Medieval Bengal",
    abstract:
      "Multispectral imaging of 11th-century palm-leaf folios reveals transitional Proto-Bengali vowel ligatures linking Charyapada verse to eastern court scripts.",
    summaryBn:
      "চর্যাপদের প্রাচীন পুঁথি ও পাল যুগের লিপির মাল্টিস্পেকট্রাল বিশ্লেষণ আধুনিক বাংলা ভাষার ক্রমবিকাশ ও আঞ্চলিক উপভাষার স্তরবিন্যাসকে নতুনভাবে আলোকিত করে।",
    sourceLanguage: "en",
    tags: ["Bangla", "Linguistics", "Manuscript", "History"],
    status: "published",
    daysAgo: 1,
    sourceUrl: "https://okkhor.io/papers/decoding-the-vellum",
  },
  {
    id: "33333333-3333-4333-8333-333333330102",
    scholarIndex: 1,
    title: "The Quantum Revolution: From Hilbert Space Entanglement to Fault-Tolerant Computation",
    abstract:
      "A pedagogical synthesis of logical qubit error thresholds, surface-code syndromes, and cryogenic photonic interconnects for South Asian physics students.",
    summaryBn:
      "কোয়ান্টাম এনট্যাঙ্গলমেন্ট ও সারফেস-কোড ত্রুটি সংশোধন কীভাবে ফল্ট-টলারেন্ট কোয়ান্টাম কম্পিউটিংকে বাস্তবে রূপ দিচ্ছে তার সহজবোধ্য বাংলা নির্দেশিকা।",
    sourceLanguage: "en",
    tags: ["Quantum", "Physics", "Computation"],
    status: "published",
    daysAgo: 2,
    sourceUrl: "https://okkhor.io/papers/quantum-revolution-fault-tolerant",
  },
  {
    id: "33333333-3333-4333-8333-333333330103",
    scholarIndex: 2,
    title: "Neural Linguistics: Low-Resource Transformer Alignment for Bangla & Dead Scripts",
    abstract:
      "Evaluates subword tokenization and cross-script phonetic embeddings for historical Bengali, Pali, and Sylheti Nagri corpora with 42% lower perplexity.",
    summaryBn:
      "কম-রিসোর্স বাংলা, পালি ও সিলেটি নাগরি লিপির জন্য আধুনিক নিউরাল ল্যাঙ্গুয়েজ মডেল ও সাবওয়ার্ড টোকেনাইজেশনের কার্যকর কৌশল নিয়ে গবেষণাপত্র।",
    sourceLanguage: "en",
    tags: ["AI", "Neural", "Bangla", "Linguistics"],
    status: "published",
    daysAgo: 3,
    sourceUrl: "https://okkhor.io/papers/neural-linguistics-bangla",
  },
  {
    id: "33333333-3333-4333-8333-333333330104",
    scholarIndex: 1,
    title: "Climate Sensor Networks & LoRaWAN Mesh Topologies Across Deltaic Ecosystems",
    abstract:
      "Field telemetry from 64 solar-powered salinity and tidal gauges across the Sundarbans demonstrates 99.2% packet resilience during monsoon cyclones.",
    summaryBn:
      "সুন্দরবন ও ব-দ্বীপ অঞ্চলে লবণাক্ততা এবং জোয়ার-ভাটা পর্যবেক্ষণে সৌরচালিত LoRaWAN সেন্সর নেটওয়ার্কের ঘূর্ণিঝড়-সহনশীল কার্যকারিতা বিশ্লেষণ।",
    sourceLanguage: "en",
    tags: ["Climate", "Ocean", "Biotech", "Telemetry"],
    status: "published",
    daysAgo: 5,
    sourceUrl: "https://okkhor.io/papers/deltaic-climate-sensors",
  },
  {
    id: "33333333-3333-4333-8333-333333330105",
    scholarIndex: 0,
    title: "The Monasteries of Mainamati: Terracotta Plaques, Copper-Plate Charters & Urban Archaeology",
    abstract:
      "Reconstructs eighth-century monastic trade and scholarly exchange across Shalban Vihara through metallurgical analysis of copper-plate land grants.",
    summaryBn:
      "ময়নামতির শালবন বিহারের পোড়ামাটির ফলক ও তাম্রশাসনের ধাতব বিশ্লেষণ প্রাচীন বাংলার আন্তর্জাতিক বৌদ্ধ জ্ঞানচর্চা ও নগর সভ্যতার চিত্র তুলে ধরে।",
    sourceLanguage: "en",
    tags: ["History", "Archaeology", "Vellum", "Bangla"],
    status: "published",
    daysAgo: 7,
    sourceUrl: "https://okkhor.io/papers/monasteries-of-mainamati",
  },
  {
    id: "33333333-3333-4333-8333-333333330106",
    scholarIndex: 1,
    title: "CRISPR-Cas9 Prime Editing Efficiency in Mammalian Thalassaemia Models",
    abstract:
      "Benchmarks pegRNA secondary-structure stability for beta-globin point mutations prevalent in South Asia, achieving 68% precise correction with minimal indels.",
    summaryBn:
      "দক্ষিণ এশিয়ায় বহুল প্রচলিত বিটা-থ্যালাসেমিয়া জিনগত পরিবর্তনের নিরাময়ে CRISPR প্রাইম এডিটিং প্রযুক্তির নির্ভুলতা ও নিরাপত্তা মূল্যায়ন।",
    sourceLanguage: "en",
    tags: ["Biotech", "Genetics", "Medicine", "Health"],
    status: "published",
    daysAgo: 9,
    sourceUrl: "https://okkhor.io/papers/crispr-thalassaemia-models",
  },
  {
    id: "33333333-3333-4333-8333-333333330107",
    scholarIndex: 2,
    title: "Future of AGI: Neuro-Symbolic World Models & Verifiable Reasoning Chains",
    abstract:
      "Combines formal proof checkers with sparse mixture-of-experts decoders to guarantee citation faithfulness in bilingual scholarly summarization.",
    summaryBn:
      "দ্বিভাষিক গবেষণাপত্র সারসংক্ষেপে নির্ভরযোগ্য তথ্যসূত্র নিশ্চিত করতে নিউরো-সিম্বলিক ওয়ার্ল্ড মডেল ও যাচাইযোগ্য যুক্তিশৃঙ্খলের সমন্বয়।",
    sourceLanguage: "en",
    tags: ["AGI", "AI", "ML", "Education"],
    status: "published",
    daysAgo: 11,
    sourceUrl: "https://okkhor.io/papers/neuro-symbolic-world-models",
  },
  {
    id: "33333333-3333-4333-8333-333333330108",
    scholarIndex: 0,
    title: "The Ink Road: Paper Craft, Indigo Pigments & Scriptoria Along Riverine Corridors",
    abstract:
      "Chemical spectroscopy of Tulat paper and iron-gall inks reveals how Bengal river ports supplied durable archival substrates across South Asia.",
    summaryBn:
      "বাংলার নদীবন্দরকেন্দ্রিক তুলাট কাগজ, নীল রঙ ও প্রাচীন কালির রাসায়নিক উপাদান কীভাবে শতাব্দীর পর শতাব্দী পুঁথি সংরক্ষণে সহায়ক ছিল।",
    sourceLanguage: "en",
    tags: ["History", "Manuscript", "Chemistry", "Bangla"],
    status: "published",
    daysAgo: 14,
    sourceUrl: "https://okkhor.io/papers/ink-road-scriptoria",
  },
  {
    id: "33333333-3333-4333-8333-333333330109",
    scholarIndex: 2,
    title: "Post-Quantum Cryptographic Standards in Federated Research Archives",
    abstract:
      "Compares ML-KEM and SLH-DSA signature verification overhead for long-term preservation of signed academic monographs and citation ledgers.",
    summaryBn:
      "ভবিষ্যৎ কোয়ান্টাম কম্পিউটারের যুগে ডিজিটাল গবেষণা আর্কাইভ ও সাইটেশন লেজার সুরক্ষিত রাখতে পোস্ট-কোয়ান্টাম ক্রিপ্টোগ্রাফিক মানদণ্ডের তুলনামূলক বিশ্লেষণ।",
    sourceLanguage: "en",
    tags: ["Quantum", "Compute", "Cryptography", "Archives"],
    status: "published",
    daysAgo: 17,
    sourceUrl: "https://okkhor.io/papers/post-quantum-archives",
  },
  {
    id: "33333333-3333-4333-8333-333333330110",
    scholarIndex: 1,
    title: "Sediment Cores Reveal Rapid Shifts in Bay of Bengal Monsoon Circulation",
    abstract:
      "Isotopic oxygen signatures from deep-sea Bengal Fan cores document decadal monsoon anomalies over the past 1,400 years and calibrate regional flood models.",
    summaryBn:
      "বঙ্গোপসাগরের গভীর তলদেশের পলি-স্তর বিশ্লেষণে বিগত ১,৪০০ বছরের মৌসুমি বায়ুর দ্রুত পরিবর্তন ও আধুনিক বন্যা পূর্বাভাস মডেলের মানোন্নয়ন।",
    sourceLanguage: "en",
    tags: ["Climate", "Ocean", "Geology", "Bengal"],
    status: "published",
    daysAgo: 20,
    sourceUrl: "https://okkhor.io/papers/bay-of-bengal-sediment-cores",
  },
  {
    id: "33333333-3333-4333-8333-333333330111",
    scholarIndex: 2,
    title: "Teaching Computational Literacy Alongside Historical Method in Secondary Schools",
    abstract:
      "A classroom curriculum study across 18 Dhaka and Chattogram schools showing how bilingual primary-source analysis boosts STEM and humanities comprehension.",
    summaryBn:
      "মাধ্যমিক ও উচ্চমাধ্যমিক পর্যায়ে ঐতিহাসিক পাঠবিশ্লেষণের পাশাপাশি কম্পিউটেশনাল লিটারেসি শিক্ষাদানে শিক্ষার্থীদের গবেষণামনস্কতা বৃদ্ধির সমীক্ষা।",
    sourceLanguage: "en",
    tags: ["Education", "Data", "AI", "Bangla"],
    status: "published",
    daysAgo: 23,
    sourceUrl: "https://okkhor.io/papers/computational-literacy-schools",
  },
  {
    id: "33333333-3333-4333-8333-333333330112",
    scholarIndex: 0,
    title: "Neuroplasticity 101: Synaptic Remodeling & Bilingual Adult Cortical Reorganization",
    abstract:
      "Longitudinal fMRI evidence illustrating how reading structured bilingual research summaries strengthens executive control and memory consolidation.",
    summaryBn:
      "দ্বিভাষিক গবেষণা সারসংক্ষেপ পাঠ ও অনুশীলন কীভাবে প্রাপ্তবয়স্ক মস্তিষ্কের সিন্যাপটিক পুনর্গঠন এবং স্মৃতিশক্তি দৃঢ় করে তার স্নায়ুবিজ্ঞানভিত্তিক পর্যালোচনা।",
    sourceLanguage: "en",
    tags: ["Neuroscience", "Biotech", "Health", "Education"],
    status: "published",
    daysAgo: 26,
    sourceUrl: "https://okkhor.io/papers/neuroplasticity-bilingual-reading",
  },
  // Review queue fixtures for /admin-console/content
  {
    id: "33333333-3333-4333-8333-333333330201",
    scholarIndex: 1,
    title: "Perovskite-Silicon Tandem Solar Cells Past 33% Tropical Humidity Stability",
    abstract:
      "Encapsulation chemistries engineered for high-humidity South Asian rooftops extend tandem module lifetime beyond 20,000 accelerated thermal cycles.",
    summaryBn:
      "দক্ষিণ এশিয়ার আর্দ্র জলবায়ুতে ৩৩% দক্ষতাসম্পন্ন পেরভস্কাইট-সিলিকন সোলার সেলের স্থায়িত্ব বাড়ানোর নতুন এনক্যাপসুলেশন পদ্ধতি।",
    sourceLanguage: "en",
    tags: ["Physics", "Climate", "Energy"],
    status: "submitted",
    daysAgo: 1,
    sourceUrl: "https://okkhor.io/papers/perovskite-tropical-stability",
  },
  {
    id: "33333333-3333-4333-8333-333333330202",
    scholarIndex: 0,
    title: "Astronomical Tables of 17th-Century Bengal Almanac Manuscripts",
    abstract:
      "Digitized Siddhanta ephemerides from Vikrampur preserve lunar-eclipse algorithms cross-referenced with Persian zij treatises.",
    summaryBn:
      "সপ্তদশ শতাব্দীর বিক্রমপুরের পঞ্জিকা পুঁথিতে সংরক্ষিত জ্যোতির্বিদ্যা ও চন্দ্রগ্রহণ গণনার পদ্ধতির তুলনামূলক ইতিহাস।",
    sourceLanguage: "en",
    tags: ["History", "Math", "Manuscript"],
    status: "under_review",
    daysAgo: 2,
    sourceUrl: "https://okkhor.io/papers/bengal-almanac-astronomy",
  },
];

function isoOffsetDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * A published `members_only` episode (audit F1). The demo set otherwise ships only `free` episodes,
 * so the paid content-lock path could not be exercised in dev: a free/anonymous viewer sees the
 * lock on `/archive/{researchItemId}` while an active member can watch it end to end.
 *
 * It is delivered through the gated HLS broker — a `members_only` episode may not carry a directly
 * fetchable file URL (`assertPublishableEpisode`). The seed therefore transcodes the bundled launch
 * clip into an HLS ladder in object storage and points the episode at its master playlist. Override
 * the source clip with `SEED_GATED_VIDEO_PATH`; the ladder needs `ffmpeg` and a reachable store.
 */
const DEMO_GATED_EPISODE_ID = "2b3c4d5e-6f70-4a81-9b02-c3d4e5f60719";
const DEMO_GATED_SOURCE_PATH =
  process.env.SEED_GATED_VIDEO_PATH?.trim() ||
  join(process.cwd(), "public", "media", "first-episode.mp4");
const DEMO_GATED_OUTPUT_PREFIX = `media/demo/${DEMO_GATED_EPISODE_ID}/hls`;
const DEMO_GATED_CAPTIONS_EN = "/captions/first-episode.en.vtt";
const DEMO_GATED_CAPTIONS_BN = "/captions/first-episode.bn.vtt";

/** Content types for the ladder's outputs; anything else is an opaque binary. */
const LADDER_CONTENT_TYPES: Record<string, string> = {
  ".m3u8": "application/vnd.apple.mpegurl",
  ".ts": "video/mp2t",
  ".m4s": "video/iso.segment",
};

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: "ignore" });

    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}.`)),
    );
  });
}

/** Recursively lists every file beneath `dir`, as POSIX keys relative to `dir`. */
async function walkFiles(dir: string, base = dir): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(dir, entry.name);

      return entry.isDirectory()
        ? walkFiles(path, base)
        : Promise.resolve([relative(base, path).split(sep).join("/")]);
    }),
  );

  return nested.flat();
}

/**
 * Transcodes the bundled launch clip into an HLS ladder and writes it to object storage, using the
 * same `buildHlsTranscodeArgs` ladder and content types as the production transcode pipeline, so
 * the gated broker serves the demo identically to a real title. Returns the master playlist key.
 */
async function materializeGatedEpisodeLadder(sourcePath: string): Promise<string> {
  const store = getObjectStore();
  const sourceBytes = await readFile(sourcePath);
  const workDir = await mkdtemp(join(tmpdir(), "okkhor-seed-hls-"));

  try {
    const inputPath = join(workDir, `source${extname(sourcePath) || ".mp4"}`);
    await writeFile(inputPath, sourceBytes);

    const outputDir = join(workDir, "hls");
    await mkdir(outputDir, { recursive: true });
    await runFfmpeg(buildHlsTranscodeArgs({ inputPath, outputDir }));

    for (const file of await walkFiles(outputDir)) {
      const contentType =
        LADDER_CONTENT_TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";

      await store.putObject(
        `${DEMO_GATED_OUTPUT_PREFIX}/${file}`,
        await readFile(join(outputDir, file)),
        contentType,
      );
    }
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }

  return `${DEMO_GATED_OUTPUT_PREFIX}/master.m3u8`;
}

export async function seedDemo(): Promise<{
  users: number;
  monographs: number;
  episodes: number;
  sessions: number;
  threads: number;
}> {
  const pool = getSharedPostgresPool();
  const now = new Date().toISOString();
  const passwordHash = await hash(DEMO_PASSWORD, 10);

  const userIds: string[] = [];

  for (const user of DEMO_USERS) {
    const res = await pool.query<{ id: string }>(
      `INSERT INTO auth_users (
         id, email, email_verified_at, phone_number, display_name, locale, roles,
         created_at, updated_at, password_updated_at, password_hash
       ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $8, $8, $9)
       -- Uniqueness is kind-scoped since the staff migration (spec §3.4): a staff address may
       -- co-exist with a member one, so the arbiter is (lower(email), account_kind) and every demo
       -- user is a member.
       ON CONFLICT (lower(email), account_kind) DO UPDATE SET
         phone_number = EXCLUDED.phone_number,
         display_name = EXCLUDED.display_name,
         locale = EXCLUDED.locale,
         roles = EXCLUDED.roles,
         password_hash = EXCLUDED.password_hash,
         password_updated_at = EXCLUDED.password_updated_at,
         updated_at = EXCLUDED.updated_at
       RETURNING id`,
      [
        user.id,
        user.email,
        now,
        user.phoneNumber,
        user.displayName,
        user.locale,
        JSON.stringify(user.roles),
        now,
        passwordHash,
      ],
    );
    const actualId = res.rows[0].id;
    userIds.push(actualId);

    if (user.verificationId) {
      await pool.query(
        `INSERT INTO scholar_verifications (
           id, applicant_id, status, display_name, degrees, affiliations,
           portfolio, specializations, languages, submitted_at, reviewed_at,
           reviewed_by, review_note, created_at, updated_at
         ) VALUES (
           $1, $2, 'approved', $3, $4::jsonb, $5::jsonb,
           $6, $7::jsonb, $8::jsonb, $9, $9,
           $2, 'Verified founding Okkhor scholar.', $9, $9
         )
         ON CONFLICT (applicant_id) DO UPDATE SET
           status = 'approved',
           display_name = EXCLUDED.display_name,
           degrees = EXCLUDED.degrees,
           affiliations = EXCLUDED.affiliations,
           specializations = EXCLUDED.specializations,
           languages = EXCLUDED.languages,
           updated_at = EXCLUDED.updated_at`,
        [
          user.verificationId,
          actualId,
          user.displayName,
          JSON.stringify(user.degrees),
          JSON.stringify(user.affiliations),
          user.portfolio,
          JSON.stringify(user.specializations),
          JSON.stringify(user.languages),
          now,
        ],
      );
    }
  }

  const [miriamId, elenaId, arnabId, nadiaId] = userIds;
  const scholarIds = [miriamId, elenaId, arnabId];

  // Monographs (12 published + 2 in review queue)
  for (const item of DEMO_MONOGRAPHS) {
    const authorId = scholarIds[item.scholarIndex];
    const ts = isoOffsetDays(-item.daysAgo);
    const publishedAt = item.status === "published" ? ts : null;

    await pool.query(
      `INSERT INTO content_items (
         id, title, abstract, summary_bn, source_language, tags, status,
         author_id, source_url, created_at, updated_at, submitted_at,
         reviewed_at, reviewed_by, published_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6::jsonb, $7,
         $8, $9, $10, $10, $10,
         $11, $12, $13
       )
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         abstract = EXCLUDED.abstract,
         summary_bn = EXCLUDED.summary_bn,
         tags = EXCLUDED.tags,
         status = EXCLUDED.status,
         author_id = EXCLUDED.author_id,
         published_at = EXCLUDED.published_at,
         updated_at = EXCLUDED.updated_at`,
      [
        item.id,
        item.title,
        item.abstract,
        item.summaryBn,
        item.sourceLanguage,
        JSON.stringify(item.tags),
        item.status,
        authorId,
        item.sourceUrl,
        ts,
        item.status === "published" ? ts : null,
        item.status === "published" ? miriamId : null,
        publishedAt,
      ],
    );
  }

  // One published members_only episode, linked to the first monograph, so the paid content-lock
  // path is exercisable: free/anonymous viewers see the lock, active members can watch it.
  const gatedItemId = DEMO_MONOGRAPHS[0].id;
  const episodeTs = isoOffsetDays(-3);

  // A `members_only` episode may not carry a directly fetchable file URL
  // (`assertPublishableEpisode`), so transcode the launch clip into a gated HLS ladder and point
  // the episode at its master playlist served through the broker.
  const gatedMasterKey = await materializeGatedEpisodeLadder(DEMO_GATED_SOURCE_PATH);

  await pool.query(
    `INSERT INTO episodes (
       id, research_item_id, title, narration_language, video_provider, video_reference,
       duration_seconds, access_level, status, discipline, notes_en, notes_bn, editorial_brief,
       approved_by, published_at, reviewed_at, created_at, updated_at
     ) VALUES (
       $1, $2, $3, 'en', 'hls', $4,
       15, 'members_only', 'published', $5, $6, $7, $8,
       $9, $10::timestamptz, $10::timestamptz, $10::timestamptz, $10::timestamptz
     )
     ON CONFLICT (id) DO UPDATE SET
       research_item_id = EXCLUDED.research_item_id,
       title = EXCLUDED.title,
       video_provider = EXCLUDED.video_provider,
       video_reference = EXCLUDED.video_reference,
       duration_seconds = EXCLUDED.duration_seconds,
       access_level = EXCLUDED.access_level,
       status = EXCLUDED.status,
       discipline = EXCLUDED.discipline,
       notes_en = EXCLUDED.notes_en,
       notes_bn = EXCLUDED.notes_bn,
       editorial_brief = EXCLUDED.editorial_brief,
       approved_by = EXCLUDED.approved_by,
       published_at = EXCLUDED.published_at,
       reviewed_at = EXCLUDED.reviewed_at,
       updated_at = EXCLUDED.updated_at`,
    [
      DEMO_GATED_EPISODE_ID,
      gatedItemId,
      "Members' Deep Dive: Reading the Vellum Under Multispectral Light",
      gatedMasterKey,
      "Manuscript Studies",
      "A members-only walkthrough of the multispectral imaging pipeline behind the monograph: raking-light capture, folio flattening, and the vowel-ligature reconstructions the paper's claims rest on.",
      "দশম-একাদশ শতাব্দীর তালপাতার পুঁথিতে মাল্টিস্পেকট্রাল ইমেজিং প্রয়োগের ধাপে ধাপে বিশ্লেষণ — আলো-ছায়া ক্যাপচার, পুঁথি সমতলকরণ থেকে গবেষণাপত্রে বর্ণিত স্বরবর্ণের যুক্তাক্ষর পুনর্গঠন পর্যন্ত সদস্যদের জন্য বিশেষ আলোচনা।",
      "Findings: multispectral capture resolves vowel ligatures invisible to the naked eye. Why it matters: it makes the monograph's vowel-shift claims auditable. What remains uncertain: how far the scribal hand diverges between the Varendra and Vanga regions.",
      miriamId,
      episodeTs,
    ],
  );

  await pool.query("DELETE FROM episode_caption_tracks WHERE episode_id = $1", [
    DEMO_GATED_EPISODE_ID,
  ]);

  for (const [language, reference] of [
    ["en", DEMO_GATED_CAPTIONS_EN],
    ["bn", DEMO_GATED_CAPTIONS_BN],
  ] as const) {
    await pool.query(
      `INSERT INTO episode_caption_tracks (episode_id, language, asset_id, provider_reference)
       VALUES ($1, $2, NULL, $3)`,
      [DEMO_GATED_EPISODE_ID, language, reference],
    );
  }

  // 4 Upcoming Journal Club Sessions + RSVPs
  const demoSessions = [
    {
      id: "44444444-4444-4444-8444-444444440101",
      hostId: miriamId,
      itemId: DEMO_MONOGRAPHS[0].id,
      title: "Reading Charyapada & Pala Copper Plates Live",
      description:
        "Interactive walkthrough of multispectral folio scans and Proto-Bengali vowel shifts with Q&A in Bangla and English.",
      scheduledAt: isoOffsetDays(2),
      durationMinutes: 60,
      location: "Okkhor Live Room · Dhaka (GMT+6)",
    },
    {
      id: "44444444-4444-4444-8444-444444440102",
      hostId: elenaId,
      itemId: DEMO_MONOGRAPHS[1].id,
      title: "Journal Club: Surface Codes & Fault-Tolerant Qubits",
      description:
        "Deep dive into logical error thresholds and photonic interconnects with worked examples for university physics learners.",
      scheduledAt: isoOffsetDays(5),
      durationMinutes: 75,
      location: "Okkhor Live Room · Global Stream",
    },
    {
      id: "44444444-4444-4444-8444-444444440103",
      hostId: arnabId,
      itemId: DEMO_MONOGRAPHS[2].id,
      title: "Bangla NLP & Low-Resource Tokenization Workshop",
      description:
        "Hands-on discussion comparing subword vocabularies for modern Bangla, Pali, and Sylheti Nagri archives.",
      scheduledAt: isoOffsetDays(9),
      durationMinutes: 60,
      location: "Okkhor Live Room · Dhaka (GMT+6)",
    },
    {
      id: "44444444-4444-4444-8444-444444440104",
      hostId: elenaId,
      itemId: DEMO_MONOGRAPHS[3].id,
      title: "Sundarbans LoRaWAN Climate Telemetry Debrief",
      description:
        "Reviewing cyclone resilience field data from 64 salinity and tidal gauges across the Bengal delta.",
      scheduledAt: isoOffsetDays(14),
      durationMinutes: 45,
      location: "Okkhor Live Room · Dhaka (GMT+6)",
    },
  ];

  for (const s of demoSessions) {
    await pool.query(
      `INSERT INTO journal_club_sessions (
         id, host_id, research_item_id, title, description, scheduled_at,
         duration_minutes, location, status, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'scheduled', $9, $9)
       ON CONFLICT (id) DO UPDATE SET
         host_id = EXCLUDED.host_id,
         research_item_id = EXCLUDED.research_item_id,
         title = EXCLUDED.title,
         description = EXCLUDED.description,
         scheduled_at = EXCLUDED.scheduled_at,
         status = 'scheduled',
         updated_at = EXCLUDED.updated_at`,
      [s.id, s.hostId, s.itemId, s.title, s.description, s.scheduledAt, s.durationMinutes, s.location, now],
    );

    for (const [idx, memberId] of [nadiaId, miriamId, arnabId].entries()) {
      await pool.query(
        `INSERT INTO session_rsvps (id, session_id, member_id, status, created_at, updated_at)
         VALUES ($1, $2, $3, 'going', $4, $4)
         ON CONFLICT (session_id, member_id) DO UPDATE SET status = 'going', updated_at = EXCLUDED.updated_at`,
        [`44444444-4444-4444-8444-444444449${idx}${s.id.slice(-2)}`, s.id, memberId, now],
      );
    }
  }

  // 5 Community Threads + Replies + Upvotes
  const demoThreads = [
    {
      id: "55555555-5555-4555-8555-555555550101",
      authorId: miriamId,
      title: "Proto-Bengali Vowel Ligatures in 11th-Century Pala Copper Plates",
      body: "Has anyone compared the medial vowel marks in the Dinajpur charters with the earliest Charyapada palm-leaf folios? Sharing high-contrast crops in this week's session.",
      category: "Linguistics",
      hoursAgo: 4,
      reply: {
        id: "55555555-5555-4555-8555-555555551101",
        authorId: arnabId,
        body: "Yes! Our optical alignment run showed a consistent stroke angle shift between eastern and northern Varendra scribes.",
      },
    },
    {
      id: "55555555-5555-4555-8555-555555550102",
      authorId: arnabId,
      title: "চর্যাপদের ভাষাতত্ত্ব ও আধুনিক বাংলা সাহিত্যের সংযোগ",
      body: "প্রাচীন বাংলা পুঁথির ছন্দ ও রূপতত্ত্ব কীভাবে আধুনিক বাংলা গবেষণাপত্রের পরিভাষা গঠনে প্রভাব ফেলেছে — আপনাদের পর্যবেক্ষণ শেয়ার করুন।",
      category: "Bangla Studies",
      hoursAgo: 8,
      reply: {
        id: "55555555-5555-4555-8555-555555551102",
        authorId: nadiaId,
        body: "অসাধারণ আলোচনা! দ্বিভাষিক সারসংক্ষেপগুলো আমাদের বিশ্ববিদ্যালয়ের শিক্ষার্থীদের জন্য খুব সহায়ক হচ্ছে।",
      },
    },
    {
      id: "55555555-5555-4555-8555-555555550103",
      authorId: elenaId,
      title: "Fault-Tolerant Surface Codes vs. qLDPC Architectures for Cryogenic Clusters",
      body: "For readers following the Quantum Revolution monograph: which decoder latency trade-offs matter most when scaling beyond 1,000 physical qubits?",
      category: "Physics",
      hoursAgo: 14,
      reply: {
        id: "55555555-5555-4555-8555-555555551103",
        authorId: miriamId,
        body: "The Bangla comprehension guide on syndrome extraction made the threshold plot much clearer for non-specialists.",
      },
    },
    {
      id: "55555555-5555-4555-8555-555555550104",
      authorId: nadiaId,
      title: "Sundarbans Salinity Telemetry: Open Dataset Format Recommendations",
      body: "Should our deltaic climate sensor working group publish hourly NetCDF snapshots alongside CSV summaries for undergraduate lab courses?",
      category: "Climate",
      hoursAgo: 26,
      reply: {
        id: "55555555-5555-4555-8555-555555551104",
        authorId: elenaId,
        body: "Publishing both NetCDF and lightweight daily CSV rolls keeps classroom notebooks fast even on mobile connections.",
      },
    },
    {
      id: "55555555-5555-4555-8555-555555550105",
      authorId: arnabId,
      title: "Benchmarking Bangla Scientific Summarization Models",
      body: "Collecting domain-expert feedback on terminology consistency when translating quantum optics and molecular genetics abstracts into natural Bangla.",
      category: "AI & NLP",
      hoursAgo: 36,
      reply: {
        id: "55555555-5555-4555-8555-555555551105",
        authorId: elenaId,
        body: "Keeping English technical terms in parentheses on first mention has worked best in our peer reviews.",
      },
    },
  ];

  for (const t of demoThreads) {
    const createdAt = new Date(Date.now() - t.hoursAgo * 3600 * 1000).toISOString();
    await pool.query(
      `INSERT INTO community_threads (
         id, author_id, title, body, category, moderation_state, locked, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, 'visible', false, $6, $6)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         body = EXCLUDED.body,
         category = EXCLUDED.category,
         updated_at = EXCLUDED.updated_at`,
      [t.id, t.authorId, t.title, t.body, t.category, createdAt],
    );

    await pool.query(
      `INSERT INTO community_replies (
         id, thread_id, author_id, body, moderation_state, created_at
       ) VALUES ($1, $2, $3, $4, 'visible', $5)
       ON CONFLICT (id) DO UPDATE SET body = EXCLUDED.body`,
      [t.reply.id, t.id, t.reply.authorId, t.reply.body, now],
    );

    for (const voterId of [miriamId, elenaId, arnabId, nadiaId]) {
      await pool.query(
        `INSERT INTO community_thread_votes (thread_id, voter_id, value, created_at, updated_at)
         VALUES ($1, $2, 1, $3, $3)
         ON CONFLICT (thread_id, voter_id) DO UPDATE SET value = 1, updated_at = EXCLUDED.updated_at`,
        [t.id, voterId, now],
      );
    }
  }

  // Saved items for demo learner
  for (const item of DEMO_MONOGRAPHS.slice(0, 3)) {
    await pool.query(
      `INSERT INTO saved_items (user_id, item_id, saved_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, item_id) DO NOTHING`,
      [nadiaId, item.id, now],
    );
  }

  // Revenue ledger, admin tasks, announcements, operational calendar
  const revenueRows = [
    ["66666666-6666-4666-8666-666666660101", "University Archive Institutional Subscription", "subscription", 48000, "settled", -18],
    ["66666666-6666-4666-8666-666666660102", "Charyapada Special Monograph Edition", "episode", 18500, "settled", -10],
    ["66666666-6666-4666-8666-666666660103", "Deltaic Climate Open-Science Fellowship Grant", "sponsorship", 75000, "settled", -5],
    ["66666666-6666-4666-8666-666666660104", "Bangla STEM Curriculum Licensing Batch", "licensing", 24000, "pending", -1],
  ] as const;

  for (const [id, label, source, amount, status, days] of revenueRows) {
    const ts = isoOffsetDays(days);
    await pool.query(
      `INSERT INTO revenue_entries (id, label, source, amount, status, recorded_by, recorded_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
       ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, amount = EXCLUDED.amount, status = EXCLUDED.status`,
      [id, label, source, amount, status, miriamId, ts],
    );
  }

  const taskRows = [
    ["77777777-7777-4777-8777-777777770101", "Review Perovskite Solar Cell Bangla summary", "Verify technical terminology before publishing.", "high", "in_progress", "editorial", 3],
    ["77777777-7777-4777-8777-777777770102", "Confirm Mainamati Journal Club slide deck", "Check high-resolution terracotta plaque citations.", "medium", "todo", "sessions", 5],
    ["77777777-7777-4777-8777-777777770103", "Audit monthly BDT institutional settlement ledger", "Reconcile pending curriculum licensing invoice.", "low", "todo", "finance", 7],
  ] as const;

  for (const [id, title, description, priority, status, category, dueDays] of taskRows) {
    await pool.query(
      `INSERT INTO admin_tasks (
         id, title, description, assignee_id, assignee_name, priority, status,
         category, due_at, created_by, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, 'Dr. Miriam Gault', $5, $6, $7, $8, $4, $9, $9)
       ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, status = EXCLUDED.status, updated_at = EXCLUDED.updated_at`,
      [id, title, description, miriamId, priority, status, category, isoOffsetDays(dueDays).slice(0, 10), now],
    );
  }

  await pool.query(
    `INSERT INTO announcements (id, title, body, segment, channel, status, created_by, created_at, updated_at)
     VALUES (
       '88888888-8888-4888-8888-888888880101',
       'Welcome to the Illuminated Bilingual Research Archive',
       'Explore 12 newly curated monographs with synchronized Bangla comprehension guides and upcoming Journal Club sessions.',
       'all', 'in_app', 'published', $1, $2, $2
     )
     ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, updated_at = EXCLUDED.updated_at`,
    [miriamId, now],
  );

  // Seed welcome inbox notifications for demo users + any existing users (e.g. bootstrap admin)
  const existingUsers = await pool.query<{ id: string }>(`SELECT id FROM auth_users LIMIT 25`);
  for (const row of existingUsers.rows) {
    await pool.query(
      `INSERT INTO notifications (id, recipient_id, type, title, body, href, dedupe_key, created_at)
       VALUES ($1, $2, 'announcement', $3, $4, '/archive', 'demo-welcome-archive', $5)
       ON CONFLICT (recipient_id, dedupe_key) DO NOTHING`,
      [
        `99999999-9999-4999-8999-${row.id.replace(/-/g, "").slice(-12)}`,
        row.id,
        "12 Curated Monographs Ready in the Master Archive",
        "Browse bilingual EN/BN research guides, verified scholars, and upcoming Journal Club sessions.",
        now,
      ],
    );
  }

  return {
    users: DEMO_USERS.length,
    monographs: DEMO_MONOGRAPHS.length,
    episodes: 1,
    sessions: demoSessions.length,
    threads: demoThreads.length,
  };
}

if (require.main === module) {
  seedDemo()
    .then((summary) => {
      console.log(
        `Seeded Okkhor demo dataset: ${summary.users} users (3 scholars + 1 learner), ${summary.monographs} monographs (12 published + 2 review queue), ${summary.episodes} members-only episode, ${summary.sessions} upcoming sessions, ${summary.threads} discussions.`,
      );
    })
    .catch((error: unknown) => {
      console.error("Failed to seed Okkhor demo dataset.");
      console.error(error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeSharedPostgresPool();
    });
}
