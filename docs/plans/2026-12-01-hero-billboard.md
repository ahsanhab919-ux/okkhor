# Plan: Hero Billboard — an admin-curated, artwork-first archive hero

Source: `docs/superpowers/specs/2026-12-01-hero-billboard-design.md`
Created: 2026-12-01
Status: ready for execution

## Summary

The `/archive` hero rotates the three newest monographs every eight seconds, and two of those three
have no playable source. When the rotation lands on one of them `WatchPlayer` returns its
`unavailable` branch *above* the `compact` backdrop branch, so a light, bordered 16:9 card reading
"This video is not available yet." floats inside the black media column — the reported defect. The
same hero also reuses a player that persists device-local resume positions, so an auto-rotating
billboard silently marks featured titles as in progress.

This plan replaces that hero with a curated billboard. A new `hero_slots` table and a new
`src/modules/hero/` module hold the slots an administrator curates; a dedicated `HeroMedia` island
renders artwork and nothing else, so the billboard can never render a player, a transport, or an
error string; a `HeroBillboard` island rotates the active slots with a CSS crossfade that keeps the
outgoing layer mounted, so there is never a black frame. The archive page resolves the active slots
server-side and falls back to the current newest-three heuristic when no slot is curated, which keeps
the change ship-safe. `compact` is then retired from `WatchPlayer`, whose hero-backdrop branch is
dead code once `HeroMedia` exists.

## Files (whole-plan)

- Create:
  - `migrations/20261201120000_create_hero_slots.cjs`
  - `src/modules/hero/domain/hero-types.ts`
  - `src/modules/hero/domain/hero-errors.ts`
  - `src/modules/hero/domain/hero-config.ts`
  - `src/modules/hero/domain/hero-schemas.ts`
  - `src/modules/hero/domain/hero-authorization.ts`
  - `src/modules/hero/infrastructure/hero-store.ts`
  - `src/modules/hero/infrastructure/hero-repository.ts`
  - `src/modules/hero/infrastructure/postgres-hero-repository.ts`
  - `src/modules/hero/application/hero-service.ts`
  - `src/modules/experience/ui/consumer/hero-media.tsx`
  - `src/modules/experience/ui/consumer/hero-billboard.tsx`
  - `tests/unit/hero-migration.test.ts`
  - `tests/unit/hero-schemas.test.ts`
  - `tests/unit/hero-repository.test.ts`
  - `tests/unit/hero-service.test.ts`
  - `tests/integration/hero-media.test.tsx`
  - `tests/integration/hero-billboard.test.tsx`
- Modify:
  - `src/modules/experience/ui/consumer/index.ts`
  - `src/modules/experience/ui/consumer/watch-screen.tsx`
  - `src/modules/experience/ui/consumer/watch-player.tsx`
  - `app/(okhor)/archive/page.tsx`
  - `tests/integration/watch-catalog-page.test.tsx`
  - `tests/integration/watch-player.test.tsx`
- Delete: none

## Decomposition

- Task 1: Hero slot table — code-implementer — ~3 min — Files: `migrations/20261201120000_create_hero_slots.cjs`, `tests/unit/hero-migration.test.ts`
- Task 2: Hero domain — code-implementer — ~5 min — Files: `hero-types.ts`, `hero-errors.ts`, `hero-config.ts`, `hero-schemas.ts`, `hero-authorization.ts`, `tests/unit/hero-schemas.test.ts`
- Task 3: Hero slot repository — code-implementer — ~5 min — Files: `hero-store.ts`, `hero-repository.ts`, `postgres-hero-repository.ts`, `tests/unit/hero-repository.test.ts`
- Task 4: Hero slot service — code-implementer — ~6 min — Files: `hero-service.ts`, `tests/unit/hero-service.test.ts`
- Task 5: HeroMedia island — code-implementer — ~5 min — Files: `hero-media.tsx`, `tests/integration/hero-media.test.tsx`
- Task 6: HeroBillboard island and barrel — code-implementer — ~6 min — Files: `hero-billboard.tsx`, `index.ts`, `tests/integration/hero-billboard.test.tsx`
- Task 7: Wire the read path — code-implementer — ~6 min — Files: `watch-screen.tsx`, `app/(okhor)/archive/page.tsx`, `tests/integration/watch-catalog-page.test.tsx`
- Task 8: Retire the compact player variant — code-implementer — ~3 min — Files: `watch-player.tsx`, `tests/integration/watch-player.test.tsx`
- Task 9: Whole-repo verification — verifier — ~5 min — Files: none

No file appears in more than one Task. The hero islands are imported by direct module path from
Task 7 (the pattern `watch-screen.tsx` itself already follows — the archive page imports it directly
rather than through the barrel), so `index.ts` is owned solely by Task 6.

Two ordering constraints hold across Tasks, both one-directional and satisfied by running the Tasks
in numeric order:

- Task 7 is the only consumer of the reorder-safe `listActiveHeroSlots` read and of the
  `HeroSlide` type, both of which Tasks 4 and 6 introduce.
- Task 8 removes the `compact` prop from `WatchPlayer`. **Task 7 must run first**, because until the
  hero stops rendering `WatchPlayer`, `compact` still has a production caller and removing the prop
  would break the archive page's build.

---

## Task 1: Hero slot table

Owner: code-implementer
Estimated: 3 min

### Files

- Create: `migrations/20261201120000_create_hero_slots.cjs`
- Create: `tests/unit/hero-migration.test.ts`
- Modify: none

### Step 1: Write the failing test

File: `tests/unit/hero-migration.test.ts`

```ts
import { createRequire } from "node:module";

const requireFromHere = createRequire(import.meta.url);

type MigrationIndex = {
  name: string;
  unique?: boolean;
  columns: string[];
};

type MigrationPgm = {
  createTable(name: string, columns: Record<string, unknown>): void;
  createIndex(table: string, columns: string[], options?: { name?: string; unique?: boolean }): void;
  dropIndex(table: string, columns: string[], options?: { ifExists?: boolean; name?: string }): void;
  dropTable(name: string, options?: { ifExists?: boolean }): void;
};

const migration = requireFromHere("../../migrations/20261201120000_create_hero_slots.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

describe("hero slots migration", () => {
  it("creates the slot table and its curated-order index, then drops both in reverse", () => {
    const events: string[] = [];
    const tables: Record<string, Record<string, unknown>> = {};
    const indexes: MigrationIndex[] = [];

    const pgm: MigrationPgm = {
      createTable(name, columns) {
        events.push(`createTable:${name}`);
        tables[name] = columns;
      },
      createIndex(table, columns, options) {
        events.push(`createIndex:${table}:${options?.name ?? ""}`);
        indexes.push({ name: options?.name ?? "", unique: options?.unique, columns });
      },
      dropIndex(table, columns, options) {
        events.push(`dropIndex:${table}:${options?.name ?? ""}`);
      },
      dropTable(name) {
        events.push(`dropTable:${name}`);
      },
    };

    migration.up(pgm);
    migration.down(pgm);

    expect(events).toEqual([
      "createTable:hero_slots",
      "createIndex:hero_slots:hero_slots_active_sort_idx",
      "dropIndex:hero_slots:hero_slots_active_sort_idx",
      "dropTable:hero_slots",
    ]);

    expect(indexes).toEqual([
      { name: "hero_slots_active_sort_idx", unique: undefined, columns: ["active", "sort_order"] },
    ]);

    expect(tables.hero_slots).toMatchObject({
      id: { type: "text", primaryKey: true },
      kind: { type: "text", notNull: true },
      item_id: { type: "text", references: "content_items", onDelete: "CASCADE" },
      sort_order: { type: "integer", notNull: true },
      active: { type: "boolean", notNull: true, default: true },
      starts_at: { type: "text" },
      ends_at: { type: "text" },
      headline: { type: "text" },
      summary: { type: "text" },
      poster_object_key: { type: "text" },
      video_object_key: { type: "text" },
      cta_label: { type: "text" },
      cta_href: { type: "text" },
      created_at: { type: "text", notNull: true },
      updated_at: { type: "text", notNull: true },
    });

    // A promotion slot links no monograph, so the column must stay nullable.
    expect(tables.hero_slots.item_id).not.toHaveProperty("notNull");
  });
});
```

Why: the migration is the only new durable shape in this plan, and its column list is the contract
every other Task consumes.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/unit/hero-migration.test.ts`

Expected output:

```
FAIL  tests/unit/hero-migration.test.ts
Error: Cannot find module '../../migrations/20261201120000_create_hero_slots.cjs'
 Test Files  1 failed (1)
```

### Step 3: Implement

File: `migrations/20261201120000_create_hero_slots.cjs`

```js
exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("hero_slots", {
    id: { type: "text", primaryKey: true },
    // 'item' links a published monograph; 'promo' is a free-standing promotion.
    kind: { type: "text", notNull: true },
    item_id: { type: "text", references: "content_items", onDelete: "CASCADE" },
    sort_order: { type: "integer", notNull: true },
    active: { type: "boolean", notNull: true, default: true },
    starts_at: { type: "text" },
    ends_at: { type: "text" },
    headline: { type: "text" },
    summary: { type: "text" },
    poster_object_key: { type: "text" },
    video_object_key: { type: "text" },
    cta_label: { type: "text" },
    cta_href: { type: "text" },
    created_at: { type: "text", notNull: true },
    updated_at: { type: "text", notNull: true },
  });

  // The only read pattern: the switched-on slots in curated order.
  pgm.createIndex("hero_slots", ["active", "sort_order"], { name: "hero_slots_active_sort_idx" });
};

exports.down = (pgm) => {
  pgm.dropIndex("hero_slots", ["active", "sort_order"], {
    ifExists: true,
    name: "hero_slots_active_sort_idx",
  });

  pgm.dropTable("hero_slots", { ifExists: true });
};
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/unit/hero-migration.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/hero-migration.test.ts (1 test)
 Test Files  1 passed (1)
      Tests  1 passed (1)
```

### Step 5: Commit

Message:

```
feat(hero): add the hero_slots table

Curated billboard slots with sort order, an active flag, an ISO-8601 UTC
schedule window, and optional headline/poster/video/CTA overrides. The
item_id foreign key cascades, so deleting a monograph removes its slot.
```

Files staged: `migrations/20261201120000_create_hero_slots.cjs`,
`tests/unit/hero-migration.test.ts`

---

## Task 2: Hero domain

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `src/modules/hero/domain/hero-types.ts`
- Create: `src/modules/hero/domain/hero-errors.ts`
- Create: `src/modules/hero/domain/hero-config.ts`
- Create: `src/modules/hero/domain/hero-schemas.ts`
- Create: `src/modules/hero/domain/hero-authorization.ts`
- Create: `tests/unit/hero-schemas.test.ts`
- Modify: none

### Step 1: Write the failing test

File: `tests/unit/hero-schemas.test.ts`

```ts
import { describe, expect, it } from "vitest";

import {
  createHeroSlotSchema,
  reorderHeroSlotsSchema,
  updateHeroSlotSchema,
} from "@/src/modules/hero/domain/hero-schemas";

