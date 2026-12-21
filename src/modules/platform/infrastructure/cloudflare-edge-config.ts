export interface EdgeFeatureFlags {
  scholarOsEnabled: boolean;
  mobileSwipePreviewEnabled: boolean;
  cfImageTransformationsEnabled: boolean;
}

export interface EdgeConfigSnapshot {
  configured: boolean;
  maintenanceMode: boolean;
  featureFlags: EdgeFeatureFlags;
}

const DEFAULT_FLAGS: EdgeFeatureFlags = {
  scholarOsEnabled: false,
  mobileSwipePreviewEnabled: true,
  cfImageTransformationsEnabled: true,
};

function getKvCreds() {
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim() || "";
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || "";
  const namespaceId = process.env.OKKHOR_EDGE_CONFIG_KV_ID?.trim() || "";
  if (!token || !accountId || !namespaceId) {
    return null;
  }
  return { token, accountId, namespaceId };
}

function kvValueUrl(accountId: string, namespaceId: string, key: string): string {
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/storage/kv/namespaces/${encodeURIComponent(namespaceId)}/values/${encodeURIComponent(key)}`;
}

async function readKvText(
  creds: { token: string; accountId: string; namespaceId: string },
  key: string,
): Promise<string | null> {
  const res = await fetch(kvValueUrl(creds.accountId, creds.namespaceId, key), {
    headers: { Authorization: `Bearer ${creds.token}` },
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Cloudflare KV read failed for ${key} (${res.status}).`);
  }
  return res.text();
}

async function writeKvText(
  creds: { token: string; accountId: string; namespaceId: string },
  key: string,
  value: string,
): Promise<void> {
  const res = await fetch(kvValueUrl(creds.accountId, creds.namespaceId, key), {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${creds.token}`,
      "Content-Type": "text/plain; charset=utf-8",
    },
    body: value,
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Cloudflare KV write failed for ${key} (${res.status}).`);
  }
}

/** Reads live maintenance_mode & feature_flags from Cloudflare Workers KV (`OKKHOR_EDGE_CONFIG`). */
export async function readEdgeConfig(): Promise<EdgeConfigSnapshot> {
  const creds = getKvCreds();
  if (!creds) {
    return { configured: false, maintenanceMode: false, featureFlags: { ...DEFAULT_FLAGS } };
  }

  try {
    const [maintenanceRaw, flagsRaw] = await Promise.all([
      readKvText(creds, "maintenance_mode"),
      readKvText(creds, "feature_flags"),
    ]);

    let parsedFlags: Partial<EdgeFeatureFlags> = {};
    if (flagsRaw) {
      try {
        parsedFlags = JSON.parse(flagsRaw) as Partial<EdgeFeatureFlags>;
      } catch {
        parsedFlags = {};
      }
    }

    return {
      configured: true,
      maintenanceMode: maintenanceRaw?.trim() === "1",
      featureFlags: {
        scholarOsEnabled: Boolean(parsedFlags.scholarOsEnabled ?? DEFAULT_FLAGS.scholarOsEnabled),
        mobileSwipePreviewEnabled: Boolean(
          parsedFlags.mobileSwipePreviewEnabled ?? DEFAULT_FLAGS.mobileSwipePreviewEnabled,
        ),
        cfImageTransformationsEnabled: Boolean(
          parsedFlags.cfImageTransformationsEnabled ?? DEFAULT_FLAGS.cfImageTransformationsEnabled,
        ),
      },
    };
  } catch {
    return { configured: false, maintenanceMode: false, featureFlags: { ...DEFAULT_FLAGS } };
  }
}

/** Updates maintenance_mode and/or feature_flags in Cloudflare Workers KV (`OKKHOR_EDGE_CONFIG`). */
export async function writeEdgeConfig(input: {
  maintenanceMode?: boolean;
  featureFlags?: Partial<EdgeFeatureFlags>;
}): Promise<EdgeConfigSnapshot> {
  const creds = getKvCreds();
  if (!creds) {
    throw new Error("Cloudflare KV credentials (OKKHOR_EDGE_CONFIG_KV_ID) are not configured.");
  }

  const current = await readEdgeConfig();
  const nextMaintenance =
    typeof input.maintenanceMode === "boolean" ? input.maintenanceMode : current.maintenanceMode;
  const nextFlags: EdgeFeatureFlags = {
    scholarOsEnabled:
      typeof input.featureFlags?.scholarOsEnabled === "boolean"
        ? input.featureFlags.scholarOsEnabled
        : current.featureFlags.scholarOsEnabled,
    mobileSwipePreviewEnabled:
      typeof input.featureFlags?.mobileSwipePreviewEnabled === "boolean"
        ? input.featureFlags.mobileSwipePreviewEnabled
        : current.featureFlags.mobileSwipePreviewEnabled,
    cfImageTransformationsEnabled:
      typeof input.featureFlags?.cfImageTransformationsEnabled === "boolean"
        ? input.featureFlags.cfImageTransformationsEnabled
        : current.featureFlags.cfImageTransformationsEnabled,
  };

  const writes: Promise<void>[] = [];
  if (typeof input.maintenanceMode === "boolean") {
    writes.push(writeKvText(creds, "maintenance_mode", nextMaintenance ? "1" : "0"));
  }
  if (input.featureFlags) {
    writes.push(writeKvText(creds, "feature_flags", JSON.stringify(nextFlags)));
  }
  await Promise.all(writes);

  return {
    configured: true,
    maintenanceMode: nextMaintenance,
    featureFlags: nextFlags,
  };
}

/** Flushes the Cloudflare zone edge cache (`purge_everything: true`) for instant content updates. */
export async function purgeCloudflareEdgeCache(): Promise<void> {
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim() || "";
  const zoneId = process.env.CLOUDFLARE_ZONE_ID?.trim() || "";
  if (!token || !zoneId) {
    throw new Error("Cloudflare zone credentials (CLOUDFLARE_ZONE_ID) are not configured.");
  }

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/purge_cache`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ purge_everything: true }),
      cache: "no-store",
    },
  );
  if (!res.ok) {
    throw new Error(`Cloudflare edge cache purge failed (${res.status}).`);
  }
}
