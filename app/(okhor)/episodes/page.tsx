import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * The `/episodes` catalog is retired: it duplicated `/archive`, which is now the single Watch
 * surface. The route stays as a server redirect so every existing link keeps working.
 */
export default async function EpisodesPage() {
  redirect("/archive");
}