const itemSlot = {
  kind: "item",
  itemId: "item-1",
  sortOrder: 0,
};

const promoSlot = {
  kind: "promo",
  sortOrder: 1,
  headline: "Now streaming: the AMOC series",
  posterObjectKey: "hero/amoc-poster.webp",
  ctaLabel: "Explore",
  ctaHref: "/archive/item-1",
};

describe("hero schemas", () => {
  it("accepts a minimal monograph slot", () => {
    const result = createHeroSlotSchema.safeParse(itemSlot);

    expect(result.success).toBe(true);
  });

  it("rejects a monograph slot that names no monograph", () => {
    const result = createHeroSlotSchema.safeParse({ kind: "item", sortOrder: 0 });

    expect(result.success).toBe(false);

    if (result.success) {
      throw new Error("Expected the payload to be rejected.");
    }

    expect(result.error.issues[0]?.message).toBe("A monograph slot must name a monograph.");
  });

  it("rejects a promotion slot without a poster", () => {
    const result = createHeroSlotSchema.safeParse({
      kind: "promo",
      sortOrder: 1,
      headline: "Now streaming: the AMOC series",
      ctaLabel: "Explore",
      ctaHref: "/archive/item-1",
    });

    expect(result.success).toBe(false);

    if (result.success) {
      throw new Error("Expected the payload to be rejected.");
    }

    expect(result.error.issues.some((issue) => issue.path[0] === "posterObjectKey")).toBe(true);
  });

  it("rejects a window that ends before it starts", () => {
    const result = createHeroSlotSchema.safeParse({
      itemId: "item-1",
      kind: "item",
      sortOrder: 0,
      startsAt: "2026-12-02T00:00:00.000Z",
      endsAt: "2026-12-01T00:00:00.000Z",
    });

    expect(result.success).toBe(false);

    if (result.success) {
      throw new Error("Expected the payload to be rejected.");
    }

    expect(result.error.issues[0]?.message).toBe("The slot end must be after the slot start.");
  });

  it("rejects a negative sort order", () => {
    const result = createHeroSlotSchema.safeParse({ kind: "item", itemId: "item-1", sortOrder: -1 });

    expect(result.success).toBe(false);
  });

  it("accepts a partial update patch", () => {
    const result = updateHeroSlotSchema.safeParse({ id: "slot-1", active: false });

    expect(result.success).toBe(true);
  });

  it("rejects a reorder with no ids", () => {
    const result = reorderHeroSlotsSchema.safeParse({ ids: [] });

    expect(result.success).toBe(false);
  });

  it("accepts a curated promotion slot", () => {
    const result = createHeroSlotSchema.safeParse(promoSlot);

    expect(result.success).toBe(true);
  });
});
```

Why: the schema is where the design's conditional rules live — a monograph slot must name a
monograph, a promotion slot must carry a poster and a call to action, and a window may not run
backwards.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/unit/hero-schemas.test.ts`

Expected output:

```
FAIL  tests/unit/hero-schemas.test.ts
Error: Failed to resolve import "@/src/modules/hero/domain/hero-schemas". Does the file exist?
 Test Files  1 failed (1)
```

### Step 3: Implement

File: `src/modules/hero/domain/hero-types.ts`

```ts
import type { UserRole } from "@/src/modules/identity/domain/auth-types";

/** The two kinds of billboard slot an administrator can curate. */
export const HERO_SLOT_KINDS = ["item", "promo"] as const;

export type HeroSlotKind = (typeof HERO_SLOT_KINDS)[number];

/**
 * A curated billboard slot. `kind = "item"` links a published monograph; `kind = "promo"` is a
 * free-standing promotion. Every override column is optional — an absent override means "derive the
 * value from the linked monograph".
 */
export type HeroSlot = {
  id: string;
  kind: HeroSlotKind;
  itemId?: string;
  sortOrder: number;
  active: boolean;
  /** ISO-8601 UTC. Compared lexicographically, so the read needs no cast. */
  startsAt?: string;
  /** ISO-8601 UTC, exclusive: the slot stops being active at this instant. */
  endsAt?: string;
  headline?: string;
  summary?: string;
  posterObjectKey?: string;
  videoObjectKey?: string;
  ctaLabel?: string;
  ctaHref?: string;
  createdAt: string;
  updatedAt: string;
};

/** The acting user, passed into the curator use cases as plain data. */
export type HeroActor = {
  id: string;
  roles: UserRole[];
};

/**
 * The persistence port. A partial edit and a reorder are both expressed as whole-row replacements,
 * so the port stays four methods and every driver implements one contract.
 */
export type HeroSlotRepository = {
  listHeroSlots(): Promise<HeroSlot[]>;
  createHeroSlot(slot: HeroSlot): Promise<HeroSlot>;
  /** Replaces the row carrying the same id; `undefined` when no such slot exists. */
  replaceHeroSlot(slot: HeroSlot): Promise<HeroSlot | undefined>;
  /** Removes the row; `true` when a row was removed. */
  deleteHeroSlot(id: string): Promise<boolean>;
};

/** The in-memory store shape, used by the memory driver and asserted on directly in tests. */
export type HeroSlotStore = {
  slots: HeroSlot[];
};
```

File: `src/modules/hero/domain/hero-errors.ts`

```ts
export type HeroErrorCode = "HERO_VALIDATION_FAILED" | "HERO_FORBIDDEN" | "HERO_NOT_FOUND";

export class HeroError extends Error {
  constructor(
    message: string,
    public readonly code: HeroErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "HeroError";
  }
}
```

File: `src/modules/hero/domain/hero-config.ts`

```ts
export type HeroStorageDriver = "auto" | "memory" | "postgres";

export function resolveHeroRepositoryDriver(): HeroStorageDriver {
  const driver = process.env.HERO_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}
```

File: `src/modules/hero/domain/hero-schemas.ts`

```ts
import { z } from "zod";

import { HERO_SLOT_KINDS } from "@/src/modules/hero/domain/hero-types";

/** A required ISO-8601 instant that parses to a real date. */
const isoInstantSchema = z
  .string()
  .trim()
  .min(1, "A time is required.")
  .refine((value) => !Number.isNaN(Date.parse(value)), "The time is not a valid ISO-8601 instant.");

/**
 * An optional text override. A blank string is treated as "no override", so a form may submit an
 * empty field; the value is bounded only when it is present.
 */
const optionalOverrideSchema = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value): string | undefined => (value.length === 0 ? undefined : value))
    .optional();

const sortOrderSchema = z
  .number()
  .int("The sort order must be a whole number.")
  .min(0, "The sort order cannot be negative.");

const overrideFields = {
  headline: optionalOverrideSchema(160, "The headline is too long."),
  summary: optionalOverrideSchema(400, "The summary is too long."),
  posterObjectKey: optionalOverrideSchema(512, "The poster object key is too long."),
  videoObjectKey: optionalOverrideSchema(512, "The video object key is too long."),
  ctaLabel: optionalOverrideSchema(60, "The call-to-action label is too long."),
  ctaHref: optionalOverrideSchema(512, "The call-to-action link is too long."),
};

const windowIssue = {
  message: "The slot end must be after the slot start.",
  path: ["endsAt"],
};

function withinWindow(value: { startsAt?: string; endsAt?: string }): boolean {
  if (value.startsAt === undefined || value.endsAt === undefined) {
    return true;
  }

  return Date.parse(value.endsAt) > Date.parse(value.startsAt);
}

/**
 * The create payload. A monograph slot must name the monograph it promotes; a promotion slot must
 * carry a headline, a poster, a call-to-action label, and a link.
 */
export const createHeroSlotSchema = z
  .object({
    kind: z.enum(HERO_SLOT_KINDS, { message: "A slot kind must be item or promo." }),
    itemId: z.string().trim().min(1, "A monograph id is required.").optional(),
    sortOrder: sortOrderSchema,
    active: z.boolean().optional(),
    startsAt: isoInstantSchema.optional(),
    endsAt: isoInstantSchema.optional(),
    headline: overrideFields.headline,
    summary: overrideFields.summary,
    posterObjectKey: overrideFields.posterObjectKey,
    videoObjectKey: overrideFields.videoObjectKey,
    ctaLabel: overrideFields.ctaLabel,
    ctaHref: overrideFields.ctaHref,
  })
  .refine(withinWindow, windowIssue)
  .superRefine((value, ctx) => {
    if (value.kind === "item" && value.itemId === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "A monograph slot must name a monograph.",
        path: ["itemId"],
      });
    }

    if (value.kind === "promo") {
      const required = ["headline", "posterObjectKey", "ctaLabel", "ctaHref"] as const;

      for (const field of required) {
        if (value[field] === undefined) {
          ctx.addIssue({
            code: "custom",
            message: "A promotion slot needs a headline, a poster, a call-to-action label, and a link.",
            path: [field],
          });
        }
      }
    }
  });

export type CreateHeroSlotPayload = z.infer<typeof createHeroSlotSchema>;

/**
 * The partial update payload. Only the window rule is checked here; the service merges the patch
 * onto the stored row and re-validates the result, which is what enforces the kind-conditional
 * rules on an edit.
 */
export const updateHeroSlotSchema = z
  .object({
    id: z.string().trim().min(1, "A slot id is required."),
    kind: z.enum(HERO_SLOT_KINDS, { message: "A slot kind must be item or promo." }).optional(),
    itemId: z.string().trim().min(1, "A monograph id is required.").optional(),
    sortOrder: sortOrderSchema.optional(),
    active: z.boolean().optional(),
    startsAt: isoInstantSchema.optional(),
    endsAt: isoInstantSchema.optional(),
    headline: overrideFields.headline,
    summary: overrideFields.summary,
    posterObjectKey: overrideFields.posterObjectKey,
    videoObjectKey: overrideFields.videoObjectKey,
    ctaLabel: overrideFields.ctaLabel,
    ctaHref: overrideFields.ctaHref,
  })
  .refine(withinWindow, windowIssue);

export type UpdateHeroSlotPayload = z.infer<typeof updateHeroSlotSchema>;

/** The reorder payload: the slot ids in the order they should appear. */
export const reorderHeroSlotsSchema = z.object({
  ids: z
    .array(z.string().trim().min(1, "A slot id cannot be blank."))
    .min(1, "At least one slot id is required."),
});

export type ReorderHeroSlotsPayload = z.infer<typeof reorderHeroSlotsSchema>;
```

File: `src/modules/hero/domain/hero-authorization.ts`

```ts
import type { UserRole } from "@/src/modules/identity/domain/auth-types";

const HERO_ROLES: readonly UserRole[] = ["admin"];

/**
 * Only administrators curate the billboard. It is the same narrow power as the announcement and
 * video admin surfaces, and the service re-checks it so no use case can be reached without it.
 */
export function canManageHero(roles: readonly UserRole[]): boolean {
  return roles.some((role) => HERO_ROLES.includes(role));
}
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/unit/hero-schemas.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/hero-schemas.test.ts (8 tests)
 Test Files  1 passed (1)
      Tests  8 passed (8)
```

