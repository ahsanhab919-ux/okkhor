import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { buildAccountDeviceLabels, buildAccountHistoryLabels } from "@/src/modules/experience/localize";
import { AccountDevicesScreen } from "@/src/modules/experience/ui/consumer";
import { listSessionHistory } from "@/src/modules/identity/application/auth-service";
import { listDevices } from "@/src/modules/identity/application/device-service";
import { DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";

import { getLocaleFromParams } from "../../../../i18n";
import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Devices · Okkhor" };

/** The Hub Devices tab: the member's devices, sign-out actions, and login history (§4.6). */
export default async function AccountDevicesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fdevices");
  }

  const locale = await getLocaleFromParams(params);

  // `getSettingsViewer` carries no device id, so the current device is resolved from the device
  // cookie exactly as the WP2d routes do (never from anything the client can spoof).
  const rawDeviceToken = (await cookies()).get(DEVICE_TOKEN_COOKIE)?.value;
  const currentDevice = rawDeviceToken
    ? await getAuthRepository().getDeviceByUserAndHash(
        viewer.user.id,
        hashDeviceId(rawDeviceToken),
      )
    : undefined;

  const [devices, history] = await Promise.all([
    listDevices(viewer.user.id, currentDevice?.id),
    listSessionHistory({ id: viewer.user.id }),
  ]);
  const nameById = new Map(devices.map((device) => [device.id, device.name]));
  const historyRows = history.map((entry) => ({
    id: entry.id,
    date: entry.createdAt.slice(0, 10),
    deviceName: entry.deviceId ? nameById.get(entry.deviceId) ?? "" : "",
    outcome: entry.outcome,
  }));

  return (
    <section className="max-w-3xl">
      <header className="mb-6">
        <h1 className="font-headline text-2xl font-bold text-on-surface">
          {t(locale, "account.page.devices.title")}
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          {t(locale, "account.page.devices.lead")}
        </p>
      </header>

      <AccountDevicesScreen
        devices={devices}
        history={historyRows}
        labels={buildAccountDeviceLabels(locale)}
        historyLabels={buildAccountHistoryLabels(locale)}
      />
    </section>
  );
}
