/**
 * The playback allow-list is expressed per tier over this closed set (`§4.1`). `other` is the
 * fail-open bucket: a UA we cannot confidently classify must never block playback (`D4`).
 */
export type DeviceType = "phone" | "tablet" | "computer" | "tv" | "other";

export type DeviceClassification = {
  deviceType: DeviceType;
  suggestedName: string;
};

const UNKNOWN: DeviceClassification = { deviceType: "other", suggestedName: "Unknown device" };

/**
 * Pure User-Agent → device classification. Deliberately conservative: a UA that does not clearly
 * match a known family returns `other` so the caller can fail open (`D4`).
 */
export function classifyDevice(userAgent: string | null | undefined): DeviceClassification {
  const ua = (userAgent ?? "").trim();

  if (!ua) return UNKNOWN;

  // Smart TV / set-top platforms (checked before phone/tablet — TV UAs can embed other tokens).
  if (/smart-?tv|hbbtv|appletv|googletv|androidtv|tizen|web0s|netcast|bravia|roku|crkey/i.test(ua)) {
    return { deviceType: "tv", suggestedName: "Smart TV" };
  }

  if (/ipad/i.test(ua)) return { deviceType: "tablet", suggestedName: "iPad" };
  if (/iphone|ipod/i.test(ua)) return { deviceType: "phone", suggestedName: "iPhone" };

  if (/android/i.test(ua)) {
    // Android tablets omit the `Mobile` token; phones include it.
    return /mobile/i.test(ua)
      ? { deviceType: "phone", suggestedName: "Android phone" }
      : { deviceType: "tablet", suggestedName: "Android tablet" };
  }

  if (/windows nt/i.test(ua)) return { deviceType: "computer", suggestedName: "Windows PC" };
  if (/macintosh|mac os x/i.test(ua)) return { deviceType: "computer", suggestedName: "Mac" };
  if (/cros /i.test(ua)) return { deviceType: "computer", suggestedName: "Chromebook" };
  if (/linux/i.test(ua)) return { deviceType: "computer", suggestedName: "Linux PC" };

  return UNKNOWN;
}
