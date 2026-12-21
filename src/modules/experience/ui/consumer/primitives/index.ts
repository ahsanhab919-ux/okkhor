/**
 * The seven design primitives every surface is assembled from (spec §3.2), plus the status banner
 * and the `ConfirmDialog` confirmation beat. Built from `app/theme.css` plus the immersive-canvas
 * idiom from `auth-canvas.tsx` — no new token family and no new runtime dependency.
 */
export { ImmersiveSurface, IMMERSIVE_PRIMARY_OVERRIDES } from "./surface-canvas";
export { HeroFrame } from "./hero";
export { TitleRail } from "./rail";
export { PosterCard } from "./card";
export { Badge, MetadataRow } from "./meta";
export { PrimaryAction, SecondaryAction } from "./action";
export { ChromeBar } from "./chrome";
export { ConfirmDialog } from "./confirm-dialog";
export type { ConfirmDialogProps, ConfirmDialogTone } from "./confirm-dialog";
export { AccountBanner } from "./account-banner";
export type { AccountBannerTone } from "./account-banner";
