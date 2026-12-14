import {
  MEMBER_AVATAR_INK,
  memberAvatarBackground,
  pickMemberAvatar,
} from "@/src/modules/identity/ui/member-avatar";

/**
 * The okhor-new `ScholarAvatar`, ported with its initials branch. okhor-new renders a member
 * portrait when one is supplied; this app stores no portrait, so every member shows the initials
 * mark — now painted in a **deterministic, curated** Okkhor hue picked from the member's own
 * `name` (`member-avatar.ts`), so the header cluster, the account menu, the directory, and the
 * profile hero all render the same stable mark with no picker and no storage. Pure and hook-free,
 * so it renders from a server page or a client island alike.
 */
export type ScholarAvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZE_MAP: Record<ScholarAvatarSize, string> = {
  xs: "w-7 h-7 text-[10px]",
  sm: "w-9 h-9 text-xs",
  md: "w-11 h-11 text-sm",
  lg: "w-14 h-14 text-base",
  xl: "w-20 h-20 text-xl",
};

export function ScholarAvatar({
  name,
  initials,
  size = "md",
  className = "",
}: {
  name: string;
  initials: string;
  size?: ScholarAvatarSize;
  className?: string;
}) {
  const variant = pickMemberAvatar(name);

  return (
    <div
      role="img"
      aria-label={name}
      className={`relative rounded-full shrink-0 flex items-center justify-center font-headline font-bold tracking-tight select-none ring-1 ring-outline-variant/40 ${SIZE_MAP[size]} ${className}`}
      style={{
        backgroundImage: memberAvatarBackground(variant),
        color: MEMBER_AVATAR_INK,
      }}
    >
      <span>{initials}</span>
    </div>
  );
}
