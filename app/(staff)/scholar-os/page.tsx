import { redirect } from "next/navigation";

/** `/scholar-os` on its own has no screen; the workspace opens on Analytics (okhor-new's default). */
export default function ScholarOsPage() {
  redirect("/scholar-os/analytics");
}
