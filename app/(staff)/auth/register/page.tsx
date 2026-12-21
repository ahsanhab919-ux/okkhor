import { redirect } from "next/navigation";

export default function LegacyAuthRegisterRedirectPage() {
  redirect("/auth?mode=signup");
}
