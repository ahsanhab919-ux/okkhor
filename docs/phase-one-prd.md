# Okkhor Phase One Product Requirements

**Status:** Draft for product review

## Product goal

Launch a paid, video-first research training service for South Asian learners. Okkhor’s editorial team selects research papers and turns them into engaging episodes. Learners discover episodes across disciplines, watch on demand, and can follow the source paper when they want to go deeper. The launch experience prioritizes Bangla and English and supports learners on mobile devices and constrained connections.

The proposed first audience is university students and early-career professionals in Bangladesh who want to understand research through short videos in Bangla and English.

Use the Okkhor design prototype for the interface. JournalClub.io is the reference for a paid catalog of paper-backed episodes. Netflix is the reference for browse, play, and resume. Okkhor’s editorial team earns trust by making the original research visible alongside every episode, explaining it in Bangla and English, and being clear about what the research supports. Pricing, release cadence, and format commitments are Okkhor product decisions.

Curate across disciplines and include strong research from universities and industry labs, such as MIT and Google, where relevant. Select papers for quality, relevance, and suitability for explanation. Identify affiliations accurately and distinguish those affiliations from any endorsement of Okkhor.

## Users and access

- **Visitor** browses published episode metadata by subject, opens an episode detail page, and plays designated free samples.
- **Subscriber** signs in, purchases membership, plays the members-only catalog while access is active, and resumes previous episodes.
- **Platform owner** manages staff permissions. Designated staff prepare episodes, and staff with final publishing permission approve and publish them. One staff member may hold both permissions in phase one.

## Launch requirements

| Area | Requirement |
|---|---|
| Landing, Home, and Explore | Show what membership offers, feature episodes, and support topic browsing and search. Mark free and members-only episodes clearly. Show signed-in subscribers their in-progress episodes. |
| Episode detail | Lead with the player. Put the source paper alongside the video on wide screens and immediately below it on phones. Show the paper title, authors, venue, year, and DOI or canonical link. Offer a PDF download when redistribution is permitted. Otherwise link to the official or authorized copy, with its access conditions clearly indicated. Keep English and Bangla research notes available alongside the source. |
| Playback and progress | Offer user-initiated playback with a low-data option and a clear retry state. Save position to the account and restore it on a later visit. On retry or interruption, preserve the last saved position. |
| Identity and checkout | Reuse phone-first sign-in. Show price, currency, access term, and renewal terms before payment. Preserve the intended episode through sign-in and checkout. Activate membership after verified payment and show a clear state for pending, failed, and expired access. |
| Access enforcement | Check membership on the server before delivering paid playback. Preview metadata can remain public. Retried payment notifications must leave one consistent membership record. |
| Editorial workflow | Require a traceable source paper and playable video for each published episode. Reviewers check the citation and PDF rights, verify the explanation against the paper, and check that limitations and interpretations are stated clearly. Support review, changes requested, and final approval. Only authorized staff can publish. Record who approved the episode and when, and allow the editorial team to correct published notes. |
| Bangladesh-first experience | Support the complete visitor-to-subscriber flow in English and Bangla. Keep touch navigation readable on small screens, load research notes independently of video, and prevent autoplay. Verify playback and retry on a constrained mobile connection. |

## Admin episode editor

The editor gives Okkhor staff one place to turn a selected paper into a short episode. Staff can save an incomplete draft while the video is being produced.

| Section | What staff enter and review |
|---|---|
| Source paper | Add a DOI or publisher or repository URL. Verify title, authors, venue, year, and publication or review status. Record the PDF’s access and redistribution terms. Attach a PDF when permitted, or link to the authorized source. |
| Editorial brief | Record what the paper found, why it matters to the audience, and what the paper leaves uncertain. Prepare a short video script and English and Bangla episode notes. |
| Episode video | Upload a produced video or link to an approved remote playback source. Record the narration language, captions, duration, and cover image. Keep the video source separate from the paper URL. Preview playback and captions before submitting. |
| Review and release | Set the discipline and access level, preview the learner’s episode page, and submit the package. A reviewer checks the explanation against the source, tests playback, and requests changes or approves publication. Record the decision and reviewer. |

