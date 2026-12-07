# Okkhor Authorization Hardening (SP1) — Implementation Plan

- **Date:** 2026-12-04
- **Design spec:** `docs/superpowers/specs/2026-12-04-authorization-hardening-design.md` (commit `25f3168`)
- **Source report:** `docs/security/2026-12-04-security-audit-report.md` (commit `12d5b88`)
- **Branch:** `development`
- **Scope:** M1 (actor-scoped content reads), M2 (registration/provisioning split), M3 (ADR-011 +
  compensating controls), L6 (root admin gate), L7 (edge admin-role check).
- **Out of scope:** SP2 (identity hardening/OTP/MFA), SP3 (discipline catalog), SP4 (input/transport
  hardening). MFA, real OTP, CSP, CSRF strictness, XFF, timing-safe compare, zod-on-publisher-route,
  tag-length, media content-type are **not** touched here.

## Global constraints

1. **No backward-compatibility shims.** Interfaces change directly; Okkhor has no external API
   consumers (spec §3).
2. **Authorization stays application-layer authoritative.** No DB RLS rewrite (spec §6.3, ADR-011).
3. **Per-task verification:** `npx vitest run <task test files>` (vitest strips types, so it runs even
   while repo-wide `tsc` is mid-migration). **The full gate** — `npm run typecheck && npm run lint &&
   npm test` — runs once in the final task.
4. **Sequential execution.** Tasks are ordered; a task may depend on an earlier task's signature
   change. Two test files (`tests/integration/studio-pages.test.tsx`,
   `tests/integration/ai-summarization-routes.test.ts`) are intentionally revisited by a later M2
   task; this is noted where it occurs.
5. **Commit after every task.** Conventional commit, e.g. `feat(content): scope authoring reads by actor`.

## Decomposition (draft)

| # | Title | Owner | Files (created/modified) | Depends on |
|---|-------|-------|--------------------------|-----------|
| 1 | M1 — `ContentScope` domain helper | code-implementer | `src/modules/content/domain/content-access.ts` (new), `tests/unit/content-access.test.ts` (new) | — |
| 2 | M1 — actor-scoped repository + service | code-implementer | `content-types.ts`, `content-store.ts`, `postgres-content-repository.ts`, `content-service.ts`, `search-store.ts`, `tests/unit/content-authoring.test.ts`, `tests/unit/content-paper-metadata.test.ts`, `tests/postgres/postgres-repositories.test.ts` | 1 |
| 3 | M1 — migrate app/route call sites | code-implementer | 11 `app/**` files, `tests/integration/studio-pages.test.tsx`, `tests/integration/ai-summarization-routes.test.ts` | 2 |
| 4 | M2 — registration vs provisioning (core) | code-implementer | `auth-schemas.ts`, `auth-service.ts`, `app/api/auth/register/route.ts`, `tests/unit/auth-registration.test.ts` (new), `tests/unit/auth-service.test.ts` | — |
| 5 | M2 — migrate test fixtures (unit + postgres) | code-implementer | 6 `tests/unit/**`, 1 `tests/postgres/**` | 4 |
| 6 | M2 — migrate test fixtures (integration, A–M) | code-implementer | 35 `tests/integration/**` | 4 |
| 7 | M2 — migrate test fixtures (integration, N–Z) | code-implementer | 34 `tests/integration/**` | 4 |
| 8 | M3 — ADR-011 | code-implementer | `docs/adr/ADR-011-adopt-application-layer-authorization.md` (new) | 1–3 |
| 9 | L6 — root admin gate | code-implementer | `app/admin/layout.tsx` (new), `app/(okhor)/admin-console/layout.tsx`, `tests/integration/admin-gate.test.tsx` (new) | — |
| 10 | L7 — edge admin-role check | code-implementer | `middleware.ts`, `tests/integration/auth-middleware.test.ts` | — |
| 11 | Final verification gate | code-implementer | — | all |

No file appears in two *concurrently run* tasks. Sequential revisit files are called out in Tasks 6/7.

---

## Task 1 — M1: `ContentScope` domain helper

Owner: `code-implementer`. Files: `src/modules/content/domain/content-access.ts` (new),
`tests/unit/content-access.test.ts` (new).

### Step 1 — Write the failing test

Create `tests/unit/content-access.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { isWithinScope, resolveContentScope } from "@/src/modules/content/domain/content-access";
import type { ContentAuthor, ResearchItem } from "@/src/modules/content/domain/content-types";

function item(authorId?: string): ResearchItem {
  return {
    id: "i-1",
    title: "T",
    abstract: "A",
    summaryBn: "স",
    sourceLanguage: "en",
    tags: [],
    status: "draft",
    authorId,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

const scholar: ContentAuthor = { id: "u-scholar", roles: ["scholar"] };
const admin: ContentAuthor = { id: "u-admin", roles: ["admin"] };

describe("resolveContentScope", () => {
  it("gives an administrator the all-items scope", () => {
    expect(resolveContentScope(admin)).toEqual({ kind: "all" });
  });

  it("scopes a non-admin actor to their own authorship", () => {
    expect(resolveContentScope(scholar)).toEqual({ kind: "author", authorId: "u-scholar" });
  });
});

describe("isWithinScope", () => {
  it("admits everything under the all scope", () => {
    expect(isWithinScope({ kind: "all" }, item("someone-else"))).toBe(true);
  });

  it("admits only the actor's own items under the author scope", () => {
    const scope = { kind: "author", authorId: "u-scholar" } as const;

    expect(isWithinScope(scope, item("u-scholar"))).toBe(true);
    expect(isWithinScope(scope, item("u-other"))).toBe(false);
    expect(isWithinScope(scope, item(undefined))).toBe(false);
  });
});
```