### Step 5: Commit

Message:

```
feat(hero): add the hero domain model

The slot entity, its error union, the storage-driver resolver, the Zod
schemas that enforce the monograph/promotion rules and the schedule
window, and the administrator-only authorization predicate.
```

Files staged: `src/modules/hero/domain/hero-types.ts`,
`src/modules/hero/domain/hero-errors.ts`, `src/modules/hero/domain/hero-config.ts`,
`src/modules/hero/domain/hero-schemas.ts`, `src/modules/hero/domain/hero-authorization.ts`,
`tests/unit/hero-schemas.test.ts`

---

## Task 3: Hero slot repository

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `src/modules/hero/infrastructure/hero-store.ts`
- Create: `src/modules/hero/infrastructure/hero-repository.ts`
- Create: `src/modules/hero/infrastructure/postgres-hero-repository.ts`
- Create: `tests/unit/hero-repository.test.ts`
- Modify: none

### Step 1: Write the failing test

File: `tests/unit/hero-repository.test.ts`

```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { resolveHeroRepositoryDriver } from "@/src/modules/hero/domain/hero-config";
import type { HeroSlot } from "@/src/modules/hero/domain/hero-types";
import { getHeroSlotRepository } from "@/src/modules/hero/infrastructure/hero-repository";
import {
  getHeroSlotStore,
  getMemoryHeroSlotRepository,
  resetHeroSlotStoreForTesting,
} from "@/src/modules/hero/infrastructure/hero-store";

function buildSlot(overrides: Partial<HeroSlot> & { id: string }): HeroSlot {
  return Object.assign(
    {
      kind: "item" as const,
      itemId: "item-1",
      sortOrder: 0,
      active: true,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    },
    overrides,
  );
}

describe("hero slot repository", () => {
  const originalDriver = process.env.HERO_STORAGE_DRIVER;

  beforeEach(() => {
    resetHeroSlotStoreForTesting();
    delete process.env.HERO_STORAGE_DRIVER;
  });

  afterEach(() => {
    if (originalDriver === undefined) {
      delete process.env.HERO_STORAGE_DRIVER;
    } else {
      process.env.HERO_STORAGE_DRIVER = originalDriver;
    }
  });

  it("creates a slot and lists it in curated order", async () => {
    const repository = getMemoryHeroSlotRepository();

    await repository.createHeroSlot(buildSlot({ id: "slot-b", sortOrder: 2 }));
    await repository.createHeroSlot(buildSlot({ id: "slot-a", sortOrder: 1 }));

    const slots = await repository.listHeroSlots();

    expect(slots.map((slot) => slot.id)).toEqual(["slot-a", "slot-b"]);
    expect(getHeroSlotStore().slots).toHaveLength(2);
  });

  it("replaces a stored slot in place", async () => {
    const repository = getMemoryHeroSlotRepository();

    await repository.createHeroSlot(buildSlot({ id: "slot-a" }));

    const replaced = await repository.replaceHeroSlot(
      buildSlot({ id: "slot-a", active: false, headline: "Now streaming" }),
    );

    expect(replaced).toMatchObject({ id: "slot-a", active: false, headline: "Now streaming" });
    expect(getHeroSlotStore().slots).toHaveLength(1);
  });

  it("reports an absent slot when replacing one that does not exist", async () => {
    const repository = getMemoryHeroSlotRepository();

    await expect(repository.replaceHeroSlot(buildSlot({ id: "slot-missing" }))).resolves.toBeUndefined();
  });

  it("removes a slot once", async () => {
    const repository = getMemoryHeroSlotRepository();

    await repository.createHeroSlot(buildSlot({ id: "slot-a" }));

    await expect(repository.deleteHeroSlot("slot-a")).resolves.toBe(true);
    await expect(repository.deleteHeroSlot("slot-a")).resolves.toBe(false);
  });

  it("resolves the driver from the environment", () => {
    expect(resolveHeroRepositoryDriver()).toBe("auto");

    process.env.HERO_STORAGE_DRIVER = "memory";

    expect(resolveHeroRepositoryDriver()).toBe("memory");
  });

  it("uses the memory repository inside the test environment", () => {
    expect(getHeroSlotRepository()).toBe(getMemoryHeroSlotRepository());
  });
});
```

Why: the driver ladder is the same one the other modules use, and the memory repository is the
fixture every later Task's test relies on.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/unit/hero-repository.test.ts`

Expected output:

```
FAIL  tests/unit/hero-repository.test.ts
Error: Failed to resolve import "@/src/modules/hero/infrastructure/hero-store". Does the file exist?
 Test Files  1 failed (1)
```

### Step 3: Implement

File: `src/modules/hero/infrastructure/hero-store.ts`

```ts
import type { HeroSlot, HeroSlotRepository, HeroSlotStore } from "@/src/modules/hero/domain/hero-types";

declare global {
  var __okkhorHeroSlotStore: HeroSlotStore | undefined;
  var __okkhorMemoryHeroSlotRepository: HeroSlotRepository | undefined;
}

function createStore(): HeroSlotStore {
  return {
    slots: [],
  };
}

function inCuratedOrder(slots: HeroSlot[]): HeroSlot[] {
  return slots.slice().sort((left, right) => {
    if (left.sortOrder !== right.sortOrder) {
      return left.sortOrder - right.sortOrder;
    }

    return left.id.localeCompare(right.id);
  });
}

function createMemoryHeroSlotRepository(): HeroSlotRepository {
  return {
    async listHeroSlots() {
      return inCuratedOrder(getHeroSlotStore().slots);
    },
    async createHeroSlot(slot) {
      getHeroSlotStore().slots.push(slot);

      return slot;
    },
    async replaceHeroSlot(slot) {
      const slots = getHeroSlotStore().slots;
      const index = slots.findIndex((candidate) => candidate.id === slot.id);

      if (index === -1) {
        return undefined;
      }

      slots[index] = slot;

      return slot;
    },
    async deleteHeroSlot(id) {
      const slots = getHeroSlotStore().slots;
      const index = slots.findIndex((candidate) => candidate.id === id);

      if (index === -1) {
        return false;
      }

      slots.splice(index, 1);

      return true;
    },
  };
}

export function getHeroSlotStore(): HeroSlotStore {
  if (!globalThis.__okkhorHeroSlotStore) {
    globalThis.__okkhorHeroSlotStore = createStore();
  }

  return globalThis.__okkhorHeroSlotStore;
}

export function getMemoryHeroSlotRepository(): HeroSlotRepository {
  if (!globalThis.__okkhorMemoryHeroSlotRepository) {
    globalThis.__okkhorMemoryHeroSlotRepository = createMemoryHeroSlotRepository();
  }

  return globalThis.__okkhorMemoryHeroSlotRepository;
}

export function resetHeroSlotStoreForTesting() {
  globalThis.__okkhorHeroSlotStore = createStore();
  globalThis.__okkhorMemoryHeroSlotRepository = createMemoryHeroSlotRepository();
}
```

File: `src/modules/hero/infrastructure/hero-repository.ts`

```ts
import { resolveHeroRepositoryDriver } from "@/src/modules/hero/domain/hero-config";
import type { HeroSlotRepository } from "@/src/modules/hero/domain/hero-types";
import { getMemoryHeroSlotRepository } from "@/src/modules/hero/infrastructure/hero-store";
import { getPostgresHeroSlotRepository } from "@/src/modules/hero/infrastructure/postgres-hero-repository";

export function getHeroSlotRepository(): HeroSlotRepository {
  const driver = resolveHeroRepositoryDriver();

  if (driver === "memory") {
    return getMemoryHeroSlotRepository();
  }

  if (driver === "postgres") {
    return getPostgresHeroSlotRepository();
  }

  if (process.env.NODE_ENV === "test") {
    return getMemoryHeroSlotRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresHeroSlotRepository();
  }

  throw new Error(
    "Hero storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set HERO_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}
```

File: `src/modules/hero/infrastructure/postgres-hero-repository.ts`

