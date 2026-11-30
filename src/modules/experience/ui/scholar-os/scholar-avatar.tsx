/**
 * The okhor-new `ScholarAvatar`, ported with its initials branch. okhor-new renders a member
 * portrait when one is supplied; this app's `UserProfile` carries no portrait, so every member
 * shows the initials mark (which is okhor-new's own fallback styling). Pure and hook-free, so it
 * renders from a server page or a client island alike.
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
  accentColor = "#adc6ff",
  size = "md",
  className = "",
}: {
  name: string;
  initials: string;
  accentColor?: string;
  size?: ScholarAvatarSize;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={name}
      className={`relative rounded-full shrink-0 flex items-center justify-center font-headline font-bold tracking-tight select-none ring-1 ring-outline-variant/40 bg-surface-container-highest text-on-surface ${SIZE_MAP[size]} ${className}`}
      style={{
        backgroundImage: `radial-gradient(circle at 25% 20%, ${accentColor}33, transparent 70%)`,
      }}
    >
      <span>{initials}</span>
    </div>
  );
}