### Step 2 — Run it and watch it fail

`npx vitest run tests/unit/content-access.test.ts` → fails: module not found.

### Step 3 — Implement

Create `src/modules/content/domain/content-access.ts`:

```ts
import type { ContentAuthor, ResearchItem } from "@/src/modules/content/domain/content-types";

/** Who may read an authoring item: everything (admin) or one author's own items. */
export type ContentScope = { kind: "all" } | { kind: "author"; authorId: string };

/**
 * The single authorization choke point for authoring reads. An administrator sees every item;
 * every other actor sees only the items they authored (spec §6.1, decision D3).
 */
export function resolveContentScope(actor: ContentAuthor): ContentScope {
  return actor.roles.includes("admin") ? { kind: "all" } : { kind: "author", authorId: actor.id };
}

/** Whether `item` is readable under `scope`. */
export function isWithinScope(scope: ContentScope, item: ResearchItem): boolean {
  return scope.kind === "all" ? true : item.authorId === scope.authorId;
}
```

### Step 4 — Run to pass

`npx vitest run tests/unit/content-access.test.ts` → 4 passing.

### Step 5 — Commit

```
feat(content): add ContentScope authorization helper (M1)
```

---

## Task 2 — M1: actor-scoped repository + service

Owner: `code-implementer`. Files: `src/modules/content/domain/content-types.ts`,
`src/modules/content/infrastructure/content-store.ts`,
`src/modules/content/infrastructure/postgres-content-repository.ts`,
`src/modules/content/application/content-service.ts`,
`src/modules/search/infrastructure/search-store.ts`, `tests/unit/content-authoring.test.ts`,
`tests/unit/content-paper-metadata.test.ts`, `tests/postgres/postgres-repositories.test.ts`.

Depends on Task 1 (`ContentScope`).

> **Note:** this task changes the `listItems` signature repo-wide; other call sites are migrated in
> Task 3. `npx vitest` still runs (it does not typecheck); repo-wide `tsc` is green only after Task 3.

### Step 1 — Add the failing tests

In `tests/unit/content-authoring.test.ts`:
- Update the existing authoring-read test (currently line 169–176) to pass an actor, and add a
  cross-author assertion:

```ts
  it("lists items regardless of status through the authoring read path", async () => {
    await createContentItem(scholar, { title: "Draft", abstract: "A", summaryBn: "S" });

    const items = await listContentItems(scholar);

    expect(items).toHaveLength(1);
    expect(await getContentItem(scholar, items[0].id)).toMatchObject({ title: "Draft", status: "draft" });
  });

  it("hides another author's draft from a scholar and shows it to an admin", async () => {
    const other: ContentAuthor = { id: "user-other", roles: ["scholar"] };
    const admin: ContentAuthor = { id: "user-admin", roles: ["admin"] };
    const draft = await createContentItem(scholar, { title: "Secret", abstract: "A", summaryBn: "S" });

    expect(await listContentItems(other)).toHaveLength(0);
    await expect(getContentItem(other, draft.id)).rejects.toMatchObject({
      code: "CONTENT_ITEM_NOT_FOUND",
      status: 404,
    });

    expect(await listContentItems(admin)).toHaveLength(1);
    expect((await getContentItem(admin, draft.id)).id).toBe(draft.id);
  });
```

In the "memory content repository authoring surface" block, update the ordering test (currently
line 275) and add a scope test:

```ts
    expect((await repository.listItems({ kind: "all" })).map((item) => item.id)).toEqual(["b", "c", "a"]);

  it("returns only the author's rows for an author scope", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(buildItem({ id: "a", authorId: "user-1" }));
    await repository.createItem(buildItem({ id: "b", authorId: "user-2" }));

    expect((await repository.listItems({ kind: "author", authorId: "user-1" })).map((i) => i.id)).toEqual(["a"]);
  });
```

In `tests/postgres/postgres-repositories.test.ts`, add to the content test (after line 91):

```ts
    const scoped = await contentRepo.listItems({ kind: "author", authorId: scholarId });
    expect(scoped.some((item) => item.id === contentId)).toBe(true);
    expect(scoped.every((item) => item.authorId === scholarId)).toBe(true);
```

### Step 2 — Run and watch it fail

`npx vitest run tests/unit/content-authoring.test.ts tests/unit/content-paper-metadata.test.ts`
→ fails: `listItems` takes no arguments / `listContentItems` takes no actor.