```ts
import type { Pool } from "pg";

import type { HeroSlot, HeroSlotKind, HeroSlotRepository } from "@/src/modules/hero/domain/hero-types";
import { HERO_SLOT_KINDS } from "@/src/modules/hero/domain/hero-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresHeroSlotRow = {
  id: string;
  kind: string;
  item_id: string | null;
  sort_order: number;
  active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  headline: string | null;
  summary: string | null;
  poster_object_key: string | null;
  video_object_key: string | null;
  cta_label: string | null;
  cta_href: string | null;
  created_at: string;
  updated_at: string;
};

const HERO_SLOT_COLUMNS =
  "id, kind, item_id, sort_order, active, starts_at, ends_at, headline, summary, poster_object_key, video_object_key, cta_label, cta_href, created_at, updated_at";

const HERO_SLOT_UPDATE_SET =
  "kind = $2, item_id = $3, sort_order = $4, active = $5, starts_at = $6, ends_at = $7, headline = $8, summary = $9, poster_object_key = $10, video_object_key = $11, cta_label = $12, cta_href = $13, updated_at = $14";

function mapHeroSlotKind(kind: string): HeroSlotKind {
  return (HERO_SLOT_KINDS as readonly string[]).includes(kind) ? (kind as HeroSlotKind) : "item";
}

function mapHeroSlotRow(row: PostgresHeroSlotRow): HeroSlot {
  return {
    id: row.id,
    kind: mapHeroSlotKind(row.kind),
    itemId: row.item_id || undefined,
    sortOrder: row.sort_order,
    active: row.active,
    startsAt: row.starts_at || undefined,
    endsAt: row.ends_at || undefined,
    headline: row.headline || undefined,
    summary: row.summary || undefined,
    posterObjectKey: row.poster_object_key || undefined,
    videoObjectKey: row.video_object_key || undefined,
    ctaLabel: row.cta_label || undefined,
    ctaHref: row.cta_href || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function updateValues(slot: HeroSlot): unknown[] {
  return [
    slot.id,
    slot.kind,
    slot.itemId ?? null,
    slot.sortOrder,
    slot.active,
    slot.startsAt ?? null,
    slot.endsAt ?? null,
    slot.headline ?? null,
    slot.summary ?? null,
    slot.posterObjectKey ?? null,
    slot.videoObjectKey ?? null,
    slot.ctaLabel ?? null,
    slot.ctaHref ?? null,
    slot.updatedAt,
  ];
}

declare global {
  var __okkhorPostgresHeroSlotRepository: HeroSlotRepository | undefined;
}

function getPool(): Pool {
  return getSharedPostgresPool();
}

export function createPostgresHeroSlotRepository(pool: Pool): HeroSlotRepository {
  return {
    async listHeroSlots() {
      const result = await pool.query<PostgresHeroSlotRow>(
        `SELECT ${HERO_SLOT_COLUMNS} FROM hero_slots ORDER BY sort_order ASC, id ASC`,
      );

      return result.rows.map(mapHeroSlotRow);
    },
    async createHeroSlot(slot) {
      const result = await pool.query<PostgresHeroSlotRow>(
        `INSERT INTO hero_slots (id, kind, item_id, sort_order, active, starts_at, ends_at, headline, summary, poster_object_key, video_object_key, cta_label, cta_href, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING ${HERO_SLOT_COLUMNS}`,
        [
          slot.id,
          slot.kind,
          slot.itemId ?? null,
          slot.sortOrder,
          slot.active,
          slot.startsAt ?? null,
          slot.endsAt ?? null,
          slot.headline ?? null,
          slot.summary ?? null,
          slot.posterObjectKey ?? null,
          slot.videoObjectKey ?? null,
          slot.ctaLabel ?? null,
          slot.ctaHref ?? null,
          slot.createdAt,
          slot.updatedAt,
        ],
      );

      const row = result.rows[0];

      if (!row) {
        throw new Error("The hero slot insert returned no row.");
      }

      return mapHeroSlotRow(row);
    },
    async replaceHeroSlot(slot) {
      const result = await pool.query<PostgresHeroSlotRow>(
        `UPDATE hero_slots SET ${HERO_SLOT_UPDATE_SET} WHERE id = $1 RETURNING ${HERO_SLOT_COLUMNS}`,
        updateValues(slot),
      );

      const row = result.rows[0];

      return row ? mapHeroSlotRow(row) : undefined;
    },
    async deleteHeroSlot(id) {
      const result = await pool.query("DELETE FROM hero_slots WHERE id = $1", [id]);

      return (result.rowCount ?? 0) === 1;
    },
  };
}

export function getPostgresHeroSlotRepository(): HeroSlotRepository {
  if (!globalThis.__okkhorPostgresHeroSlotRepository) {
    globalThis.__okkhorPostgresHeroSlotRepository = createPostgresHeroSlotRepository(getPool());
  }

  return globalThis.__okkhorPostgresHeroSlotRepository;
}
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/unit/hero-repository.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/hero-repository.test.ts (6 tests)
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

### Step 5: Commit

Message:

```
feat(hero): add the hero slot repository

A four-method port with a memory driver and a parameterized Postgres
driver, selected by HERO_STORAGE_DRIVER with the same
memory/test/DATABASE_URL ladder the other modules use.
```

Files staged: `src/modules/hero/infrastructure/hero-store.ts`,
`src/modules/hero/infrastructure/hero-repository.ts`,
`src/modules/hero/infrastructure/postgres-hero-repository.ts`,
`tests/unit/hero-repository.test.ts`

---

## Task 4: Hero slot service

Owner: code-implementer
Estimated: 6 min

### Files

- Create: `src/modules/hero/application/hero-service.ts`
- Create: `tests/unit/hero-service.test.ts`
- Modify: none
- Delete: none

### Step 1: Write the failing test

File: `tests/unit/hero-service.test.ts`

```ts
import { beforeEach, describe, expect, it } from "vitest";

import {
  createHeroSlot,
  deleteHeroSlot,
  listActiveHeroSlots,
  listHeroSlots,
  parseUpdateHeroSlotInput,
  reorderHeroSlots,
  updateHeroSlot,
} from "@/src/modules/hero/application/hero-service";
import { HeroError } from "@/src/modules/hero/domain/hero-errors";
import type { HeroActor } from "@/src/modules/hero/domain/hero-types";
import { resetHeroSlotStoreForTesting } from "@/src/modules/hero/infrastructure/hero-store";

const admin: HeroActor = { id: "u-admin", roles: ["admin"] };
const member: HeroActor = { id: "u-member", roles: ["learner"] };

const monographInput = {
  kind: "item" as const,
  itemId: "item-1",
  sortOrder: 0,
};

beforeEach(() => {
  resetHeroSlotStoreForTesting();
});

describe("hero service", () => {
  it("rejects a curator without the admin role", async () => {
    await expect(listHeroSlots(member)).rejects.toMatchObject({
      code: "HERO_FORBIDDEN",
      status: 403,
    });
    await expect(createHeroSlot(member, monographInput)).rejects.toBeInstanceOf(HeroError);
  });

  it("creates a slot with a fresh id, the curated fields, and an active default", async () => {
    const slot = await createHeroSlot(admin, monographInput);

    expect(slot.id).toHaveLength(36);
    expect(slot).toMatchObject({ kind: "item", itemId: "item-1", sortOrder: 0, active: true });
    expect(Date.parse(slot.createdAt)).not.toBeNaN();
    expect(slot.createdAt).toBe(slot.updatedAt);
  });

  it("rejects a promotion slot with no poster", async () => {
    await expect(
      createHeroSlot(admin, {
        kind: "promo",
        sortOrder: 1,
        headline: "Now streaming",
        ctaLabel: "Watch",
        ctaHref: "/archive",
      }),
    ).rejects.toMatchObject({ code: "HERO_VALIDATION_FAILED", status: 400 });
  });

  it("filters the active read by the schedule window and the active flag", async () => {
    await createHeroSlot(admin, {
      ...monographInput,
      sortOrder: 0,
      startsAt: "2026-01-01T00:00:00.000Z",
    });
    await createHeroSlot(admin, {
      ...monographInput,
      itemId: "item-2",
      sortOrder: 1,
      endsAt: "2026-01-01T00:00:00.000Z",
    });
    const switchedOff = await createHeroSlot(admin, {
      ...monographInput,
      itemId: "item-3",
      sortOrder: 2,
    });
    await updateHeroSlot(admin, { id: switchedOff.id, active: false });

    const active = await listActiveHeroSlots("2026-06-01T00:00:00.000Z");

    expect(active.map((slot) => slot.itemId)).toEqual(["item-1"]);
  });

  it("keeps the curated order in the active read", async () => {
    await createHeroSlot(admin, { ...monographInput, itemId: "item-b", sortOrder: 2 });
    await createHeroSlot(admin, { ...monographInput, itemId: "item-a", sortOrder: 1 });

    const active = await listActiveHeroSlots("2026-06-01T00:00:00.000Z");

    expect(active.map((slot) => slot.itemId)).toEqual(["item-a", "item-b"]);
  });

  it("merges a partial edit onto the stored row and re-validates the result", async () => {
    const slot = await createHeroSlot(admin, monographInput);

    const updated = await updateHeroSlot(admin, {
      id: slot.id,
      headline: "Now streaming",
      sortOrder: 5,
    });

    expect(updated).toMatchObject({
      id: slot.id,
      headline: "Now streaming",
      sortOrder: 5,
      itemId: "item-1",
    });
    expect(updated.updatedAt >= updated.createdAt).toBe(true);
  });

  it("rejects an edit that leaves a promotion slot without its poster", async () => {
    const slot = await createHeroSlot(admin, {
      kind: "promo",
      sortOrder: 0,
      headline: "Now streaming",
      posterObjectKey: "hero/poster.webp",
      ctaLabel: "Watch",
      ctaHref: "/archive",
    });

    await expect(
      updateHeroSlot(admin, { id: slot.id, posterObjectKey: "" }),
    ).rejects.toMatchObject({ code: "HERO_VALIDATION_FAILED", status: 400 });
  });

  it("reports a missing slot on update and delete", async () => {
    await expect(updateHeroSlot(admin, { id: "missing", headline: "x" })).rejects.toMatchObject({
      code: "HERO_NOT_FOUND",
      status: 404,
    });
    await expect(deleteHeroSlot(admin, { id: "missing" })).rejects.toMatchObject({
      code: "HERO_NOT_FOUND",
      status: 404,
    });
  });

  it("normalises a reorder to a dense sequence", async () => {
    const first = await createHeroSlot(admin, { ...monographInput, itemId: "item-a", sortOrder: 0 });
    const second = await createHeroSlot(admin, { ...monographInput, itemId: "item-b", sortOrder: 1 });
    const third = await createHeroSlot(admin, { ...monographInput, itemId: "item-c", sortOrder: 2 });

    const reordered = await reorderHeroSlots(admin, { ids: [third.id, first.id, second.id] });

    expect(reordered.map((slot) => [slot.itemId, slot.sortOrder])).toEqual([
      ["item-c", 0],
      ["item-a", 1],
      ["item-b", 2],
    ]);
  });

  it("rejects a reorder with no ids", async () => {
    await expect(reorderHeroSlots(admin, { ids: [] })).rejects.toMatchObject({
      code: "HERO_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("rejects a window that ends before it starts", () => {
    expect(() =>
      parseUpdateHeroSlotInput({
        id: "slot-1",
        startsAt: "2026-06-01T00:00:00.000Z",
        endsAt: "2026-01-01T00:00:00.000Z",
      }),
    ).toThrowError(HeroError);
  });

  it("deletes a slot", async () => {
    const slot = await createHeroSlot(admin, monographInput);

    await deleteHeroSlot(admin, { id: slot.id });

    expect(await listHeroSlots(admin)).toEqual([]);
  });
});
```

Why: the service is where the four curation rules become real use cases — who may curate, what a
create stamps, how a partial edit is merged and re-checked, how a reorder becomes a dense sequence,
and which slots the public read returns at a given instant. Asserting all five through the public
functions keeps the test free of the repository's internals.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/unit/hero-service.test.ts`

Expected output:

```
 FAIL  tests/unit/hero-service.test.ts
Error: Failed to resolve import "@/src/modules/hero/application/hero-service" from "tests/unit/hero-service.test.ts". Does the file exist?
```

### Step 3: Implement

File: `src/modules/hero/application/hero-service.ts`

```ts
import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { canManageHero } from "@/src/modules/hero/domain/hero-authorization";
import { HeroError } from "@/src/modules/hero/domain/hero-errors";
import {
  createHeroSlotSchema,
  reorderHeroSlotsSchema,
  updateHeroSlotSchema,
  type CreateHeroSlotPayload,
  type ReorderHeroSlotsPayload,
  type UpdateHeroSlotPayload,
} from "@/src/modules/hero/domain/hero-schemas";
import type { HeroActor, HeroSlot } from "@/src/modules/hero/domain/hero-types";
import { getHeroSlotRepository } from "@/src/modules/hero/infrastructure/hero-repository";

function parseHeroSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Hero request failed validation.";
      throw new HeroError(detail, "HERO_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

/**
 * Only administrators curate the billboard. The endpoints and pages still gate on the role, but the
 * service re-checks it so no use case can be reached without it.
 */
function requireHeroManager(actor: HeroActor): void {
  if (!canManageHero(actor.roles)) {
    throw new HeroError(
      "Only administrators can manage the hero billboard.",
      "HERO_FORBIDDEN",
      403,
    );
  }
}

/** Validates a create payload, converting a schema failure into a 400 `HERO_VALIDATION_FAILED`. */
export function parseCreateHeroSlotInput(input: unknown): CreateHeroSlotPayload {
  return parseHeroSchema(createHeroSlotSchema, input);
}

/** Validates a partial edit, converting a schema failure into a 400 `HERO_VALIDATION_FAILED`. */
export function parseUpdateHeroSlotInput(input: unknown): UpdateHeroSlotPayload {
  return parseHeroSchema(updateHeroSlotSchema, input);
}

/** Validates a reorder request, converting a schema failure into a 400 `HERO_VALIDATION_FAILED`. */
export function parseReorderHeroSlotsInput(input: unknown): ReorderHeroSlotsPayload {
  return parseHeroSchema(reorderHeroSlotsSchema, input);
}

/** Whether a slot is switched on and inside its optional schedule window at `now` (ISO-8601 UTC). */
function isActiveAt(slot: HeroSlot, now: string): boolean {
  if (!slot.active) {
    return false;
  }

  if (slot.startsAt !== undefined && now < slot.startsAt) {
    return false;
  }

  if (slot.endsAt !== undefined && now >= slot.endsAt) {
    return false;
  }

  return true;
}

/** Lists every slot, curated order. Administrator-only. */
export async function listHeroSlots(actor: HeroActor): Promise<HeroSlot[]> {
  requireHeroManager(actor);

  return getHeroSlotRepository().listHeroSlots();
}

/**
 * The public read. It applies the schedule window and the active flag, and preserves the curated
 * order the repository returns, so the composition root only has to join the linked monographs and
 * resolve the object keys. `now` is an ISO-8601 UTC instant, which compares lexicographically.
 */
export async function listActiveHeroSlots(now: string): Promise<HeroSlot[]> {
  const slots = await getHeroSlotRepository().listHeroSlots();

  return slots.filter((slot) => isActiveAt(slot, now));
}

/** Composes a slot, stamped with a fresh id, the create/update time, and an `active` default. */
export async function createHeroSlot(actor: HeroActor, input: unknown): Promise<HeroSlot> {
  requireHeroManager(actor);

  const parsed = parseCreateHeroSlotInput(input);
  const timestamp = new Date().toISOString();
  const slot: HeroSlot = {
    id: randomUUID(),
    kind: parsed.kind,
    itemId: parsed.itemId,
    sortOrder: parsed.sortOrder,
    active: parsed.active ?? true,
    startsAt: parsed.startsAt,
    endsAt: parsed.endsAt,
    headline: parsed.headline,
    summary: parsed.summary,
    posterObjectKey: parsed.posterObjectKey,
    videoObjectKey: parsed.videoObjectKey,
    ctaLabel: parsed.ctaLabel,
    ctaHref: parsed.ctaHref,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  return getHeroSlotRepository().createHeroSlot(slot);
}

/**
 * Applies a partial edit. The patch is merged onto the stored row, the merged row is re-validated
 * through the create schema, and only then is it persisted — so the kind-conditional rules hold on
 * an edit as well as on a create. An unknown id is a 404 rather than a silent no-op.
 */
export async function updateHeroSlot(actor: HeroActor, input: unknown): Promise<HeroSlot> {
  requireHeroManager(actor);

  const parsed = parseUpdateHeroSlotInput(input);
  const { id: slotId, ...patch } = parsed;
  const existing = (await getHeroSlotRepository().listHeroSlots()).find(
    (slot) => slot.id === slotId,
  );

  if (!existing) {
    throw new HeroError("That hero slot does not exist.", "HERO_NOT_FOUND", 404);
  }

  const timestamp = new Date().toISOString();
  const merged = { ...existing, ...patch, updatedAt: timestamp };
  const validated = parseCreateHeroSlotInput(merged);
  const slot: HeroSlot = {
    id: existing.id,
    kind: validated.kind,
    itemId: validated.itemId,
    sortOrder: validated.sortOrder,
    active: validated.active ?? existing.active,
    startsAt: validated.startsAt,
    endsAt: validated.endsAt,
    headline: validated.headline,
    summary: validated.summary,
    posterObjectKey: validated.posterObjectKey,
    videoObjectKey: validated.videoObjectKey,
    ctaLabel: validated.ctaLabel,
    ctaHref: validated.ctaHref,
    createdAt: existing.createdAt,
    updatedAt: timestamp,
  };
  const replaced = await getHeroSlotRepository().replaceHeroSlot(slot);

  if (!replaced) {
    throw new HeroError("That hero slot does not exist.", "HERO_NOT_FOUND", 404);
  }

  return replaced;
}

/**
 * Renumbers the given ids into a dense sequence (`0..n-1`) in the order supplied, so a drag is
 * persisted as plain integers. Ids that no longer exist are ignored, which keeps a stale client
 * request from failing the whole reorder.
 */
export async function reorderHeroSlots(actor: HeroActor, input: unknown): Promise<HeroSlot[]> {
  requireHeroManager(actor);

  const parsed = parseReorderHeroSlotsInput(input);
  const slots = await getHeroSlotRepository().listHeroSlots();
  const byId = new Map(slots.map((slot) => [slot.id, slot]));
  const timestamp = new Date().toISOString();
  const reordered: HeroSlot[] = [];

  for (const id of parsed.ids) {
    const slot = byId.get(id);

    if (slot) {
      reordered.push({ ...slot, sortOrder: reordered.length, updatedAt: timestamp });
    }
  }

  for (const slot of reordered) {
    await getHeroSlotRepository().replaceHeroSlot(slot);
  }

  return reordered;
}

/** Removes a slot. An unknown id is a 404 rather than a silent no-op. */
export async function deleteHeroSlot(actor: HeroActor, input: { id?: string }): Promise<void> {
  requireHeroManager(actor);

  const id = input.id?.trim() ?? "";

  if (id.length === 0) {
    throw new HeroError("A slot id is required.", "HERO_VALIDATION_FAILED", 400);
  }

  const removed = await getHeroSlotRepository().deleteHeroSlot(id);

  if (!removed) {
    throw new HeroError("That hero slot does not exist.", "HERO_NOT_FOUND", 404);
  }
}
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/unit/hero-service.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/hero-service.test.ts (12 tests)
 Test Files  1 passed (1)
      Tests  12 passed (12)
```

### Step 5: Commit

Message:

```
feat(hero): add the hero slot service

The curator use cases (create, partial edit with re-validation, dense
reorder, delete) plus the public windowed read, each re-checking the
admin capability and converting a schema failure into a 400.
```

Files staged: `src/modules/hero/application/hero-service.ts`,
`tests/unit/hero-service.test.ts`

---

## Task 5: HeroMedia island

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `src/modules/experience/ui/consumer/hero-media.tsx`
- Create: `tests/integration/hero-media.test.tsx`
- Modify: none
- Delete: none

### Step 1: Write the failing test

File: `tests/integration/hero-media.test.tsx`

```tsx
import { fireEvent, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HeroMedia } from "@/src/modules/experience/ui/consumer/hero-media";
import { WATCH_PROGRESS_KEY } from "@/src/modules/experience/ui/consumer/watch-state";

const playSpy = vi.fn(async () => {});
const pauseSpy = vi.fn(() => {});

beforeEach(() => {
  window.localStorage.clear();
  playSpy.mockClear();
  pauseSpy.mockClear();
  // jsdom does not implement media playback; mounting the video only needs the calls to be observable.
  HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
  HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
});

describe("HeroMedia island", () => {
  it("renders only the artwork when the slot has no video", () => {
    const { container } = render(
      <HeroMedia title="Ocean currents" posterSrc="/images/archive-hero.webp" />,
    );

    expect(container.querySelector("video")).toBeNull();
    expect(container.querySelector("img")).toHaveAttribute("src", "/images/archive-hero.webp");
  });

  it("layers a video over the artwork when the slot is playable", () => {
    const { container } = render(
      <HeroMedia
        title="Ocean currents"
        posterSrc="/images/archive-hero.webp"
        videoSrc="https://cdn.example.test/hero.mp4"
      />,
    );

    expect(container.querySelector("video")).toHaveAttribute(
      "src",
      "https://cdn.example.test/hero.mp4",
    );
    expect(container.querySelector("img")).toHaveAttribute("src", "/images/archive-hero.webp");
  });

  it("leaves the video transparent until it can play", () => {
    const { container } = render(
      <HeroMedia
        title="Ocean currents"
        posterSrc="/images/archive-hero.webp"
        videoSrc="https://cdn.example.test/hero.mp4"
      />,
    );

    const video = container.querySelector("video");

    expect(video?.className).toContain("opacity-0");
    expect(video?.className).not.toContain("opacity-100");
  });

  it("writes no watch progress", () => {
    const { container } = render(
      <HeroMedia
        title="Ocean currents"
        posterSrc="/images/archive-hero.webp"
        videoSrc="https://cdn.example.test/hero.mp4"
      />,
    );
    const video = container.querySelector("video");

    fireEvent.timeUpdate(video as HTMLVideoElement, {
      target: { currentTime: 240, duration: 600 },
    });

    expect(window.localStorage.getItem(WATCH_PROGRESS_KEY)).toBeNull();
  });
});
```

Why: the island's whole reason to exist is that it renders *only* media — the artwork on its own
when there is no video, a video layered over the artwork when there is, revealed only once it can
play, and never a watch-progress write (the defect the old `WatchPlayer`-based hero had).

### Step 2: Run to confirm failure

Command: `npx vitest run tests/integration/hero-media.test.tsx`

Expected output:

```
 FAIL  tests/integration/hero-media.test.tsx
Error: Failed to resolve import "@/src/modules/experience/ui/consumer/hero-media" from "tests/integration/hero-media.test.tsx". Does the file exist?
```

### Step 3: Implement

File: `src/modules/experience/ui/consumer/hero-media.tsx`

```tsx
"use client";

import { useEffect, useState } from "react";

/**
 * Mirrors the player's guard, so the billboard honours the same reduced-motion preference. `jsdom`
 * leaves `window.matchMedia` undefined, which reads as "motion is allowed" and is why the tests can
 * mount the video directly.
 */
function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }

  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export type HeroMediaProps = {
  title: string;
  posterSrc: string;
  /** Present only when the slot is actually playable; absent renders the artwork alone. */
  videoSrc?: string;
  /** Position classes for the wrapper; defaults to filling a positioned parent. */
  className?: string;
};

/**
 * The billboard's media layer and nothing else. The artwork is always mounted; a video is layered
 * over it and revealed only once it can play, so a slot never shows a broken frame. It holds no
 * controls, no transport, and no error string, and it writes no watch progress.
 *
 * The artwork is a plain `<img>` rather than `next/image`: the URL may come from an object store the
 * `next.config.ts` allowlist does not know, and the repo already carries the same escape hatch on
 * the player's decorative brand mark.
 */
export function HeroMedia({ title, posterSrc, videoSrc, className }: HeroMediaProps) {
  const [allowMotion, setAllowMotion] = useState(false);
  const [playable, setPlayable] = useState(false);

  useEffect(() => {
    setAllowMotion(!prefersReducedMotion());
  }, []);

  return (
    <div className={className ?? "absolute inset-0"}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the artwork is served from an asset host outside the next/image allowlist */}
      <img src={posterSrc} alt="" className="absolute inset-0 h-full w-full object-cover" />
      {allowMotion && videoSrc ? (
        <video
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 motion-reduce:transition-none ${
            playable ? "opacity-100" : "opacity-0"
          }`}
          src={videoSrc}
          aria-label={`${title} preview`}
          muted
          loop
          playsInline
          autoPlay
          preload="auto"
          onCanPlay={() => setPlayable(true)}
        />
      ) : null}
    </div>
  );
}
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/integration/hero-media.test.tsx` (same as Step 2)

Expected output:

```
 ✓ tests/integration/hero-media.test.tsx (4 tests)
 Test Files  1 passed (1)
      Tests  4 passed (4)
