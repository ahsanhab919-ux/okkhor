exports.shorthands = undefined;

/**
 * Adds the member preference that gates the post-sign-in brand sting's audio. Defaults to `true`
 * (the sting only ever follows the member's own sign-in gesture, so it is expected, not intrusive),
 * and the Settings toggle plus the decorative `localStorage['okkhor_brand_sound']` mirror let a
 * member opt out. Additive only — no data or behaviour change for existing rows.
 *
 * Timestamp sorts after `20261205180000_playback_streams_covering_indexes.cjs`; `check-order` is on,
 * so a new migration must never precede the applied head.
 */
exports.up = (pgm) => {
  pgm.addColumns("member_preferences", {
    brand_sound: { type: "boolean", notNull: true, default: true },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns("member_preferences", ["brand_sound"]);
};