### Step 3 — Implement

**`src/modules/content/domain/content-types.ts`** — change the repository method (line 170):

```ts
  /** All items visible to `scope`, newest-edited first. The authoring view. */
  listItems(scope: ContentScope): Promise<ResearchItem[]>;
```

Add the import at the top of the file:

```ts
import type { ContentScope } from "@/src/modules/content/domain/content-access";
```

`getItemById(id)` is **unchanged** (low-level fetch; the service applies the predicate).

**`src/modules/content/infrastructure/content-store.ts`** — replace `listItems()` (line 56):

```ts
    async listItems(scope) {
      return Array.from(getContentStore().items.values())
        .filter((item) => isWithinScope(scope, item))
        .sort(compareItemsByUpdatedDesc);
    },
```

Add the import:

```ts
import { isWithinScope } from "@/src/modules/content/domain/content-access";
```

**`src/modules/content/infrastructure/postgres-content-repository.ts`** — replace `listItems()`
(line 131):

```ts
    async listItems(scope) {
      if (scope.kind === "author") {
        const result = await pool.query<PostgresContentItemRow>(
          "SELECT * FROM content_items WHERE author_id = $1 ORDER BY updated_at DESC, id DESC",
          [scope.authorId],
        );

        return result.rows.map(mapContentItemRow);
      }

      const result = await pool.query<PostgresContentItemRow>(
        "SELECT * FROM content_items ORDER BY updated_at DESC, id DESC",
      );

      return result.rows.map(mapContentItemRow);
    },
```

**`src/modules/content/application/content-service.ts`**:

Add the import:

```ts
import { isWithinScope, resolveContentScope } from "@/src/modules/content/domain/content-access";
```

Add the private helper and rewrite the two authoring reads (replacing lines 278–292):

```ts
/**
 * The single predicate for single-item authoring access: missing **or** out-of-scope resolves to
 * the same not-found error, so a non-owner cannot probe for an item's existence (spec §6.1).
 */
async function loadScopedItem(actor: ContentAuthor, id: string): Promise<ResearchItem> {
  const item = await getContentRepository().getItemById(id);

  if (!item || !isWithinScope(resolveContentScope(actor), item)) {
    throw new ContentError("Research item not found.", "CONTENT_ITEM_NOT_FOUND", 404);
  }

  return item;
}

/** The authoring list: items visible to the actor, newest-edited first. */
export async function listContentItems(actor: ContentAuthor): Promise<ResearchItem[]> {
  return getContentRepository().listItems(resolveContentScope(actor));
}

/** Fetches an item the actor may author, regardless of status. */
export async function getContentItem(actor: ContentAuthor, id: string): Promise<ResearchItem> {
  return loadScopedItem(actor, id);
}
```

Funnel the write paths' reads through the same predicate (spec §6.1):

- `updateContentItem` — replace lines 337–350 (the `getItemById` + `!existing` + owner check) with:

```ts
  const repository = getContentRepository();
  const existing = await loadScopedItem(actor, id);
```

  (This changes the cross-author edit from `CONTENT_FORBIDDEN`/403 to `CONTENT_ITEM_NOT_FOUND`/404,
  per spec §6.1 — see Task 2 Step 3 note below.)

- `reviewContentItem` — replace lines 441–446 with `const repository = getContentRepository(); const existing = await loadScopedItem(actor, id);`
- `correctPublishedNotes` — replace lines 493–498 the same way.
- `getItemForReview` — replace lines 420–426 with `return loadScopedItem(actor, id);`.

`listItemsForReview` (line 411) — the review queue is admin-only, so it reads the full set:

```ts
  const items = await getContentRepository().listItems({ kind: "all" });
```

**`src/modules/search/infrastructure/search-store.ts`** — line 90 reads every item to build the
public search index (the store filters to `status === "published"` right after), so it asks for the
full set:

```ts
      const items = await getMemoryContentRepository().listItems({ kind: "all" });
```

**Update the two unit tests / postgres test** so they compile and pass with the new signatures
(`getContentItem(scholar, id)` in `tests/unit/content-paper-metadata.test.ts:58`; `listItems(...)`
in the files named in Step 1).

### Step 4 — Run to pass

```
npx vitest run tests/unit/content-access.test.ts tests/unit/content-authoring.test.ts tests/unit/content-paper-metadata.test.ts
```

Green. (`tests/postgres` is skip-gated on `DATABASE_URL`; it runs in the final gate when a DB is
present.)

### Step 5 — Commit

```
feat(content): scope authoring reads by ContentScope (M1)
```

---

## Task 3 — M1: migrate app and route call sites

Owner: `code-implementer`. Files:

- `app/studio/page.tsx` (line 15)
- `app/studio/[id]/page.tsx` (line 21)
- `app/profile/page.tsx` (lines 31, 42)
- `app/(okhor)/scholar-os/repository/page.tsx` (lines 29, 31)
- `app/(okhor)/scholar-os/revenue/page.tsx` (lines 58, 60–62)
- `app/(okhor)/scholar-os/analytics/page.tsx` (lines 77, 85–87)
- `app/admin/page.tsx` (line 55)
- `app/admin/content/page.tsx` (line 79)
- `app/admin/analytics/page.tsx` (line 62)
- `app/admin/ai/page.tsx` (line 93)
- `app/api/content/items/summarize-on-submit.ts` (line 102)
- `tests/integration/studio-pages.test.tsx`
- `tests/integration/ai-summarization-routes.test.ts`