```

### Step 5: Commit

Message:

```
feat(hero): add the HeroMedia island

An artwork-always, video-when-playable media layer with no chrome and
no watch-progress writes, so a billboard slot can never render the
player's unavailable card.
```

Files staged: `src/modules/experience/ui/consumer/hero-media.tsx`,
`tests/integration/hero-media.test.tsx`

---

## Task 6: HeroBillboard island and barrel

Owner: code-implementer
Estimated: 6 min

### Files

- Create: `src/modules/experience/ui/consumer/hero-billboard.tsx`
- Create: `tests/integration/hero-billboard.test.tsx`
- Modify: `src/modules/experience/ui/consumer/index.ts`
- Delete: none

### Step 1: Write the failing test

File: `tests/integration/hero-billboard.test.tsx`

```tsx
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  HeroBillboard,
  type HeroSlide,
} from "@/src/modules/experience/ui/consumer/hero-billboard";

const SLIDES: HeroSlide[] = [
  {
    id: "slide-1",
    headline: "Why did the deep Atlantic circulation weaken?",
    summary: "A new reconstruction of the last interglacial.",
    meta: "Oceanography · 2026 · Intermediate",
    posterSrc: "/images/archive-hero.webp",
    videoSrc: "https://cdn.example.test/one.mp4",
    primaryCta: { label: "Watch", href: "/archive/slide-1" },
    secondaryCta: { label: "Read Paper", href: "https://doi.example/1" },
  },
  {
    id: "slide-2",
    headline: "Mapping the urban heat island",
    summary: "Satellite thermography across forty cities.",
    meta: "Climate · 2026 · Beginner",
    posterSrc: "/images/cover-2.webp",
    primaryCta: { label: "Read Paper", href: "https://doi.example/2" },
  },
];

