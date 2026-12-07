import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** `/account` is an entry point only; the Hub opens on the profile tab. */
export default function AccountIndexPage() {
  redirect("/account/profile");
}