Depends on Task 2.

### Step 1 — Write the failing test

In `tests/integration/studio-pages.test.tsx`:
- Make `signInAs` return the created user id:

```ts
async function signInAs(roles: UserRole[]): Promise<string> {
  const result = await registerUser({ /* unchanged fields */, roles });
  cookieState.accessToken = result.tokens.accessToken;
  vi.stubGlobal("fetch", /* unchanged stub */);
  return result.user.id;
}
```

- Change the first test ("lists every item status…") to sign in and own the seeded item:

```ts
  it("lists every item status for the author with a link to create a new one", async () => {
    const authorId = await signInAs(["scholar"]);
    await getMemoryContentRepository().createItem(studioItem({ id: "a", authorId }));

    await renderServer(StudioPage());

    expect(screen.getByRole("heading", { name: /Research Studio/i })).toBeInTheDocument();
    expect(screen.getByText("Seeded draft title")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /New item/i })).toHaveAttribute("href", "/studio/new");
    expect(screen.getByRole("link", { name: /Open item/i })).toHaveAttribute("href", "/studio/a");
  });
```

- Add a cross-author test:

```ts
  it("hides another author's draft from the studio list", async () => {
    await signInAs(["scholar"]);
    await getMemoryContentRepository().createItem(studioItem({ id: "b", authorId: "someone-else" }));

    await renderServer(StudioPage());

    expect(screen.queryByText("Seeded draft title")).toBeNull();
  });
```

### Step 2 — Run and watch it fail

`npx vitest run tests/integration/studio-pages.test.tsx` → fails: `StudioPage` renders all items
regardless of author.

### Step 3 — Implement

Resolve the actor in each page (the layout already gates; the page resolves it to obtain `id`/`roles`).

- **`app/studio/page.tsx`** — add `getStudioViewer` and pass the actor:

```ts
import { getStudioViewer } from "./studio-session";
// ...
export default async function StudioPage() {
  const locale = await getLocale();
  const viewer = await getStudioViewer();
  const items = viewer ? await listContentItems({ id: viewer.user.id, roles: viewer.user.roles }) : [];
  // ...
}
```

- **`app/studio/[id]/page.tsx`** — resolve the viewer and scope the fetch:

```ts
import { getStudioViewer } from "../studio-session";
// ...
  const { id } = await params;
  const locale = await getLocale();
  const viewer = await getStudioViewer();
  const item = await getContentItem(
    { id: viewer?.user.id ?? "", roles: viewer?.user.roles ?? [] },
    id,
  ).catch((error: unknown) => {
    if (error instanceof ContentError && error.code === "CONTENT_ITEM_NOT_FOUND") {
      notFound();
    }

    throw error;
  });
```

  (A missing viewer yields `id: ""`/no roles → out of scope → `notFound()`, which is the intended
  "no existence disclosure" outcome.)

- **`app/profile/page.tsx`** — pass the actor and drop the manual filter (lines 31, 42):

```ts
    listContentItems({ id: memberId, roles: viewer.user.roles }),
// ...
  const items = allItems;
```

  (Remove the `allItems.filter((item) => item.authorId === memberId)` line; the scope now guarantees it.)

- **`app/(okhor)/scholar-os/repository/page.tsx`** (lines 29–31):

```ts
  const scopedItems = await listContentItems({ id: viewer.user.id, roles: viewer.user.roles });
```

  (Delete the `isAdmin` / `.filter` lines — the scope already applies admin-vs-author.)

- **`app/(okhor)/scholar-os/revenue/page.tsx`** (lines 58–62):

```ts
  const visibleItems = await listContentItems({ id: viewer.user.id, roles: viewer.user.roles });
  const publishedItems = visibleItems.filter((item) => item.status === "published");
```

- **`app/(okhor)/scholar-os/analytics/page.tsx`** (lines 77, 85–87): replace `listContentItems()` in
  the `Promise.all` with `listContentItems({ id: viewer.user.id, roles: viewer.user.roles })` and
  replace the `scopedItems` expression with `const scopedItems = allItems;` (scope already applied).

- **`app/admin/{page,content,analytics,ai}/page.tsx`** — these pages are admin-only
  (`canModerate`), so pass `viewer.actor` (or `{ id: viewer.user.id, roles: viewer.user.roles }`):

```ts
    listContentItems(viewer.actor),
```

- **`app/api/content/items/summarize-on-submit.ts`** (line 102):

```ts
  const existing = await getContentItem(actor, id);
```

  (The subsequent owner-or-admin check at lines 104–110 becomes defense-in-depth; keep it.)

- **`tests/integration/ai-summarization-routes.test.ts`** — lines 78 and 133 call
  `getContentItem(payload.item.id)`; pass the acting author's actor object used in that test.