function activeLayer(container: HTMLElement): Element | null {
  return container.querySelector('[data-active="true"]');
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  // jsdom does not implement media playback; mounting the active video only needs the calls to be observable.
  HTMLMediaElement.prototype.play = vi.fn(async () => {}) as unknown as HTMLMediaElement["play"];
  HTMLMediaElement.prototype.pause = vi.fn(() => {}) as unknown as HTMLMediaElement["pause"];
});

afterEach(() => {
  vi.useRealTimers();
});

describe("HeroBillboard island", () => {
  it("renders one dot per slot and starts on the first", () => {
    const { container } = render(<HeroBillboard slides={SLIDES} />);

    expect(screen.getAllByRole("button", { name: /^Spotlight / })).toHaveLength(2);
    expect(activeLayer(container)?.getAttribute("data-hero-slide")).toBe("slide-1");
    expect(activeLayer(container)?.textContent).toContain(SLIDES[0].headline);
  });

  it("advances to the next slot after the rotation interval", () => {
    const { container } = render(<HeroBillboard slides={SLIDES} />);

    act(() => {
      vi.advanceTimersByTime(8000);
    });

    expect(activeLayer(container)?.getAttribute("data-hero-slide")).toBe("slide-2");
  });

  it("keeps every layer mounted so the crossfade never shows a black frame", () => {
    const { container } = render(<HeroBillboard slides={SLIDES} />);

    const layers = container.querySelectorAll("[data-hero-slide]");

    expect(layers).toHaveLength(2);
    layers.forEach((layer) => expect(layer.className).toContain("duration-700"));
  });

  it("pauses the rotation while the pointer is over the billboard", () => {
    const { container } = render(<HeroBillboard slides={SLIDES} />);
    const region = screen.getByRole("region", { name: /featured archive monograph/i });

    fireEvent.mouseEnter(region);
    act(() => {
      vi.advanceTimersByTime(8000);
    });

    expect(activeLayer(container)?.getAttribute("data-hero-slide")).toBe("slide-1");

    fireEvent.mouseLeave(region);
    act(() => {
      vi.advanceTimersByTime(8000);
    });

    expect(activeLayer(container)?.getAttribute("data-hero-slide")).toBe("slide-2");
  });

  it("does not show dots or rotate for a single slot", () => {
    render(<HeroBillboard slides={[SLIDES[0]]} />);

    expect(screen.queryByRole("button", { name: /^Spotlight / })).toBeNull();
  });

  it("stays on the first slot when the visitor prefers reduced motion", () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }) as unknown as typeof window.matchMedia;

    const { container } = render(<HeroBillboard slides={SLIDES} />);

    act(() => {
      vi.advanceTimersByTime(8000);
    });

    expect(activeLayer(container)?.getAttribute("data-hero-slide")).toBe("slide-1");

    window.matchMedia = original;
  });
});
```

Why: the billboard is the only part with timing, so the tests pin the four behaviours that are easy
to get wrong — it advances on the timer, it keeps the outgoing layer mounted (both layers carry the
crossfade class), a pointer pauses it, and reduced motion freezes it on the first slot.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/integration/hero-billboard.test.tsx`

Expected output:

```
 FAIL  tests/integration/hero-billboard.test.tsx
Error: Failed to resolve import "@/src/modules/experience/ui/consumer/hero-billboard" from "tests/integration/hero-billboard.test.tsx". Does the file exist?
```

### Step 3: Implement

File: `src/modules/experience/ui/consumer/hero-billboard.tsx`

