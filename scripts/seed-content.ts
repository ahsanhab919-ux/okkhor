import type { ResearchItem } from "../src/modules/content/domain/content-types";
import { getContentRepository } from "../src/modules/content/infrastructure/content-repository";
import { closeSharedPostgresPool } from "../src/modules/platform/infrastructure/postgres-config";

const now = new Date().toISOString();

/**
 * Illustrative development content. These items are hand-authored placeholders used to
 * exercise the read path locally; they are not real research records and carry no citation.
 * `createItem` upserts by id, so re-running the seed is safe.
 */
const seedItems: ResearchItem[] = [
  {
    id: "7c9f4b2e-0d3a-4c58-9f21-1a2b3c4d5e6f",
    title: "Sediment cores reveal rapid shifts in ocean circulation",
    abstract:
      "Illustrative record: layered sediment cores from the continental slope preserve a high-resolution archive of past sea-surface temperature and deep-water circulation. Alternating dark and light bands track changes in ice volume and current strength, offering a dated sequence for comparing abrupt climate events across regions.",
    summaryBn:
      "মহাদেশীয় ঢাল থেকে সংগৃহীত পলির স্তরগুলোতে সমুদ্রপৃষ্ঠের তাপমাত্রা ও গভীর পানির স্রোতের পরিবর্তনের একটি সূক্ষ্ম রেকর্ড সংরক্ষিত থাকে। গাঢ় ও হালকা স্তরের পর্যায়ক্রম বরফের পরিমাণ ও স্রোতের শক্তি নির্দেশ করে, যা বিভিন্ন অঞ্চলের আকস্মিক জলবায়ু পরিবর্তন তুলনা করার জন্য একটি সময়নির্ধারিত ধারা তৈরি করে।",
    sourceLanguage: "en",
    tags: ["climate", "oceanography"],
    status: "published",
    publishedAt: "2026-02-10T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "3d5e7a91-6b24-4f8c-8a13-9c0d1e2f3a4b",
    title: "Teaching computational literacy alongside historical method",
    abstract:
      "Illustrative discussion: university departments often separate computational skills from historical and philological training. This note argues that integrating data literacy with manuscript and archival study improves both source criticism and reproducibility, and sketches a sequencing model for undergraduate curricula in South Asia.",
    summaryBn:
      "বিশ্ববিদ্যালয়ের বিভাগগুলো প্রায়ই কম্পিউটেশনাল দক্ষতা ও ঐতিহাসিক-দার্শনিক প্রশিক্ষণকে আলাদা রাখে। এই নিবন্ধে যুক্তি দেওয়া হয়েছে, তথ্যজ্ঞান (ডেটা লিটারেসি) পাণ্ডুলিপি ও আর্কাইভ অধ্যয়নের সঙ্গে একীভূত করলে উৎস-সমালোচনা এবং পুনরুৎপাদনযোগ্যতা—দুটোই উন্নত হয়; সাথে দক্ষিণ এশিয়ার স্নাতক পাঠ্যক্রম সাজানোর একটি ধাপভিত্তিক মডেলও প্রস্তাব করা হয়েছে।",
    sourceLanguage: "en",
    tags: ["education", "ai-society"],
    status: "published",
    publishedAt: "2026-01-22T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "5a1c8e73-2f46-4d90-b7c5-6e8f9a0b1c2d",
    title: "Reconstructing urban knowledge systems from excavation records",
    abstract:
      "Illustrative record: archaeological evidence of standardized weights, drainage, and street grids suggests a codified approach to urban measurement. Re-examining excavation reports lets us compare engineering literacy across contemporaneous settlements without over-relying on trade-route explanations.",
    summaryBn:
      "আদর্শায়িত ওজন, নিষ্কাশনব্যবস্থা ও রাস্তার জালিকার প্রত্নতাত্ত্বিক প্রমাণ থেকে ইঙ্গিত মেলে যে নগর-পরিমাপের একটি সুসংহত পদ্ধতি প্রচলিত ছিল। খনন-প্রতিবেদন নতুন করে বিশ্লেষণ করলে বাণিজ্যপথের ব্যাখ্যার উপর অতিরিক্ত নির্ভর না করেই সমসাময়িক জনবসতিগুলোর প্রকৌশল-সাক্ষরতা তুলনা করা সম্ভব হয়।",
    sourceLanguage: "en",
    tags: ["archaeology", "history-of-science"],
    status: "published",
    publishedAt: "2026-03-05T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "9e2b6d48-7c13-4a5f-8b90-2d3e4f5a6b7c",
    title: "Draft: mapping regional archive coverage",
    abstract:
      "Illustrative draft: an inventory of which regional archives have digitized holdings, used to plan future comprehension coverage. Not published yet, so it must not appear in the list.",
    summaryBn:
      "খসড়া: কোন কোন আঞ্চলিক আর্কাইভের সংগ্রহ ডিজিটাল করা হয়েছে তার একটি তালিকা, ভবিষ্যতের কভারেজ পরিকল্পনার জন্য। এটি এখনো প্রকাশিত নয়, তাই তালিকায় দেখা যাবে না।",
    sourceLanguage: "en",
    tags: ["meta"],
    status: "draft",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e01",
    title: "Quantum error correction with surface-code logical qubits",
    abstract:
      "Illustrative record: a distance-7 surface code suppresses the logical error rate below the physical threshold across a superconducting qubit grid. Repeated syndrome extraction indicates that scaling the code distance is a practical route toward fault-tolerant computation.",
    summaryBn:
      "সাত-দূরত্বের সারফেস কোড ব্যবহার করে যৌক্তিক ত্রুটির হার ভৌত প্রান্তসীমার নিচে নামিয়ে আনা হয়েছে। বারবার সিন্ড্রোম পরিমাপ দেখায়, কোডের দূরত্ব বাড়ালেই ত্রুটি-সহনশীল গণনার দিকে এগোনো সম্ভব।",
    sourceLanguage: "en",
    tags: ["quantum-computing", "physics"],
    status: "published",
    publishedAt: "2026-02-24T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e02",
    title: "Entanglement distribution across metropolitan fibre links",
    abstract:
      "Illustrative record: polarization-entangled photon pairs are distributed over deployed telecom fibre with a repeater-free reach of ninety kilometres. Measured Bell violations remain stable across day-night thermal swings.",
    summaryBn:
      "নগর-পরিসরের টেলিকম ফাইবারে নব্বই কিলোমিটার পর্যন্ত পোলারাইজেশন-এনট্যাঙ্গলড ফোটন জোড়া বিতরণ করা হয়েছে। দিন-রাতের তাপমাত্রার তারতম্যেও বেল-অসমতার পরিমাপ স্থিতিশীল থেকেছে।",
    sourceLanguage: "en",
    tags: ["quantum-computing", "telecom"],
    status: "published",
    publishedAt: "2026-01-15T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e03",
    title: "Phonological drift in eastern Bengali dialects",
    abstract:
      "Illustrative record: a corpus of field recordings traces systematic vowel shifts across four eastern Bengali dialect clusters. The drift patterns align with historical migration routes rather than modern administrative borders.",
    summaryBn:
      "মাঠ-রেকর্ডিংয়ের একটি করপাসে পূর্ব বাংলার চারটি উপভাষা-গুচ্ছে সুস্পষ্ট স্বরধ্বনি পরিবর্তনের ধারা পাওয়া গেছে। এই পরিবর্তন আধুনিক প্রশাসনিক সীমানার বদলে ঐতিহাসিক অভিবাসনপথের সাথে মিলে যায়।",
    sourceLanguage: "en",
    tags: ["linguistics", "bangla-studies"],
    status: "published",
    publishedAt: "2025-12-08T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e04",
    title: "Multispectral imaging of damaged palm-leaf manuscripts",
    abstract:
      "Illustrative record: multispectral capture recovers faded ink from water-damaged palm-leaf folios where visible light fails. The recovered text extends a known eleventh-century chronicle by several folios.",
    summaryBn:
      "বহু-বর্ণালী ইমেজিংয়ের মাধ্যমে পানিতে ক্ষতিগ্রস্ত তালপাতার পাণ্ডুলিপি থেকে মিটে যাওয়া কালি ফিরিয়ে আনা হয়েছে, যেখানে সাধারণ আলো ব্যর্থ হয়। উদ্ধার হওয়া পাঠ একটি পরিচিত একাদশ শতকের বিবরণীর কয়েকটি অতিরিক্ত পাতা যোগ করে।",
    sourceLanguage: "en",
    tags: ["linguistics", "archaeology"],
    status: "published",
    publishedAt: "2025-11-19T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e05",
    title: "Base editing reduces off-target mutations in primary T cells",
    abstract:
      "Illustrative record: a cytosine base editor lowers unintended edits by an order of magnitude in primary human T cells. Whole-genome sequencing shows no enrichment at predicted guide-adjacent sites.",
    summaryBn:
      "সাইটোসিন বেস এডিটর ব্যবহার করে প্রাথমিক মানব টি-কোষে অনিচ্ছাকৃত সম্পাদনা এক ক্রম কমিয়ে আনা হয়েছে। সম্পূর্ণ জিনোম সিকোয়েন্সিংয়ে পূর্বানুমানকৃত স্থানগুলিতে কোনো অতিরিক্ত পরিবর্তন পাওয়া যায়নি।",
    sourceLanguage: "en",
    tags: ["genetics", "health"],
    status: "published",
    publishedAt: "2026-03-02T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e06",
    title: "Single-cell atlases of the developing human cortex",
    abstract:
      "Illustrative record: single-cell profiling maps progenitor lineages across the second trimester of cortical development. The atlas resolves transitional states that bulk sequencing averages out.",
    summaryBn:
      "একক-কোষ প্রোফাইলিংয়ের মাধ্যমে কর্টেক্স বিকাশের দ্বিতীয় ত্রৈমাসিকে পূর্বসূরি কোষের বংশধারা ম্যাপ করা হয়েছে। এই অ্যাটলাস এমন মধ্যবর্তী অবস্থাগুলি চিহ্নিত করে যা সামগ্রিক সিকোয়েন্সিংয়ে হারিয়ে যায়।",
    sourceLanguage: "en",
    tags: ["neuroscience", "genetics"],
    status: "published",
    publishedAt: "2026-02-11T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e07",
    title: "Retrieval-augmented generation for low-resource languages",
    abstract:
      "Illustrative record: pairing a compact retrieval index with an instruction-tuned model improves factual accuracy in low-resource languages. Grounding generations in retrieved passages cuts fabricated citations sharply.",
    summaryBn:
      "একটি ছোট রিট্রিভাল ইনডেক্স ও নির্দেশ-প্রশিক্ষিত মডেল একসাথে ব্যবহার করে স্বল্প-সম্পদ ভাষায় তথ্যগত নির্ভুলতা বেড়েছে। উদ্ধৃত অনুচ্ছেদে ভিত্তি করলে বানোয়াট তথ্যসূত্র উল্লেখযোগ্যভাবে কমে যায়।",
    sourceLanguage: "en",
    tags: ["llms", "ai"],
    status: "published",
    publishedAt: "2026-03-08T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e08",
    title: "Evaluating hallucination rates in clinical language models",
    abstract:
      "Illustrative record: a clinician-reviewed benchmark measures unsupported claims across clinical question-answering tasks. Confidence calibration, not model size, predicts which answers can be trusted.",
    summaryBn:
      "চিকিৎসক-পর্যালোচিত একটি বেঞ্চমার্কে ক্লিনিক্যাল প্রশ্নোত্তরে অসমর্থিত দাবির হার মাপা হয়েছে। মডেলের আকার নয়, বরং আত্মবিশ্বাসের ক্রমাঙ্কনই নির্ধারণ করে কোন উত্তর বিশ্বাসযোগ্য।",
    sourceLanguage: "en",
    tags: ["llms", "health"],
    status: "published",
    publishedAt: "2026-01-29T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e09",
    title: "Sleep-dependent consolidation of motor memory",
    abstract:
      "Illustrative record: overnight polysomnography links spindle density to next-day retention of a fine motor task. Targeted auditory stimulation during slow-wave sleep modestly improves recall.",
    summaryBn:
      "রাতের ঘুম-রেকর্ডিংয়ে স্পিন্ডলের ঘনত্ব ও পরদিনের সূক্ষ্ম মোটর-দক্ষতা মনে রাখার মধ্যে সম্পর্ক পাওয়া গেছে। গভীর ঘুমে লক্ষ্যভিত্তিক শব্দ-উদ্দীপনা স্মৃতি ফিরিয়ে আনায় সামান্য উন্নতি আনে।",
    sourceLanguage: "en",
    tags: ["neuroscience"],
    status: "published",
    publishedAt: "2025-11-03T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e0a",
    title: "Self-supervised pretraining for small medical imaging datasets",
    abstract:
      "Illustrative record: contrastive pretraining on unlabelled scans lifts downstream lesion detection when labels are scarce. Gains persist after controlling for scanner and acquisition differences.",
    summaryBn:
      "লেবেলহীন স্ক্যানে কন্ট্রাস্টিভ প্রি-ট্রেনিং করলে, লেবেল কম থাকা সত্ত্বেও রোগনির্ণয়ের সক্ষমতা বেড়েছে। স্ক্যানার ও অ্যাকুইজিশনের পার্থক্য নিয়ন্ত্রণ করার পরেও এই লাভ টিকে থাকে।",
    sourceLanguage: "en",
    tags: ["computer-vision", "health"],
    status: "published",
    publishedAt: "2026-02-02T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e0b",
    title: "Efficient attention for long-context document understanding",
    abstract:
      "Illustrative record: a block-sparse attention variant matches dense baselines on long-document tasks at a fraction of the compute. Memory scales sub-linearly with sequence length.",
    summaryBn:
      "একটি ব্লক-স্পার্স অ্যাটেনশন পদ্ধতি দীর্ঘ নথির কাজে সম্পূর্ণ অ্যাটেনশনের সমান ফল দেয়, অথচ অনেক কম গণনা খরচ করে। মেমরি ব্যবহার ক্রমদৈর্ঘ্যের সাথে সাব-লিনিয়ারভাবে বাড়ে।",
    sourceLanguage: "en",
    tags: ["deep-learning", "llms"],
    status: "published",
    publishedAt: "2026-01-08T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e0c",
    title: "Approximation algorithms for large-scale facility location",
    abstract:
      "Illustrative record: a primal-dual rounding scheme yields a constant-factor guarantee for facility location on graphs with millions of nodes. The method parallelizes across commodity clusters.",
    summaryBn:
      "লক্ষ-লক্ষ নোডের গ্রাফে সুবিধা-স্থান নির্ধারণের সমস্যার জন্য একটি প্রাইমাল-ডুয়াল রাউন্ডিং পদ্ধতি ধ্রুবক-গুণকের নিশ্চয়তা দেয়। পদ্ধতিটি সাধারণ ক্লাস্টারে সমান্তরালভাবে চালানো যায়।",
    sourceLanguage: "en",
    tags: ["algorithms"],
    status: "published",
    publishedAt: "2025-10-21T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e0d",
    title: "Streaming graph partitioning under memory constraints",
    abstract:
      "Illustrative record: a single-pass streaming partitioner maintains balanced cuts while holding only a bounded fraction of the graph in memory. Quality stays within a few percent of offline methods.",
    summaryBn:
      "এক-পাস স্ট্রিমিং পার্টিশনার গ্রাফের সামান্য অংশ মেমরিতে রেখেই ভারসাম্যপূর্ণ বিভাজন বজায় রাখে। গুণমান অফলাইন পদ্ধতির কয়েক শতাংশের মধ্যেই থাকে।",
    sourceLanguage: "en",
    tags: ["algorithms", "distributed-systems"],
    status: "published",
    publishedAt: "2025-12-15T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e0e",
    title: "Low-power LoRaWAN meshes for coastal water monitoring",
    abstract:
      "Illustrative record: a LoRaWAN mesh sustains year-long salinity and turbidity telemetry across an estuary with no cellular coverage. Duty-cycle tuning keeps nodes alive on a single cell.",
    summaryBn:
      "লোরা-ওয়ান মেশ সেলুলার কভারেজ নেই এমন একটি মোহনায় বছরের পর বছর লবণাক্ততা ও ঘোলাত্বের টেলিমেট্রি সরবরাহ করে। ডিউটি-সাইকেল সমন্বয়ে নোডগুলি একটি সেলেই টিকে থাকে।",
    sourceLanguage: "en",
    tags: ["iot", "oceanography"],
    status: "published",
    publishedAt: "2026-02-18T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e0f",
    title: "TinyML inference on sub-milliwatt microcontrollers",
    abstract:
      "Illustrative record: quantized keyword and anomaly models run under a milliwatt on Cortex-M class microcontrollers. On-device inference removes the radio from the duty cycle entirely.",
    summaryBn:
      "কোয়ান্টাইজড কীওয়ার্ড ও অ্যানোমালি মডেল কর্টেক্স-এম শ্রেণির মাইক্রোকন্ট্রোলারে এক মিলিওয়াটেরও কম ক্ষমতায় চলে। ডিভাইসে অনুমান করলে রেডিও পুরোপুরি ডিউটি-সাইকেলের বাইরে চলে যায়।",
    sourceLanguage: "en",
    tags: ["edge-computing", "iot"],
    status: "published",
    publishedAt: "2026-01-22T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e10",
    title: "Byzantine fault tolerance in geo-replicated stores",
    abstract:
      "Illustrative record: a quorum protocol tolerates a minority of faulty replicas across three continents while keeping tail latency bounded. Recovery re-synchronizes without pausing writes.",
    summaryBn:
      "একটি কোরাম প্রোটোকল তিন মহাদেশ জুড়ে অল্পসংখ্যক ত্রুটিপূর্ণ রেপ্লিকা সহ্য করে এবং টেইল-লেটেন্সি সীমার মধ্যে রাখে। রিকভারি লেখা থামিয়ে না দিয়েই পুনঃসমন্বয় করে।",
    sourceLanguage: "en",
    tags: ["distributed-systems"],
    status: "published",
    publishedAt: "2025-11-27T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e11",
    title: "Graphene-silicon interfaces for scalable photodetectors",
    abstract:
      "Illustrative record: a graphene-silicon heterojunction detects near-infrared light at room temperature with high bandwidth. Wafer-scale fabrication suggests a route to integrated photonics.",
    summaryBn:
      "গ্রাফিন-সিলিকন হেটেরোজাংশন ঘরের তাপমাত্রায় উচ্চ ব্যান্ডউইথে নিকট-অবলোহিত আলো শনাক্ত করে। ওয়েফার-স্কেল উৎপাদন সমন্বিত ফোটোনিক্সের পথ দেখায়।",
    sourceLanguage: "en",
    tags: ["nano-materials", "physics"],
    status: "published",
    publishedAt: "2025-10-09T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e12",
    title: "Solid-state electrolytes for high-density lithium batteries",
    abstract:
      "Illustrative record: a sulfide-based solid electrolyte prevents dendrite growth while sustaining fast charging. Coating chemistry keeps interfacial resistance low over hundreds of cycles.",
    summaryBn:
      "সালফাইড-ভিত্তিক কঠিন ইলেক্ট্রোলাইট ডেনড্রাইট গঠন রোধ করে এবং দ্রুত চার্জিং বজায় রাখে। উপযুক্ত প্রলেপ রসায়ন শত শত চক্রেও ইন্টারফেসের রোধ কম রাখে।",
    sourceLanguage: "en",
    tags: ["energy-science", "nano-materials"],
    status: "published",
    publishedAt: "2026-03-05T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e13",
    title: "Tactile sensing for soft robotic grippers",
    abstract:
      "Illustrative record: capacitive skin arrays give a soft gripper real-time contact geometry without cameras. A learned controller adapts grip force to fragile and slippery objects alike.",
    summaryBn:
      "ক্যাপাসিটিভ স্কিন অ্যারে একটি সফট গ্রিপারকে ক্যামেরা ছাড়াই তাৎক্ষণিক স্পর্শ-জ্যামিতি দেয়। শেখা নিয়ন্ত্রক ভঙ্গুর ও পিচ্ছিল বস্তুতে গ্রিপ-বল সমন্বয় করে।",
    sourceLanguage: "en",
    tags: ["robotics"],
    status: "published",
    publishedAt: "2026-02-06T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e14",
    title: "Safe trajectory planning for warehouse mobile robots",
    abstract:
      "Illustrative record: a predictive safety filter guarantees collision avoidance for mixed human-robot aisles. Throughput improves because the planner no longer over-conservatively brakes.",
    summaryBn:
      "একটি পূর্বানুমানভিত্তিক সুরক্ষা-ফিল্টার মানুষ-রোবট মিশ্র আইলে সংঘর্ষ এড়ানোর নিশ্চয়তা দেয়। অতিরিক্ত সতর্কতায় না থামায় থ্রুপুটও বেড়ে যায়।",
    sourceLanguage: "en",
    tags: ["robotics", "deep-learning"],
    status: "published",
    publishedAt: "2025-12-02T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e15",
    title: "Terahertz reconfigurable surfaces for 6G backhaul",
    abstract:
      "Illustrative record: a reconfigurable intelligent surface steers terahertz backhaul around urban blockage. Beam-training overhead drops when geometry is modelled explicitly.",
    summaryBn:
      "একটি পুনঃকনফিগারযোগ্য ইন্টেলিজেন্ট সারফেস শহরের বাধা এড়িয়ে টেরাহার্জ ব্যাকহল পরিচালনা করে। জ্যামিতি স্পষ্টভাবে মডেল করলে বিম-ট্রেনিংয়ের ব্যয় কমে যায়।",
    sourceLanguage: "en",
    tags: ["telecom", "edge-computing"],
    status: "published",
    publishedAt: "2026-01-12T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e16",
    title: "Federated learning over intermittent rural networks",
    abstract:
      "Illustrative record: asynchronous federated updates keep a shared diagnostic model improving even when connectivity is sporadic. The scheme is robust to stragglers and partial participation.",
    summaryBn:
      "অ্যাসিঙ্ক্রোনাস ফেডারেটেড আপডেট সংযোগ অনিয়মিত হলেও একটি সম্মিলিত রোগনির্ণয়-মডেলকে ক্রমাগত উন্নত রাখে। এই পদ্ধতি ধীরগতির ও আংশিক অংশগ্রহণকারীদের প্রতিও সহনশীল।",
    sourceLanguage: "en",
    tags: ["distributed-systems", "education"],
    status: "published",
    publishedAt: "2025-11-14T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e17",
    title: "Sediment proxies for abrupt monsoon shifts",
    abstract:
      "Illustrative record: paired geochemical proxies in a Bay of Bengal core resolve abrupt monsoon weakening within decadal resolution. The timing aligns with North Atlantic cooling events.",
    summaryBn:
      "বঙ্গোপসাগরের একটি কোরের জোড়া ভূ-রাসায়নিক প্রক্সি দশক-রেজোলিউশনে মৌসুমি বায়ুর আকস্মিক দুর্বলতা চিহ্নিত করে। এর সময় উত্তর আটলান্টিকের শীতলীকরণ ঘটনার সাথে মেলে।",
    sourceLanguage: "en",
    tags: ["oceanography", "climate"],
    status: "published",
    publishedAt: "2026-03-10T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e18",
    title: "Attribution of regional heat extremes to land-use change",
    abstract:
      "Illustrative record: counterfactual simulations separate the contribution of irrigation and deforestation to recent heat extremes. Land-cover change explains a measurable share of the anomaly.",
    summaryBn:
      "প্রতিকল্পীয় সিমুলেশনে সাম্প্রতিক তাপ-চরমের পেছনে সেচ ও বন উজাড়ের ভূমিকা আলাদা করা হয়েছে। ভূমিরূপ পরিবর্তন এই অস্বাভাবিকতার একটি মাপযোগ্য অংশ ব্যাখ্যা করে।",
    sourceLanguage: "en",
    tags: ["climate", "data-science"],
    status: "published",
    publishedAt: "2026-02-14T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e19",
    title: "Reconstructing medieval trade routes from excavation ceramics",
    abstract:
      "Illustrative record: compositional analysis of ceramic sherds traces exchange networks across the delta. Sourcing upends the assumption of a single dominant riverine corridor.",
    summaryBn:
      "মৃৎপাত্রের টুকরোর গঠন-বিশ্লেষণে বদ্বীপজুড়ে বিনিময়-নেটওয়ার্ক চিহ্নিত করা হয়েছে। উৎস-নির্ণয় একটি প্রধান নদীপথের একক আধিপত্যের ধারণাকে চ্যালেঞ্জ করে।",
    sourceLanguage: "en",
    tags: ["archaeology", "history-of-science"],
    status: "published",
    publishedAt: "2025-10-30T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e1a",
    title: "Standardized weights and urban planning in early Bengal",
    abstract:
      "Illustrative record: recovered weight sets and street alignments point to a codified system of measurement in early urban Bengal. Recurring ratios suggest shared engineering standards.",
    summaryBn:
      "উদ্ধার হওয়া ওজন-সেট ও রাস্তার বিন্যাস প্রাচীন বাংলার নগরে পরিমাপের একটি সুসংহত ব্যবস্থার দিকে ইঙ্গিত করে। বারবার ফিরে আসা অনুপাত অভিন্ন প্রকৌশল-মানদণ্ডের সম্ভাবনা দেখায়।",
    sourceLanguage: "en",
    tags: ["archaeology", "history-of-science"],
    status: "published",
    publishedAt: "2025-11-08T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e1b",
    title: "Teaching data literacy alongside archival method",
    abstract:
      "Illustrative discussion: pairing dataset curation with source criticism strengthens both reproducibility and historical judgement. A sequencing model for undergraduate humanities is sketched.",
    summaryBn:
      "ডেটাসেট ব্যবস্থাপনা ও উৎস-সমালোচনা একসাথে শেখালে পুনরুৎপাদনযোগ্যতা এবং ঐতিহাসিক বিচারবোধ—দুটোই শক্তিশালী হয়। স্নাতক মানবিক বিভাগের জন্য একটি ধাপভিত্তিক মডেল প্রস্তাব করা হয়েছে।",
    sourceLanguage: "en",
    tags: ["education", "ai"],
    status: "published",
    publishedAt: "2025-12-20T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e1c",
    title: "Curriculum sequencing for computational humanities",
    abstract:
      "Illustrative record: a two-year curriculum interleaves programming with textual scholarship and shows higher retention than tool-first courses. Project-based modules anchor abstract methods.",
    summaryBn:
      "দুই বছরের একটি পাঠ্যক্রমে প্রোগ্রামিং ও পাঠ-গবেষণা একসাথে শেখানো হয়; শুধু টুল-ভিত্তিক কোর্সের চেয়ে এটি বেশি ধারণক্ষমতা দেখায়। প্রকল্পভিত্তিক মডিউল বিমূর্ত পদ্ধতিগুলিকে বাস্তবে গেঁথে দেয়।",
    sourceLanguage: "en",
    tags: ["education", "data-science"],
    status: "published",
    publishedAt: "2026-01-04T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e1d",
    title: "Causal inference for observational climate panels",
    abstract:
      "Illustrative record: a difference-in-differences design with synthetic controls isolates policy effects in regional emissions data. Sensitivity analysis bounds unobserved confounding.",
    summaryBn:
      "সিন্থেটিক কন্ট্রোলসহ একটি difference-in-differences নকশা আঞ্চলিক নির্গমন-তথ্যে নীতির প্রভাব আলাদা করে। সংবেদনশীলতা-বিশ্লেষণ অপর্যবেক্ষিত বিভ্রান্তিকর কারণের সীমা নির্ধারণ করে।",
    sourceLanguage: "en",
    tags: ["data-science", "climate"],
    status: "published",
    publishedAt: "2026-02-27T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e1e",
    title: "Interactive visual analytics for genome-wide association",
    abstract:
      "Illustrative record: a linked-view tool lets analysts trace association signals back to population structure in real time. Interaction latency stays under a frame at full marker density.",
    summaryBn:
      "একটি সংযুক্ত-ভিউ টুল বিশ্লেষকদের সিগন্যাল ও জনসংখ্যা-গঠনের সম্পর্ক তাৎক্ষণিকভাবে অনুসরণ করতে দেয়। সম্পূর্ণ মার্কার ঘনত্বেও ইন্টারঅ্যাকশনের বিলম্ব এক ফ্রেমের নিচে থাকে।",
    sourceLanguage: "en",
    tags: ["data-science", "genetics"],
    status: "published",
    publishedAt: "2026-01-18T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e1f",
    title: "Perovskite tandem cells with improved thermal stability",
    abstract:
      "Illustrative record: a passivation layer stabilizes a perovskite-silicon tandem through accelerated damp-heat testing. Efficiency retention improves markedly over unpassivated controls.",
    summaryBn:
      "একটি প্যাসিভেশন স্তর ত্বরিত ড্যাম্প-হিট পরীক্ষায় পেরোভস্কাইট-সিলিকন ট্যানডেমকে স্থিতিশীল রাখে। প্যাসিভেশন ছাড়া নমুনার তুলনায় দক্ষতা অনেক বেশি টিকে থাকে।",
    sourceLanguage: "en",
    tags: ["energy-science", "nano-materials"],
    status: "published",
    publishedAt: "2026-03-06T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e20",
    title: "Grid-scale flow batteries for renewable intermittency",
    abstract:
      "Illustrative record: a vanadium flow battery smooths multi-hour renewable swings with minimal capacity fade. Levelized storage cost falls as cycle count rises.",
    summaryBn:
      "একটি ভ্যানাডিয়াম ফ্লো ব্যাটারি ক্ষমতার সামান্য ক্ষয় নিয়ে কয়েক ঘণ্টার নবায়নযোগ্য ওঠানামা মসৃণ করে। চক্রসংখ্যা বাড়ার সাথে সঞ্চয়ের সমতুল্য ব্যয় কমে।",
    sourceLanguage: "en",
    tags: ["energy-science", "distributed-systems"],
    status: "published",
    publishedAt: "2025-11-22T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e21",
    title: "Neural radiance fields for heritage-site reconstruction",
    abstract:
      "Illustrative record: posed photographs reconstruct a damaged monument as a navigable radiance field. Novel-view synthesis preserves carved detail that photogrammetry smooths away.",
    summaryBn:
      "নির্দিষ্ট অবস্থান থেকে তোলা ছবি দিয়ে ক্ষতিগ্রস্ত একটি স্থাপত্যকে ঘুরে দেখার মতো রেডিয়েন্স ফিল্ড হিসেবে পুনর্গঠন করা হয়েছে। ফটোগ্রামমেট্রিতে হারিয়ে যাওয়া খোদাইয়ের সূক্ষ্মতা এতে সংরক্ষিত থাকে।",
    sourceLanguage: "en",
    tags: ["computer-vision", "deep-learning"],
    status: "published",
    publishedAt: "2026-02-09T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e22",
    title: "Benchmarking multimodal models on diagram reasoning",
    abstract:
      "Illustrative record: a diagram-reasoning benchmark exposes gaps between fluent description and correct inference. Models often name the right elements yet misread their relationships.",
    summaryBn:
      "একটি ডায়াগ্রাম-যুক্তি বেঞ্চমার্ক প্রকাশ করে, সাবলীল বর্ণনা ও সঠিক অনুমানের মধ্যে বড় ফাঁক রয়েছে। মডেল প্রায়শই সঠিক উপাদানের নাম বলে, কিন্তু তাদের সম্পর্ক ভুল পড়ে।",
    sourceLanguage: "en",
    tags: ["llms", "computer-vision"],
    status: "published",
    publishedAt: "2026-01-26T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e23",
    title: "Privacy-preserving federated analytics for public health",
    abstract:
      "Illustrative record: differential privacy and secure aggregation let regional clinics contribute statistics without sharing records. Utility loss stays modest at practical privacy budgets.",
    summaryBn:
      "ডিফারেনশিয়াল প্রাইভেসি ও সিকিউর অ্যাগ্রিগেশনের মাধ্যমে আঞ্চলিক ক্লিনিকগুলি রেকর্ড ভাগ না করেই পরিসংখ্যান দিতে পারে। বাস্তবসম্মত গোপনীয়তা-বাজেটে কার্যকারিতার ক্ষতি সামান্যই থাকে।",
    sourceLanguage: "en",
    tags: ["data-science", "health"],
    status: "published",
    publishedAt: "2025-12-11T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "4c5d6e7f-8a9b-4c0d-9e1f-2a3b4c5d6e24",
    title: "Adaptive mesh refinement for tidal circulation models",
    abstract:
      "Illustrative record: adaptive refinement concentrates resolution near narrow inlets where tidal energy dissipates. Runtime drops sharply at equal accuracy against uniform grids.",
    summaryBn:
      "অ্যাডাপটিভ মেশ রিফাইনমেন্ট সংকীর্ণ মোহনার কাছে রেজোলিউশন কেন্দ্রীভূত করে, যেখানে জোয়ারের শক্তি ক্ষয় হয়। সমান নির্ভুলতায় সমরেখ গ্রিডের তুলনায় চালনার সময় তীব্রভাবে কমে।",
    sourceLanguage: "en",
    tags: ["oceanography", "algorithms"],
    status: "published",
    publishedAt: "2025-10-16T00:00:00.000Z",
    createdAt: now,
    updatedAt: now,
  },
];

async function main() {
  const repository = getContentRepository();

  for (const item of seedItems) {
    await repository.createItem(item);
  }

  const published = seedItems.filter((item) => item.status === "published").length;

  console.log(`Seeded ${seedItems.length} content items (${published} published).`);
}

main()
  .catch((error: unknown) => {
    console.error("Content seed failed.");
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeSharedPostgresPool();
  });