### Step 4 — Run to pass

```
npx vitest run tests/integration/studio-pages.test.tsx tests/integration/ai-summarization-routes.test.ts
```

Green.

### Step 5 — Commit

```
feat(content): pass the acting author into Studio, profile, scholar-os, and admin reads (M1)
```

---

## Task 4 — M2: registration vs provisioning (core)

Owner: `code-implementer`. Files: `src/modules/identity/domain/auth-schemas.ts`,
`src/modules/identity/application/auth-service.ts`, `app/api/auth/register/route.ts`,
`tests/unit/auth-registration.test.ts` (new), `tests/unit/auth-service.test.ts`.

### Step 1 — Write the failing test

Create `tests/unit/auth-registration.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { provisionUser, registerUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const base = {
  phoneNumber: "01712345678",
  displayName: "Test Member",
  password: "Okkhor2026",
  locale: "bn-BD",
} as const;

describe("registration vs provisioning", () => {
  beforeEach(() => resetAuthStoreForTesting());

  it("registerUser always creates a learner, ignoring a roles field", async () => {
    const result = await registerUser({ ...base, roles: ["admin"] } as never);

    expect(result.user.roles).toEqual(["learner"]);
  });

  it("provisionUser sets the roles it is given", async () => {
    const result = await provisionUser({ ...base, roles: ["learner", "scholar"] });

    expect(result.user.roles).toEqual(["learner", "scholar"]);
  });

  it("provisionUser defaults to learner when roles are omitted", async () => {
    const result = await provisionUser({ ...base, phoneNumber: "01712345679" });

    expect(result.user.roles).toEqual(["learner"]);
  });
});
```

### Step 2 — Run and watch it fail

`npx vitest run tests/unit/auth-registration.test.ts` → fails: `provisionUser` is not exported.

### Step 3 — Implement

**`src/modules/identity/domain/auth-schemas.ts`**:

- Remove line 36 (`roles: z.array(...).default(["learner"]),`) from `registrationSchema`.
- Add below `registrationSchema`:

```ts
/**
 * The trusted provisioning schema — the only shape that may carry explicit roles. Not reachable
 * from any route handler; used by seeds and tests (spec §6.2, decision D4).
 */
export const provisionUserSchema = registrationSchema.extend({
  roles: z.array(z.enum(["learner", "scholar", "admin"])).default(["learner"]),
});
```

- Add the exported type beside `RegistrationInput` (line 104):

```ts
export type ProvisionUserInput = z.infer<typeof provisionUserSchema>;
```

**`src/modules/identity/application/auth-service.ts`**:

- Import `provisionUserSchema` and `ProvisionUserInput` from the schema module (add to the existing
  import block).
- Replace `registerUser` (lines 143–168) with a shared creator plus the two entry points:

```ts
async function createUserWithRoles(
  parsed: RegistrationInput | ProvisionUserInput,
  roles: UserRole[],
): Promise<AuthSuccess> {
  const repository = getAuthRepository();

  if (await getUserByPhone(parsed.phoneNumber)) {
    throw new AuthError("A user already exists for this phone number.", "AUTH_USER_EXISTS", 409);
  }

  const now = new Date().toISOString();
  const user: UserRecord = {
    id: randomUUID(),
    phoneNumber: parsed.phoneNumber,
    displayName: parsed.displayName,
    locale: parsed.locale,
    roles,
    createdAt: now,
    updatedAt: now,
    passwordUpdatedAt: now,
    passwordHash: await hash(parsed.password, PASSWORD_SALT_ROUNDS),
    email: parsed.email,
  };

  await repository.createUser(user);

  return createSessionForUser(user);
}

/** Self-service registration. Always creates a `learner`; caller-supplied roles are ignored. */
export async function registerUser(input: RegistrationInput): Promise<AuthSuccess> {
  const parsed = parseSchema(registrationSchema, input);

  return createUserWithRoles(parsed, ["learner"]);
}

/**
 * Trusted provisioning — the only creator that accepts explicit roles (spec §6.2). Not exposed on
 * any route; used by seeds and tests.
 */
export async function provisionUser(input: ProvisionUserInput): Promise<AuthSuccess> {
  const parsed = parseSchema(provisionUserSchema, input);

  return createUserWithRoles(parsed, parsed.roles);
}
```

**`app/api/auth/register/route.ts`** — drop the override; the schema is now the boundary:

```ts
    const body = await request.json();
    // Self-service registration is learner-only by construction (auth-schemas.ts); the previous
    // `roles: ["learner"]` override was removed in the M2 hardening (spec §6.2).
    const result = await registerUser(body as RegistrationInput);
```

  (Add `import type { RegistrationInput } from "@/src/modules/identity/domain/auth-schemas";`.)

**`tests/unit/auth-service.test.ts`** — its `registerUser({ … roles })` fixtures no longer type-check.
Change the import to include `provisionUser` and route any fixture that passes `roles` through
`provisionUser`; keep `registerUser` for assertions about the public learner-only path.
`seedMember` (repository-direct) is unaffected.