```tsx
"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { HeroMedia } from "./hero-media";

/** The presentation contract the archive page composes on the server (design §6). */
export type HeroSlide = {
  id: string;
  headline: string;
  summary: string;
  /** Server-composed: discipline · date · difficulty. */
  meta: string;
  posterSrc: string;
  /** Present only when the slide is actually playable. */
  videoSrc?: string;
  primaryCta: { label: string; href: string };
  /** "Read Paper" on a monograph slot. */
  secondaryCta?: { label: string; href: string };
};

const HERO_ROTATION_MS = 8000;

/** Mirrors the player's guard; `jsdom` leaves `window.matchMedia` undefined, which reads as false. */
function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }

  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The archive billboard: a full-bleed stack of curated slides that crossfades on a timer. Every
 * layer stays mounted, so the outgoing artwork fades out beneath the incoming one and there is never
 * a black frame; only the active layer is given its video, so at most one video plays. A single slot
 * rotates nothing and shows no dots, and a visitor who prefers reduced motion keeps the first slot.
 */
export function HeroBillboard({ slides }: { slides: HeroSlide[] }) {
  const [reducedMotion, setReducedMotion] = useState(false);
  const [paused, setPaused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setReducedMotion(prefersReducedMotion());
  }, []);

  const count = slides.length;

  useEffect(() => {
    if (reducedMotion || paused || count <= 1) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((index) => (index + 1) % count);
    }, HERO_ROTATION_MS);

    return () => window.clearInterval(timer);
  }, [reducedMotion, paused, count]);

  const select = useCallback(
    (next: number) => {
      if (count === 0) {
        return;
      }

      setActiveIndex(((next % count) + count) % count);
    },
    [count],
  );

  if (count === 0) {
    return null;
  }

  const active = activeIndex % count;

  return (
    <section
      aria-label="Featured archive monograph"
      className="relative overflow-hidden rounded-2xl border border-outline-variant/30 bg-surface-container-low"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="relative min-h-[340px]">
        {slides.map((slide, index) => {
          const isActive = index === active;

          return (
            <div
              key={slide.id}
              data-hero-slide={slide.id}
              data-active={isActive ? "true" : "false"}
              aria-hidden={!isActive}
              className={`absolute inset-0 transition-opacity duration-700 motion-reduce:transition-none ${
                isActive ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
            >
              <HeroMedia
                title={slide.headline}
                posterSrc={slide.posterSrc}
                videoSrc={isActive ? slide.videoSrc : undefined}
              />
              <div className="absolute inset-0 bg-gradient-to-r from-surface-container-low via-surface-container-low/70 to-transparent" />
              <div className="relative z-10 flex h-full max-w-2xl flex-col justify-end gap-4 p-6 sm:p-10">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">
                  Featured Monograph
                </p>
                <h2 className="font-headline text-2xl font-extrabold leading-tight tracking-tight text-balance text-on-surface sm:text-4xl">
                  {slide.headline}
                </h2>
                <p className="line-clamp-2 max-w-xl text-sm text-on-surface-variant">
                  {slide.summary}
                </p>
                {slide.meta ? (
                  <p className="text-xs text-on-surface-variant">{slide.meta}</p>
                ) : null}
                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href={slide.primaryCta.href}
                    className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-colors hover:bg-primary/90"
                  >
                    <span className="material-symbols-outlined text-lg">play_arrow</span>
                    {slide.primaryCta.label}
                  </Link>
                  {slide.secondaryCta ? (
                    <Link
                      href={slide.secondaryCta.href}
                      className="inline-flex items-center gap-2 rounded-full border border-outline-variant px-5 py-2.5 text-sm font-bold text-on-surface transition-colors hover:bg-surface-container"
                    >
                      {slide.secondaryCta.label}
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {count > 1 ? (
        <div className="absolute bottom-4 right-4 z-20 flex items-center gap-3">
          <div className="flex items-center gap-2">
            {slides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                aria-label={`Spotlight ${slide.headline}`}
                aria-current={index === active ? "true" : undefined}
                onClick={() => select(index)}
                className={`h-2 rounded-full transition-all ${
                  index === active ? "w-7 bg-primary" : "w-2 bg-outline-variant hover:bg-outline"
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            aria-label="Previous spotlight"
            onClick={() => select(active - 1)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-container/80 text-on-surface transition-colors hover:bg-surface-container"
          >
            <span className="material-symbols-outlined">chevron_left</span>
          </button>
          <button
            type="button"
            aria-label="Next spotlight"
            onClick={() => select(active + 1)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-container/80 text-on-surface transition-colors hover:bg-surface-container"
          >
            <span className="material-symbols-outlined">chevron_right</span>
          </button>
        </div>
      ) : null}
    </section>
  );
}
```

File: `src/modules/experience/ui/consumer/index.ts`

```ts
export { OkkhorConsumerShell } from "./consumer-shell";
export type { ConsumerShellViewer } from "./consumer-shell";
export { WatchScreen } from "./watch-screen";
export { WatchTitleScreen } from "./watch-title-screen";
export type { WatchTitleView, WatchTitlePaper } from "./watch-title-screen";
export { WatchPlayer } from "./watch-player";
export type { WatchPlayerProps, WatchPlayerTrack } from "./watch-player";
export { resolvePlaybackSource } from "./playback-source";
export type { PlaybackSource } from "./playback-source";
export type { ArchiveCardItem, DisciplineFacet } from "./catalog-types";
export { ArchiveLandingScreen } from "./archive-landing-screen";
export { ConsumerHomeScreen } from "./home-screen";
export type { HomeSessionItem, HomeThreadItem } from "./home-screen";
export { ScholarsDirectoryScreen } from "./scholars-directory-screen";
export type { ScholarDirectoryCard } from "./scholars-directory-screen";
export { NotificationCenterScreen } from "./notification-center-screen";
export type {
  ConsumerInboxGroup,
  ConsumerInboxItem,
  ConsumerInboxLabels,
} from "./notification-center-screen";
export { GlobalSearchOverlay } from "./global-search-overlay";
export { KeyboardShortcutsOverlay } from "./keyboard-shortcuts-overlay";
export { resolveResearchCover } from "./cover-art";
export {
  buildResearchBibtex,
  downloadResearchBibtex,
  downloadResearchMonographHtml,
  downloadResearchNotesMarkdown,
} from "./research-exports";
export { HeroBillboard } from "./hero-billboard";
export type { HeroSlide } from "./hero-billboard";
export { HeroMedia } from "./hero-media";
export type { HeroMediaProps } from "./hero-media";
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/integration/hero-billboard.test.tsx` (same as Step 2)

Expected output:

```
 ✓ tests/integration/hero-billboard.test.tsx (6 tests)
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

### Step 5: Commit

Message:

```
feat(hero): add the HeroBillboard island

A timer-rotated stack of curated slides that crossfades between
always-mounted layers, pauses on hover and focus, honours reduced
motion, and exposes the slots as accessible dots and arrows.
```

Files staged: `src/modules/experience/ui/consumer/hero-billboard.tsx`,
`src/modules/experience/ui/consumer/index.ts`,
`tests/integration/hero-billboard.test.tsx`

---

## Task 7: Wire the read path

Owner: code-implementer
Estimated: 6 min

### Files

- Create: none
- Modify: `src/modules/experience/ui/consumer/watch-screen.tsx`
- Modify: `app/(okhor)/archive/page.tsx`
- Modify: `tests/integration/watch-catalog-page.test.tsx`
- Delete: none

### Step 1: Write the failing test

File: `tests/integration/watch-catalog-page.test.tsx`

In `tests/integration/watch-catalog-page.test.tsx`, widen the `@testing-library/react` import on line 1.

replace:
```tsx
import { render, screen } from "@testing-library/react";
```

with:
```tsx
import { render, screen, within } from "@testing-library/react";
```

Then insert these two tests immediately after the `"shows a returning visitor a real Continue Watching row"` test closes on line 84.

```tsx
  it("renders a curated hero slide when the page supplies one", () => {
    render(
      <ScholarOsChromeProvider showToast={vi.fn()}>
        <WatchScreen
          items={ITEMS}
          disciplines={[{ name: "oceanography", count: 1 }]}
          heroSlides={[
            {
              id: "curated-1",
              headline: "Curated spotlight",
              summary: "Hand-picked by the editorial desk.",
              meta: "Oceanography · 2026",
              posterSrc: "/images/archive-hero.webp",
              primaryCta: { label: "Watch", href: "/archive/curated-1" },
            },
          ]}
          initialSavedIds={[]}
          isAuthenticated={false}
        />
      </ScholarOsChromeProvider>,
    );

    const hero = screen.getByRole("region", { name: "Featured archive monograph" });

    expect(within(hero).getByText("Curated spotlight")).toBeInTheDocument();
  });

  it("falls back to the newest monographs when no slide is curated", () => {
    renderCatalog();

    const hero = screen.getByRole("region", { name: "Featured archive monograph" });

    expect(within(hero).getByText(ITEMS[0].title)).toBeInTheDocument();
  });
```

Why: the hero must render the administrator's curated slots when the page supplies them and fall back to the newest-three heuristic when it does not, so the shipped page never regresses to an empty hero.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/integration/watch-catalog-page.test.tsx`

Expected output:

```
 FAIL  tests/integration/watch-catalog-page.test.tsx > watch catalog > renders a curated hero slide when the page supplies one
TestingLibraryElementError: Unable to find an element with the text: Curated spotlight.
```

### Step 3: Implement

Files:
- Modify: `src/modules/experience/ui/consumer/watch-screen.tsx` (delete the player-based hero and its state, accept a `heroSlides` prop)
- Modify: `app/(okhor)/archive/page.tsx` (read the active slots and compose slides)
- Modify: `tests/integration/watch-catalog-page.test.tsx` (Step 1)

File: `src/modules/experience/ui/consumer/watch-screen.tsx`

Replace the two player imports at lines 27-28.

replace:
```tsx
import { resolvePlaybackSource } from "./playback-source";
import { WatchPlayer } from "./watch-player";
```

with:
```tsx
import { HeroBillboard, type HeroSlide } from "./hero-billboard";
```

Delete the now-unused hero playback fallback at lines 41-45.

delete:
```tsx
/** Hero playback lookup fallback, so the island renders without a server-provided map. */
const EMPTY_HERO_PLAYBACK: ReadonlyMap<
  string,
  { videoProvider?: string; videoReference?: string }
> = new Map();

```

Replace the component signature, destructuring and prop types at lines 245-265.

replace:
```tsx
export function WatchScreen({
  items,
  initialSavedIds,
  isAuthenticated,
  initialQuery = "",
  initialTag = "ALL",
  heroPlaybackByItemId = EMPTY_HERO_PLAYBACK,
  episodeDurationByItemId = EMPTY_EPISODE_DURATIONS,
}: {
  items: ArchiveCardItem[];
  initialSavedIds: string[];
  isAuthenticated: boolean;
  initialQuery?: string;
  initialTag?: string;
  disciplines?: DisciplineFacet[];
  heroPlaybackByItemId?: ReadonlyMap<
    string,
    { videoProvider?: string; videoReference?: string }
  >;
  episodeDurationByItemId?: ReadonlyMap<string, number>;
}) {
```

with:
```tsx
export function WatchScreen({
  items,
  initialSavedIds,
  isAuthenticated,
  initialQuery = "",
  initialTag = "ALL",
  heroSlides: curatedHeroSlides,
  episodeDurationByItemId = EMPTY_EPISODE_DURATIONS,
}: {
  items: ArchiveCardItem[];
  initialSavedIds: string[];
  isAuthenticated: boolean;
  initialQuery?: string;
  initialTag?: string;
  disciplines?: DisciplineFacet[];
  heroSlides?: HeroSlide[];
  episodeDurationByItemId?: ReadonlyMap<string, number>;
}) {
```

Insert the slide resolution immediately after the `episodes` memo, which ends at line 272.

replace:
```tsx
  const episodes = useMemo(
    () => toArchiveEpisodes(items, episodeDurationByItemId),
    [items, episodeDurationByItemId],
  );
```

with:
```tsx
  const episodes = useMemo(
    () => toArchiveEpisodes(items, episodeDurationByItemId),
    [items, episodeDurationByItemId],
  );

  // Curated slots win; the newest three monographs keep the hero populated until an administrator
  // curates the billboard.
  const heroSlides = useMemo<HeroSlide[]>(() => {
    if (curatedHeroSlides && curatedHeroSlides.length > 0) {
      return curatedHeroSlides;
    }
    return episodes.slice(0, 3).map((episode) => ({
      id: episode.id,
      headline: episode.title,
      summary: episode.summary,
      meta: `${episode.discipline} · ${episode.duration ?? episode.date} · ${episode.difficulty}`,
      posterSrc: episode.image,
      primaryCta: { label: "Watch", href: `/archive/${episode.id}` },
    }));
  }, [episodes, curatedHeroSlides]);
```

Delete the two hero state hooks at lines 286-287.

delete:
```tsx
  const [heroPaused, setHeroPaused] = useState(false);
  const [heroIndex, setHeroIndex] = useState(0);
```

Delete the billboard slice and the rotation effect at lines 420-431.

delete:
```tsx
  const heroBillboards = useMemo(() => episodes.slice(0, 3), [episodes]);

  // Auto-rotate the hero spotlight every 8s unless paused or previewing.
  useEffect(() => {
    if (heroPaused || previewEpisode || heroBillboards.length <= 1) {
      return;
    }
    const timer = window.setInterval(() => {
      setHeroIndex((idx) => (idx + 1) % heroBillboards.length);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [heroPaused, previewEpisode, heroBillboards.length]);

```

Delete the hero derivations at lines 785-787.

delete:
```tsx
  const activeHero = heroBillboards[heroIndex % heroBillboards.length] ?? episodes[0];
  const heroWatchedSeconds = activeHero ? watchProgress[activeHero.id] ?? 0 : 0;
  const isHeroSaved = activeHero ? savedIds.has(activeHero.id) : false;

```

Delete `handleJumpToLatest` at lines 855-860; `resetAllFilters` stays because four other call sites keep it.

delete:
```tsx
  const handleJumpToLatest = () => {
    resetAllFilters();
    window.setTimeout(() => {
      recentSectionRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 50);
  };

```

Replace the whole inline hero at lines 1389-1557 with the island.

replace:
```tsx
              {/* Featured Premiere Billboard Hero with Arrow Slide */}
              {activeHero && (
                <section
                  aria-label="Featured archive monograph"
                  onMouseEnter={() => setHeroPaused(true)}
                  onMouseLeave={() => setHeroPaused(false)}
                  onFocus={() => setHeroPaused(true)}
                  onBlur={() => setHeroPaused(false)}
                  className="relative rounded-2xl overflow-hidden border border-outline-variant/30 bg-surface-container-low"
                >
```

with:
```tsx
              <HeroBillboard slides={heroSlides} />
```

Because the replaced region runs to line 1557, the closing `</section>` and `)}` of the old hero are removed with it; the `<>` fragment opened on line 1388 and the `{savedIds.size > 0 && (` shelf on line 1559 are untouched.

File: `app/(okhor)/archive/page.tsx`

Add the imports the read needs.

replace:
```tsx
import type {
  ArchiveCardItem,
  DisciplineFacet,
} from "@/src/modules/experience/ui/consumer/catalog-types";
import { WatchScreen } from "@/src/modules/experience/ui/consumer/watch-screen";
import { listPublishedEpisodes } from "@/src/modules/episodes/application/episode-service";
import { getUserProfilesByIds } from "@/src/modules/identity/application/auth-service";
import { listSavedItems } from "@/src/modules/library/application/library-service";
```

with:
```tsx
import type {
  ArchiveCardItem,
  DisciplineFacet,
} from "@/src/modules/experience/ui/consumer/catalog-types";
import { resolveResearchCover } from "@/src/modules/experience/ui/consumer/cover-art";
import type { HeroSlide } from "@/src/modules/experience/ui/consumer/hero-billboard";
import { WatchScreen } from "@/src/modules/experience/ui/consumer/watch-screen";
import { listPublishedEpisodes } from "@/src/modules/episodes/application/episode-service";
import { listActiveHeroSlots } from "@/src/modules/hero/application/hero-service";
import { getUserProfilesByIds } from "@/src/modules/identity/application/auth-service";
import { listSavedItems } from "@/src/modules/library/application/library-service";
import { getObjectStore } from "@/src/modules/media/infrastructure/object-store";
```

Read the active slots alongside the existing page reads and compose the slides.

replace:
```tsx
  const [viewer, publishedPage, tagCounts, episodePage, params] = await Promise.all([
    getSettingsViewer(),
    listPublishedItems({ limit: 50 }),
    listDistinctPublishedTags(),
    listPublishedEpisodes({ limit: 50 }),
    searchParams ?? Promise.resolve({} as { q?: string; tag?: string }),
  ]);
  const published = publishedPage.items;
```

with:
```tsx
  const [viewer, publishedPage, tagCounts, episodePage, activeHeroSlots, params] = await Promise.all([
    getSettingsViewer(),
    listPublishedItems({ limit: 50 }),
    listDistinctPublishedTags(),
    listPublishedEpisodes({ limit: 50 }),
    listActiveHeroSlots(new Date().toISOString()),
    searchParams ?? Promise.resolve({} as { q?: string; tag?: string }),
  ]);
  const published = publishedPage.items;

  const objectStore = getObjectStore();
  const publishedById = new Map(published.map((item) => [item.id, item]));

  // A curated slot carries whatever the administrator overrode and falls back to the linked
  // monograph for the rest. `publicUrl` is `undefined` under the memory driver, so the poster drops
  // through to the shared archive cover artwork and an override video is simply omitted.
  const heroSlides: HeroSlide[] = activeHeroSlots.map((slot) => {
    const item = slot.itemId ? publishedById.get(slot.itemId) : undefined;
    const year = item?.publishedAt
      ? new Date(item.publishedAt).getUTCFullYear().toString()
      : undefined;
    const metaParts = [item?.tags[0], year].filter((part): part is string => Boolean(part));

    return {
      id: slot.id,
      headline: slot.headline ?? item?.title ?? "Featured monograph",
      summary: slot.summary ?? item?.abstract ?? "",
      meta: metaParts.length > 0 ? metaParts.join(" · ") : undefined,
      posterSrc:
        (slot.posterObjectKey ? objectStore.publicUrl(slot.posterObjectKey) : undefined) ??
        (item ? resolveResearchCover(item) : undefined) ??
        "/images/archive-hero.webp",
      videoSrc: slot.videoObjectKey ? objectStore.publicUrl(slot.videoObjectKey) : undefined,
      primaryCta:
        slot.kind === "item" && slot.itemId
          ? { label: slot.ctaLabel ?? "Watch", href: slot.ctaHref ?? `/archive/${slot.itemId}` }
          : { label: slot.ctaLabel ?? "Learn more", href: slot.ctaHref ?? "#" },
      secondaryCta:
        item?.sourceUrl !== undefined
          ? { label: "Read Paper", href: item.sourceUrl }
          : undefined,
    };
  });
```

Hand the slides to the catalog.

replace:
```tsx
        heroPlaybackByItemId={heroPlaybackByItemId}
```

with:
```tsx
        heroSlides={heroSlides}
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/integration/watch-catalog-page.test.tsx` (same as Step 2)

Expected output:

```
 ✓ tests/integration/watch-catalog-page.test.tsx (6 tests)
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

### Step 5: Commit

Message:

```
feat(hero): read the curated billboard on the archive page

The archive page resolves the active hero slots server-side and composes
each one into a HeroSlide, falling back to the newest-three heuristic
when nothing is curated. WatchScreen drops its player-based hero and
renders the HeroBillboard island instead.
```

Files staged: `src/modules/experience/ui/consumer/watch-screen.tsx`,
`app/(okhor)/archive/page.tsx`,
`tests/integration/watch-catalog-page.test.tsx`

---

## Task 8: Retire the compact player variant

Owner: code-implementer
Estimated: 3 min

### Files

- Create: none
- Modify: `src/modules/experience/ui/consumer/watch-player.tsx`
- Modify: `tests/integration/watch-player.test.tsx`
- Delete: none

### Step 1: Write the failing test

File: `tests/integration/watch-player.test.tsx`

In `tests/integration/watch-player.test.tsx`, add this test inside the `describe("watch player island", …)` block, after the `"toggles mute from the keyboard"` test that closes on line 68.

```tsx
  it("keeps its chrome even when a legacy compact flag is passed", () => {
    renderPlayer({ compact: true } as Partial<WatchPlayerProps>);

    expect(screen.getByLabelText("Back to Watch")).toBeInTheDocument();
  });
```

Why: `HeroMedia` takes over the archive hero, so `compact` has no production caller left and must stop suppressing the player's chrome. The cast keeps the call compiling while the flag is on its way out.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/integration/watch-player.test.tsx`

Expected output:

```
 FAIL  tests/integration/watch-player.test.tsx > watch player island > keeps its chrome even when a legacy compact flag is passed
TestingLibraryElementError: Unable to find a label with the text of: Back to Watch
```

### Step 3: Implement

Files:
- Modify: `src/modules/experience/ui/consumer/watch-player.tsx` (delete the `compact` prop and unwrap its four chrome guards)
- Modify: `tests/integration/watch-player.test.tsx` (Step 1)

File: `src/modules/experience/ui/consumer/watch-player.tsx`

Delete the `compact` prop and its doc comment at lines 36-41.

delete:
```tsx
  /**
   * Hero backdrop variant: fills its positioned parent edge-to-edge (no 16:9 card, `object-cover`)
   * and renders no interactive chrome — no title bar, transport buttons, or control bar. The
   * autoplay-muted playback and the brand buffering indicator are kept.
   */
  compact?: boolean;
```

Delete the destructured default on line 112.

delete:
```tsx
  compact = false,
```

The container is always a focusable card now, so the focus target at line 655 loses its branch.

replace:
```tsx
      tabIndex={compact ? -1 : 0}
```

with:
```tsx
      tabIndex={0}
```

Collapse the root class ternary at lines 663-668 to the card variant.

replace:
```tsx
      className={
        compact
          ? // Hero backdrop: fill the positioned media column edge-to-edge, with no player chrome.
            "group absolute inset-0 h-full w-full overflow-hidden bg-black"
          : "group relative aspect-video w-full overflow-hidden rounded-3xl border border-outline-variant/25 bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      }
```

with:
```tsx
      className="group relative aspect-video w-full overflow-hidden rounded-3xl border border-outline-variant/25 bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
```

Drop the cover-fit suffix on the `<video>` at line 672.

replace:
```tsx
        className={`h-full w-full bg-black motion-reduce:transition-none ${compact ? "object-cover" : ""}`}
```

with:
```tsx
        className="h-full w-full bg-black motion-reduce:transition-none"
```

Unwrap the four chrome guards. Each keeps the markup it wraps; delete the wrapper line and its matching `)}`, and shift the enclosed markup two spaces left so it sits at its new level. The repo configures no formatter, so that shift is purely cosmetic.

- Delete the opening line 752 (`      {!compact && (`) and the matching closing line 769 (`      )}`), which hid the back control and title bar.
- Delete the opening line 771 (`      {!compact && (`) and the matching closing line 804 (`      )}`), which hid the centre transport.
- Replace line 806 (`      {!compact && showNextUp && nextUp && (`) with `      {showNextUp && nextUp && (`. The closing `)}` on line 822 stays, because the next-up card is still conditional.
- Delete the opening line 824 (`      {!compact && (`) and the matching closing line 942 (`      )}`), which hid the control bar.

The first guard shows the shape of the edit exactly.

replace:
```tsx
      {!compact && (
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/80 to-transparent p-3 transition-opacity sm:p-4 ${
            chromeShown ? "opacity-100" : "opacity-0"
          }`}
        >
```

with:
```tsx
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/80 to-transparent p-3 transition-opacity sm:p-4 ${
          chromeShown ? "opacity-100" : "opacity-0"
        }`}
      >
```

Then the matching close of that same guard:

replace:
```tsx
          <p className="min-w-0 flex-1 truncate text-sm font-bold text-white sm:text-base">
            {title}
          </p>
        </div>
      )}
```

with:
```tsx
          <p className="min-w-0 flex-1 truncate text-sm font-bold text-white sm:text-base">
            {title}
          </p>
      </div>
```

Do not touch the eight other `compact` hits in the repository. They are unrelated: `scripts/seed-content.ts` line 156, `consumer-shell.tsx` line 61, `archive-rail.tsx` lines 210, 214, 221 and 226, and the `<ThumbnailStatusBadge … compact />` call in `watch-screen.tsx` on line 2279.

### Step 4: Run to verify pass

Command: `npx vitest run tests/integration/watch-player.test.tsx` (same as Step 2)

Expected output:

```
 ✓ tests/integration/watch-player.test.tsx (17 tests)
 Test Files  1 passed (1)
      Tests  17 passed (17)
```

### Step 5: Commit

Message:

```
refactor(watch): retire the compact player variant

HeroMedia replaces the last production caller of the hero-backdrop
variant, so the compact prop and its four chrome guards are removed and
the player always renders its transport and control bar.
```

Files staged: `src/modules/experience/ui/consumer/watch-player.tsx`,
`tests/integration/watch-player.test.tsx`

---

## Task 9: Whole-repo verification

Owner: verifier
Estimated: 5 min

### Files

- Create: none
- Modify: none
- Delete: none

### Step 1: Record the baseline

The gates were green on the branch before this plan. Recorded before the first Task:

```
typecheck 0 · lint 0 · 142 passed | 1 skipped (143 files) · build succeeded
```

### Step 2: Typecheck

Command: `npm run typecheck`

Expected output:

```
(no output, exit code 0)
```

### Step 3: Lint

Command: `npm run lint`

Expected output:

```
(no output, exit code 0)
```

### Step 4: Tests

Command: `npm test`

Expected output:

```
 Test Files  148 passed | 1 skipped (149)
```

The six hero test files Tasks 1-6 add are the only new files, so the file count rises from 143 to 149. The test-level total is not asserted here; the file-level line is the stable signal.

### Step 5: Build and live pass

Command: `npm run build`

Expected output, near the end:

```
 ✓ Compiled successfully
```

With the dev server already running on port 3060 (`npx next dev -p 3060`), probe the consumer routes. Run every request inside a single `RunCommand` process, because a `WebRequestSession` cannot be round-tripped through CLIXML.

```powershell
$paths = @("/archive", "/", "/archive/abrupt-weakening")
foreach ($path in $paths) {
  try {
    $response = Invoke-WebRequest -Uri "http://localhost:3060$path" -UseBasicParsing -MaximumRedirection 0
    Write-Output "$path -> $($response.StatusCode)"
  } catch {
    Write-Output "$path -> $($_.Exception.Response.StatusCode.value__)"
  }
}
```

Expected output starts with:

```
/archive -> 200
```

The remaining route names depend on the seeded catalog; the `/archive` line is the one that proves the hero no longer renders a player for a source-less featured item.

No commit is made by this Task.

<!-- END OF PLAN -->
