import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  DEFAULT_EDITORIAL_COLLECTIONS,
  DEFAULT_ORGANIZATIONS,
  DEFAULT_WATCH_SECTIONS,
} from "@/src/modules/discovery/domain/discovery-types";
import {
  getOrganizationDetailBySlug,
  getSeriesDetailBySlug,
  getWatchDiscoveryCatalog,
} from "@/src/modules/discovery/infrastructure/discovery-store";

describe("watch discovery store (Wave 1)", () => {
  const originalDbUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  afterEach(() => {
    if (originalDbUrl !== undefined) {
      process.env.DATABASE_URL = originalDbUrl;
    } else {
      delete process.env.DATABASE_URL;
    }
  });

  it("returns the canonical 15 watch sections, 9 collections, and 16 organizations in fallback mode", async () => {
    const catalog = await getWatchDiscoveryCatalog();

    expect(catalog.sections).toHaveLength(DEFAULT_WATCH_SECTIONS.length);
    expect(catalog.sections[0]?.sectionKey).toBe("hero");
    expect(catalog.sections[catalog.sections.length - 1]?.sectionKey).toBe("discipline-rails");

    expect(catalog.collections).toHaveLength(DEFAULT_EDITORIAL_COLLECTIONS.length);
    expect(catalog.collections.every((c) => c.autoHideEmpty)).toBe(true);

    const companies = catalog.organizations.filter((o) => o.kind === "company");
    const universities = catalog.organizations.filter((o) => o.kind === "university");
    expect(companies).toHaveLength(8);
    expect(universities).toHaveLength(8);
    expect(catalog.organizations.every((o) => o.disclaimerText.includes("No official affiliation"))).toBe(true);
    expect(catalog.organizations).toHaveLength(DEFAULT_ORGANIZATIONS.length);
  });

  it("resolves seeded organizations by slug and returns null for unknown slugs", async () => {
    const google = await getOrganizationDetailBySlug("google");
    expect(google?.organization.name).toBe("Google");
    expect(google?.organization.kind).toBe("company");

    const buet = await getOrganizationDetailBySlug("buet");
    expect(buet?.organization.name).toBe("BUET");
    expect(buet?.organization.kind).toBe("university");

    const missing = await getOrganizationDetailBySlug("nonexistent-lab");
    expect(missing).toBeNull();
  });

  it("returns null for unknown series slug when no series are seeded yet", async () => {
    const missing = await getSeriesDetailBySlug("unknown-series");
    expect(missing).toBeNull();
  });
});