### Step 4 — Run to pass

```
npx vitest run tests/unit/auth-registration.test.ts tests/unit/auth-service.test.ts
```

Green.

### Step 5 — Commit

```
feat(identity): split self-service registration from role provisioning (M2)
```

---

## Task 5 — M2: migrate test fixtures (unit + postgres)

Owner: `code-implementer`. Files:

- `tests/unit/weekly-roundup.test.ts`
- `tests/unit/security.test.ts`
- `tests/unit/security-hardening.test.ts`
- `tests/unit/auth-service.test.ts` *(already handled in Task 4; skip if clean)*
- `tests/unit/scholar-verification.test.ts`
- `tests/unit/member-profile.test.ts`
- `tests/postgres/membership-repository.test.ts`

Depends on Task 4.

### Step 1 — Surface the failures

`npx tsc --noEmit` lists excess-property errors on `roles` passed to `registerUser` in these files.

### Step 2 — Confirm the failing tests

`npx vitest run tests/unit/weekly-roundup.test.ts tests/unit/security.test.ts tests/unit/security-hardening.test.ts tests/unit/scholar-verification.test.ts tests/unit/member-profile.test.ts`
runs (vitest ignores types), so the *type* failure is the signal.

### Step 3 — Implement

For each file: change the import from `registerUser` to `provisionUser` (keep the alias only where a
test asserts public-registration semantics — e.g. the `POST /api/auth/register` assertion in
`security-hardening.test.ts` uses the HTTP route and is unaffected), and replace every
`registerUser({ … roles … })` helper call with `provisionUser({ … })`. Behavior is identical because
`provisionUser`'s input is a superset of the old registration input.

### Step 4 — Run to pass

`npx vitest run tests/unit tests/postgres` → green (postgres suite skip-gated without `DATABASE_URL`).

### Step 5 — Commit

```
test(identity): provision users via provisionUser in unit/postgres suites (M2)
```

---

## Task 6 — M2: migrate test fixtures (integration, A–M)

Owner: `code-implementer`. Files (35):

`tests/integration/admin-ai-page.test.tsx`, `admin-analytics-page.test.tsx`,
`admin-communications-page.test.tsx`, `admin-console-screens.test.tsx`,
`admin-content-page.test.tsx`, `admin-content-review-page.test.tsx`,
`admin-episodes-page.test.tsx`, `admin-overview-page.test.tsx`, `admin-scholars-page.test.tsx`,
`admin-settings-page.test.tsx`, `admin-tasks-and-roles-routes.test.ts`, `admin-users-page.test.tsx`,
`ai-summarization-routes.test.ts`, `analytics-events-route.test.ts`,
`communications-routes.test.ts`, `community-moderation-page.test.tsx`,
`community-moderation-routes.test.ts`, `community-page.test.tsx`,
`community-ranking-routes.test.ts`, `community-report-page.test.tsx`,
`community-report-routes.test.ts`, `community-routes.test.ts`, `consumer-archive-screens.test.tsx`,
`consumer-inbox.test.tsx`, `content-authoring-routes.test.ts`, `curriculum-pages.test.tsx`,
`curriculum-routes.test.ts`, `episode-detail-gating.test.ts`, `episode-pages.test.tsx`,
`episode-routes.test.ts`, `feedback-pages.test.tsx`, `feedback-routes.test.ts`,
`hls-playlist-route.test.ts`, `home-page.test.tsx`, `library-pages.test.tsx`.

Depends on Task 4. **`ai-summarization-routes.test.ts` was already edited in Task 3** — apply only the
`registerUser` → `provisionUser` rename here.

### Step 1 — Surface the failures

`npx tsc --noEmit` lists the excess-property `roles` errors in these files.

### Step 2 — Confirm

`npx vitest run tests/integration/<the files above>` runs; the type error is the migration signal.

### Step 3 — Implement

In each file: import `provisionUser` instead of `registerUser` and replace each `registerUser(` call
with `provisionUser(`. Keep the same arguments (including `roles`).

### Step 4 — Run to pass

`npx vitest run <the files above>` → green.

### Step 5 — Commit

```
test(identity): provision users via provisionUser in integration suites, part 1 (M2)
```

---

## Task 7 — M2: migrate test fixtures (integration, N–Z)

Owner: `code-implementer`. Files (34):

`tests/integration/library-routes.test.ts`, `media-pages.test.tsx`, `media-routes.test.ts`,
`member-profile-pages.test.tsx`, `membership-state-route.test.ts`, `notifications-pages.test.tsx`,
`notifications-routes.test.ts`, `operational-calendar-routes.test.ts`,
`payment-checkout-route.test.ts`, `payments-pages.test.tsx`, `payments-routes.test.ts`,
`post-merge-stabilization.test.tsx`, `scholar-os-analytics.test.tsx`,
`scholar-os-creator-studio.test.tsx`, `scholar-os-shell.test.tsx`,
`scholar-os-workspace-screens.test.tsx`, `scholar-verify-page.test.tsx`, `search-page.test.tsx`,
`search-routes.test.ts`, `security-page.test.tsx`, `security-routes.test.ts`,
`sessions-pages.test.tsx`, `sessions-routes.test.ts`, `settings-pages.test.tsx`,
`settings-routes.test.ts`, `studio-pages.test.tsx`, `thread-saves-routes.test.ts`,
`topic-browse-pages.test.tsx`, `verification-routes.test.ts`, `video-pages.test.tsx`,
`video-routes.test.ts`, `watch-progress-routes.test.ts`, `weekly-roundup-producer.test.ts`,
`weekly-roundup-scheduler.test.ts`.

