import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { OWNER_ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { OwnerHeaderActions } from "@/src/modules/experience/ui/owner/owner-header-actions";
import { t } from "@/src/modules/experience/i18n";
import { getPreferences } from "@/src/modules/settings/application/settings-service";

import { getLocale } from "../../i18n-cookie";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Owner Console | Okkhor",
};

/**
 * The owner-only composition root (spec §4.4, §6.4). It resolves the viewer from the **owner** cookie
 * class, never `okkhor_access`, so an admin session cannot reach this section by typing its URL — the
 * separation Task 11's edge gate also enforces, and here asserted where the session is actually read.
 */
export default async function OwnerConsoleLayout({ children }: { children: ReactNode }) {
  const accessToken = (await cookies()).get(OWNER_ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    redirect("/auth/owner?next=%2Fowner");
  }

  const session = await getSessionFromAccessToken(accessToken).catch(() => undefined);

  if (!session || session.user.staffTier !== "owner") {
    redirect("/auth/owner");
  }

  const [locale, preferences] = await Promise.all([
    getLocale(),
    getPreferences({ id: session.user.id, roles: session.user.roles }).catch(() => ({
      theme: "dark" as const,
    })),
  ]);
  const themeClass = preferences.theme === "light" ? "" : "dark";

  return (
    <div
      className={`okhor-shell ${themeClass} min-h-screen bg-surface text-on-surface flex flex-col`}
    >
      <header className="h-16 px-6 lg:px-12 flex items-center justify-between border-b border-outline-variant/20 bg-surface/80 backdrop-blur-md">
        <span className="text-xl font-extrabold font-headline tracking-tight text-on-surface">
          {t(locale, "identity.ownerConsole.title")}
        </span>
        <OwnerHeaderActions displayName={session.user.displayName} />
      </header>

      <main className="flex-1 px-4 py-10 lg:px-12">{children}</main>
    </div>
  );
}