The release gate requires verified source details, playable video, and final approval. For members-only episodes, staff must choose a video source that supports server-enforced access. If both Bangla and English videos exist for a paper, associate them with the same paper and label each narration language. The launch requirement is bilingual research notes and a declared video language. Producing two narrations for every episode is an open decision.

## Build sequence and reuse

1. **Publish one playable free episode.** Reuse research content, editorial review, and media ingestion. Connect the episode route and player to the Experience shell and bilingual reader. Add explicit publishing permission and make approved episodes discoverable.
2. **Complete one paid journey.** Reuse identity and saved-library foundations. Add checkout, membership records, server-side playback access, and account-backed watch progress. Use the existing revenue ledger for reporting where appropriate.
3. **Verify launch readiness.** Exercise the full journey in both languages, including slow-network playback, declined or delayed payment, access expiry, and recovery after sign-in. Verify that unauthorized staff cannot publish and drafts never appear in discovery.

## Release acceptance and measurement

- An authorized publisher can take a paper-backed episode from draft to catalog. The episode carries its source citation and plays with the configured access level.
- On desktop and mobile, a learner can see the paper from the episode page, download the PDF when available for redistribution, or open the authorized source. A draft with missing source information cannot be published.
- A visitor can find and play a free sample on mobile. An active subscriber can start a paid episode, leave, and resume from the saved position on another signed-in device.
- A visitor without valid paid access cannot obtain paid playback directly. A failed payment leaves paid access inactive. Replayed payment events leave the membership consistent.
- Measure sample starts, checkout conversion, first paid playback, playback start failures, and returning watchers. Set launch targets after instrumenting the initial cohort.

## Phase two and open decisions

Phase two introduces verified scholar uploads and linked videos, supporting assets such as datasets, and final approval by designated platform staff. Paid scholar offerings, commission, refunds, and payouts follow once the submission workflow works. Both phases share the episode catalog and player.

Before launch, decide the initial markets, membership price and term, renewal policy, payment provider, playback hosting, and release cadence. Audio editions, release emails, team seats, and courses are optional expansions. The first release assumes an individual membership and free samples.

## Platform rollout milestones

The platform rollout runs alongside the product phases. The web launch is a phase-one requirement. The mobile and TV milestones extend the learner experience, and scholar publishing remains phase two.

| Milestone | Deliverable and gate | Measures |
|---|---|---|
| **Responsive web launch** | Ship desktop web and mobile web. Pass the same discovery, sample playback, checkout, caption, paid playback, and resume checks on Android Chrome and iPhone Safari. Include at least one constrained-network test per mobile platform. Keep publishing and admin tools on the web. | Sample-to-checkout conversion, checkout-to-paid-playback conversion, playback start failures, rebuffering, and successful resumes by browser. |
| **Android and iOS apps** | Release dedicated subscriber apps using existing accounts, membership access, catalog, and progress. Validate web-to-app and app-to-web resume. Choose the release order using device usage and playback friction from the web cohort. Confirm store billing and distribution requirements before release. | App sign-in-to-first-play conversion, playback start and rebuffering by OS, cross-device resume success, and seven-day return rate. |
| **TV pilot** | Pilot casting to compatible TVs. Validate playback authorization, captions, and progress sync when a learner starts on a phone and finishes on a TV. Use pilot demand and reliability to decide when to build dedicated TV apps with remote navigation and large-screen layouts. | Cast session start success, playback failures by receiver, resume success after TV viewing, and repeat TV usage. |

### Shared platform requirements

- Use stable episode IDs and shared server-side rules for the catalog, membership access, playback authorization, and watch progress. The same account and progress should work across clients.
- Use adaptive streaming with a low-data rendition and reusable caption tracks. Validate that an interrupted session can resume near the last saved position.
- Use consistent measurement definitions across platforms. Count first paid playback only after the player starts a members-only episode. Count resume success when a returning player restores the saved position. Report sample sizes alongside rates and segment results by device and connection where available.
- Baseline the web metrics with the first cohort, then set numerical targets and minimum sample sizes before judging mobile or TV readiness. The functional release gates apply from the first launch.

[Apple HTTP Live Streaming](https://developer.apple.com/documentation/http-live-streaming) · [Google Cast](https://developer.android.com/media/media3/cast) · [Android TV playback](https://developer.android.com/media/implement/surfaces/android-tv)