Depends on Task 4. **`studio-pages.test.tsx` was already edited in Task 3** — apply only the
`registerUser` → `provisionUser` rename here.

### Step 1 — Surface the failures

`npx tsc --noEmit` lists the remaining excess-property `roles` errors.

### Step 2 — Confirm

`npx vitest run <the files above>` runs; the type error is the migration signal.

### Step 3 — Implement

Same rule as Task 6: `registerUser` → `provisionUser` (import + calls).

### Step 4 — Run to pass

`npx vitest run <the files above>` → green.

### Step 5 — Commit

```
test(identity): provision users via provisionUser in integration suites, part 2 (M2)
```

---

## Task 8 — M3: ADR-011

Owner: `code-implementer`. Files: `docs/adr/ADR-011-adopt-application-layer-authorization.md` (new).

Depends on Tasks 1–3 (cites the implemented controls).

### Step 1 — Read the template and its neighbours

Read `docs/adr/ADR_TEMPLATE.md` and `docs/adr/ADR-010-*.md` for structure and numbering.

### Step 2 — Confirm the gap

`Glob docs/adr/ADR-011*` returns nothing.

### Step 3 — Write the ADR

Follow the template. Record, at minimum:

- **Status:** Accepted.
- **Context:** RLS is enabled on the business tables but intentionally permissive
  (`USING (true)` / `WITH CHECK (true)` for `okkhor_app`; Supabase `anon`/`authenticated` revoked).
  Repositories call `pool.query` directly with no request-scoped connection.
- **Decision:** Authorization is application-layer authoritative over a single privileged DB role.
- **Rejected alternative:** per-request `SET LOCAL` session context across all repositories — it
  requires wrapping every read in an `AsyncLocalStorage` + transaction; disproportionate to a Medium
  finding (spec §6.3).
- **Compensating controls:** the `ContentScope` helper (`src/modules/content/domain/content-access.ts`),
  repository-level scoping in `listItems(scope)`, the scoped-read test suite, and a review checklist
  item — *"a new read helper must accept an actor or be public-by-design."*
- **Exit criteria:** revisit if the platform adds multi-tenant data or a second DB role.

### Step 4 — Verify

`Glob docs/adr/ADR-011*` returns the file; the front-matter matches the template's fields.

### Step 5 — Commit

```
docs(adr): record application-layer authorization decision (M3)
```

---

## Task 9 — L6: root admin gate

Owner: `code-implementer`. Files: `app/admin/layout.tsx` (new),
`app/(okhor)/admin-console/layout.tsx`, `tests/integration/admin-gate.test.tsx` (new).

### Step 1 — Write the failing test

Create `tests/integration/admin-gate.test.tsx`:

```tsx
import React from "react";
import { render } from "@testing-library/react";
import { vi } from "vitest";

import AdminGateLayout from "@/app/admin/layout";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

async function tokenFor(roles: UserRole[]): Promise<string> {
  const result = await provisionUser({
    phoneNumber: "01712345678",
    displayName: "Gate Tester",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  return result.tokens.accessToken;
}

describe("root admin gate", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    cookieState.accessToken = undefined;
  });

  it("admits an administrator", async () => {
    cookieState.accessToken = await tokenFor(["learner", "admin"]);

    await expect(AdminGateLayout({ children: <p>admin body</p> })).resolves.toBeTruthy();
  });

  it("redirects a signed-in non-admin", async () => {
    cookieState.accessToken = await tokenFor(["learner"]);

    await expect(AdminGateLayout({ children: <p>admin body</p> })).rejects.toThrow("NEXT_REDIRECT:/auth");
  });

  it("redirects an unauthenticated visitor to the sign-in page", async () => {
    await expect(AdminGateLayout({ children: <p>admin body</p> })).rejects.toThrow(
      "NEXT_REDIRECT:/auth?next=/admin",
    );
  });
});
```

### Step 2 — Run and watch it fail

`npx vitest run tests/integration/admin-gate.test.tsx` → fails: `@/app/admin/layout` missing.

### Step 3 — Implement

Create `app/admin/layout.tsx`:

```tsx
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { getCommunityViewer } from "../community-session";

export const dynamic = "force-dynamic";

/**
 * The root admin gate (audit L6). Redirects instead of rendering a "Restricted" shell; the
 * per-page `canModerate`/`canReview` checks remain as defense-in-depth (spec §6.4).
 */
export default async function AdminGateLayout({ children }: { children: ReactNode }) {
  const viewer = await getCommunityViewer();

  if (!viewer) {
    redirect("/auth?next=/admin");
  }

  if (!viewer.user.roles.includes("admin")) {
    redirect("/auth");
  }

  return <>{children}</>;
}
```

