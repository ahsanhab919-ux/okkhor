import { redirect } from "next/navigation";

export default function LegacyAuthLoginRedirectPage() {
  redirect("/auth");
}