In `app/(okhor)/admin-console/layout.tsx`, replace the non-admin "Restricted" block (lines 39–69)
with a redirect (keep the file and the `AdminConsoleShell` render for admins):

```tsx
  if (!viewer.user.roles.includes("admin")) {
    redirect("/auth");
  }
```

Remove the now-unused `Link` import if nothing else uses it.

### Step 4 — Run to pass

`npx vitest run tests/integration/admin-gate.test.tsx` → 3 passing.

### Step 5 — Commit

```
feat(admin): add a root admin gate that redirects non-admins (L6)
```

---

## Task 10 — L7: edge admin-role check

Owner: `code-implementer`. Files: `middleware.ts`, `tests/integration/auth-middleware.test.ts`.

### Step 1 — Write the failing test

Add to `tests/integration/auth-middleware.test.ts` (its `verifyAccessTokenEdge` mock returns
`roles: ["learner"]`):

```ts
  it("redirects a non-admin token away from /admin", async () => {
    const request = new NextRequest("http://localhost/admin");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");
    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth");
  });

  it("redirects a non-admin token away from /admin-console", async () => {
    const request = new NextRequest("http://localhost/admin-console");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");
    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth");
  });
```

For an admin-allowed case, override the mock within the test:

```ts
  it("admits an admin token to /admin", async () => {
    vi.mocked(verifyAccessTokenEdge).mockResolvedValueOnce({
      sub: "u-admin",
      sessionId: "sess-admin",
      phoneNumber: "+8801712345678",
      roles: ["admin"],
      type: "access" as const,
    });
    const request = new NextRequest("http://localhost/admin");
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");

    expect((await middleware(request)).status).toBe(200);
  });
```

  (Add `verifyAccessTokenEdge` to the `vi.mock` factory's imports if not already hoisted for
  `vi.mocked`.)

### Step 2 — Run and watch it fail

`npx vitest run tests/integration/auth-middleware.test.ts` → the `/admin` non-admin case returns
`200` instead of `307`.

### Step 3 — Implement

In `middleware.ts`, replace the verification block (lines 87–93) so the claims are captured and the
admin areas are role-checked:

```ts
  try {
    const claims = await verifyAccessTokenEdge(accessToken);

    // The edge sees the JWT only — no revocation check. A token minted before a role grant lacks
    // `admin` for up to the 15-minute access-token TTL; the server-side gate stays authoritative.
    const { pathname } = request.nextUrl;
    const isAdminArea =
      pathname === "/admin" ||
      pathname.startsWith("/admin/") ||
      pathname === "/admin-console" ||
      pathname.startsWith("/admin-console/");

    if (isAdminArea && !claims.roles.includes("admin")) {
      return redirectToAuth(request);
    }

    return NextResponse.next();
  } catch {
    return redirectToAuth(request);
  }
```

### Step 4 — Run to pass

`npx vitest run tests/integration/auth-middleware.test.ts` → green.

### Step 5 — Commit

```
feat(middleware): require the admin role claim for admin paths (L7)
```

---

## Task 11 — Final verification gate

Owner: `code-implementer`. Files: none.

### Step 1 — Full gate

```
npm run typecheck && npm run lint && npm test
```

### Step 2 — Postgres suite (when a DB is available)

```
npm run test:postgres
```

### Step 3 — Resolve any residues

Fix any remaining `roles`-into-`registerUser` type error, any stale `listItems()` call, and any
lint warning introduced by the new files. Re-run Step 1.

### Step 4 — Verify the compensating controls exist

Confirm `tests/unit/content-access.test.ts` exists and asserts the scope truth table
(ADR-011 compensating control).

### Step 5 — Commit (only if Step 3 changed anything)

```
chore: finish authorization-hardening migration (SP1)
```

---

## Acceptance criteria (EARS)

- **While** an actor is a non-admin author, the authoring list **shall** return only items they
  authored. *(Task 2)*
- **While** an actor is an administrator, the authoring list **shall** return every item. *(Task 2)*
- **When** a non-owner requests a single authoring item, the system **shall** respond with the
  not-found error (never a forbidden error). *(Task 2)*
- **When** a caller passes `roles` to `registerUser`, the system **shall** create a `learner` only.
  *(Task 4)*
- **When** `provisionUser` is called with roles, the system **shall** persist exactly those roles.
  *(Task 4)*
- **When** a signed-in non-admin opens `/admin` or `/admin-console`, the system **shall** redirect to
  `/auth`. *(Tasks 9, 10)*
- **Where** an ADR directory exists, the system **shall** contain ADR-011 recording the
  application-layer authorization decision. *(Task 8)*

## Out-of-scope follow-ups (separate specs)

- **SP2 — Identity hardening & real OTP/MFA** (M4, L5, L10, L12, L13).
- **SP3 — Discipline catalog** (I1).
- **SP4 — Input/transport hardening** (L1–L4, L8, L9, L11).
