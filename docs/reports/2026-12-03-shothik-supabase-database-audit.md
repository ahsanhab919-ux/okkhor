# Shothik — Supabase Database Configuration Audit

**Project:** `shothik-web-mirror-v2` (local Supabase stack)
**Audit date:** 2026-12-03
**Engine:** PostgreSQL (Supabase Postgres image) — 4 user databases
**Target host:** `supabase_db_shothik-web-mirror-v2` (Docker, `localhost:54322`)
**Method:** read-only inspection via `psql` inside the Supabase Postgres container shipped with Supabase Studio

---

## 0. Scope, Method & Caveats

- The request specified the **"Supabase Studio CLI"**. Supabase Studio does not expose a general-purpose DB audit CLI; the practical, equivalent path is `psql` against the Postgres instance that Studio manages. All data below was collected read-only with `psql` against the Studio-managed container (`supabase_db_shothik-web-mirror-v2`).
- **This audit reflects the local Docker mirror**, not the hosted production project. Some findings (broad grants, default ACLs, permissive RLS) are partly inherited from Supabase/GoTrue/Storage defaults and must be re-checked against the hosted project before acting.
- Studio's cloud-only endpoints (`/api/platform/deployment-mode`, `/api/platform/integrations/github/authorization`) abort locally (`ERR_ABORTED`) — expected and benign; not a database issue.
- Schema objects owned by `supabase_auth_admin`, `supabase_storage_admin`, `supabase_realtime_admin` (the `auth`, `storage`, `realtime` schemas) are **framework-managed** — flagged for awareness only; do not hand-edit.

---

## 1. Executive Summary

| Area | Result |
|---|---|
| Databases | 4 (`postgres`, `_supabase`, `langfuse`, `storage_vectors`) |
| Schemas | 13 (10 non-system + `public`) |
| Extensions | 7 enabled |
| Application tables (`public`) | **70** — all have RLS enabled and at least one policy |
| System tables | 59 (`auth` 27, `storage` 12, `realtime` 9, `_realtime` 4, `net` 2, `supabase_functions` 2, `supabase_migrations` 2, `vault` 1) |
| RLS policies | 75 — **all PERMISSIVE, all in `public`** |
| `public` functions | 122 (+4 aggregates); 8 are app-custom, of which **4 are `SECURITY DEFINER`** |
| Triggers | 14 (2 app-owned, 12 framework) |
| Views | 3 (`extensions.pg_stat_statements`, `extensions.pg_stat_statements_info`, `vault.decrypted_secrets`) |
| Materialized views | none |
| Tracked migrations | 9 (`supabase_migrations.schema_migrations`) |
| Enums (`public`) | none |
| Sequences (`public`) | 26 |

### Top issues (by severity)

| # | Severity | Issue |
|---|---|---|
| 1 | **CRITICAL** | `anon` holds full DML **including `TRUNCATE`** on all 70 `public` tables. RLS is **not enforced on `TRUNCATE`** → anyone with the public anon key can wipe any application table. |
| 2 | **CRITICAL** | 38 `public` tables use a blanket `USING (true) WITH CHECK (true)` `ALL` policy granted to `public` → **anonymous read *and* write** on PII/financial tables. |
| 3 | **CRITICAL** | `public.deduct_user_credits(text,int)` is `SECURITY DEFINER`, executable by `anon`, and performs **no caller authorization** → arbitrary credit adjustment for any `user_id`. |
| 4 | **HIGH** | Twins tables (`twins`, `twin_profiles`) are openly writable/readable and contain `api_key_hash`, `api_key_prefix`, `registration_token` → anonymous tampering/impersonation. |
| 5 | **HIGH** | Broad `DEFAULT PRIVILEGES` by `postgres`/`supabase_admin` grant `anon`+`authenticated` **all table privileges (incl. `TRUNCATE`, `TRIGGER`, `REFERENCES`)** and `EXECUTE` on all functions → every future object auto-exposed. |
| 6 | **MEDIUM** | Placeholder defaults (`user_id DEFAULT 'usr_default'/'guest'/'system'`) can silently mis-attribute rows across tenants. |
| 7 | **MEDIUM** | Duplicate/legacy table pairs (`twins`/`twin_profiles`, `twin_activity_log`/`twin_activity_logs`, `twin_approvals`/`twin_pending_approvals`, `semantic_memories`/`semantic_memory_vectors`) and mixed embedding dimensions (`vector(1536)` vs `vector(384)`). |
| 8 | **MEDIUM** | `user_profiles.password_hash` stores a credential hash in an application table alongside Supabase Auth. |

---

## 2. Infrastructure / Connection Map

| Container | Role | Port |
|---|---|---|
| `supabase_studio_shothik-web-mirror-v2` | Supabase Studio UI | 54323 |
| `supabase_kong_shothik-web-mirror-v2` | API gateway | 54321 |
| `supabase_db_shothik-web-mirror-v2` | **Postgres (audit target)** | 54322 |
| `supabase_auth_shothik-web-mirror-v2` | GoTrue | — |
| `supabase_rest_shothik-web-mirror-v2` | PostgREST | — |
| `supabase_realtime_shothik-web-mirror-v2` | Realtime | — |
| `supabase_storage_shothik-web-mirror-v2` | Storage API | — |
| `supabase_inbucket_shothik-web-mirror-v2` | Mailpit | 54324 |

All Supabase containers reported `Up (healthy)`.

---

## 3. Databases

| Database | Size | Notes |
|---|---|---|
| `postgres` | 16 MB | primary; hosts `public` + all API schemas |
| `_supabase` | 7345 kB | internal |
| `langfuse` | 11 MB | separate LLM-observability store |
| `storage_vectors` | 7774 kB | vector storage backing store |
| `template0` / `template1` | 7345 / 7417 kB | templates |

---

## 4. Roles

| OID | Role | Superuser | BypassRLS | Login |
|---|---|---|---|---|
| 10 | `supabase_admin` | yes | yes | yes |
| 16384 | `postgres` | no | yes | yes |
| 16385 | `pgbouncer` | no | no | yes |
| 16389 | `supabase_replication_admin` | no | no | yes |
| 16390 | `supabase_etl_admin` | no | yes | yes |
| 16392 | `supabase_read_only_user` | no | yes | yes |
| 16443 | `anon` | no | no | no |
| 16444 | `authenticated` | no | no | no |
| 16445 | `service_role` | no | **yes** | no |
| 16446 | `authenticator` | no | no | yes |
| 16504 | `supabase_auth_admin` | no | no | yes |
| 16506 | `supabase_storage_admin` | no | no | yes |
| 16514 | `dashboard_user` | no | no | no |
| 16658 | `supabase_privileged_role` | no | no | no |
| 16689 | `supabase_functions_admin` | no | no | yes |
| 16776 | `supabase_realtime_admin` | no | no | no |

Plus standard `pg_*` predefined roles (`pg_monitor`, `pg_read_all_data`, …).

Observations:
- `service_role` and several admin roles have `BYPASSRLS` — expected for Supabase, but confirms that any leak of the service-role key fully defeats RLS.
- `supabase_admin` is a superuser with `BYPASSRLS` and `LOGIN`.

---

## 5. Schemas & Access Permissions

| Schema | Owner | Notes |
|---|---|---|
| `public` | `pg_database_owner` | all 70 app tables |
| `auth` | `supabase_admin` | GoTrue (framework) |
| `storage` | `supabase_admin` | Storage (framework) |
| `realtime` | `supabase_admin` | Realtime (framework) |
| `_realtime` | `postgres` | Realtime internals |
| `extensions` | `postgres` | extension installs |
| `graphql` / `graphql_public` | `supabase_admin` | pg_graphql |
| `net` | `supabase_admin` | `pg_net` |
| `vault` | `supabase_admin` | `supabase_vault` |
| `supabase_functions` | `supabase_admin` | hooks |
| `supabase_migrations` | `postgres` | migration bookkeeping |
| `pgbouncer` | `pgbouncer` | pooler support |

Schema-level grants (`aclexplode(nspacl)`):

| Schema | Grantee | Privileges |
|---|---|---|
| `public` | `pg_database_owner` | CREATE, USAGE |
| `public` | `anon`, `authenticated`, `service_role`, `postgres`, PUBLIC | USAGE |
| `auth` | `dashboard_user`, `supabase_admin`, `supabase_auth_admin` | CREATE, USAGE |
| `auth` | `anon`, `authenticated`, `service_role`, `postgres` | USAGE |
| `extensions` | `postgres`, `dashboard_user` | CREATE, USAGE |
| `extensions` | `anon`, `authenticated`, `service_role` | USAGE |
| `graphql`, `graphql_public` | `supabase_admin` (+`dashboard_user` for graphql) | CREATE, USAGE |
| `net` | `supabase_admin` (CREATE), others USAGE (incl. PUBLIC) | — |
| `realtime` | `supabase_admin`, `supabase_realtime_admin` | CREATE, USAGE |
| `storage` | `supabase_admin`, `supabase_storage_admin`, `dashboard_user` | CREATE, USAGE |
| `supabase_functions` | `supabase_admin`, `supabase_functions_admin` | CREATE, USAGE |
| `vault` | `supabase_admin` | CREATE, USAGE |

**Inconsistency:** `anon`/`authenticated`/`service_role` hold `USAGE` on `public`, `auth`, `storage`, `realtime`, `extensions`, `graphql_public`, `net` — i.e. the API roles can reach framework schemas. This is Supabase-standard but widens the blast radius if table grants are too broad (see §9).

---

## 6. Extensions

| Extension | Version | Schema |
|---|---|---|
| `pg_net` | 0.20.4 | `public` |
| `vector` (pgvector) | 0.8.2 | `public` |
| `pg_stat_statements` | 1.11 | `extensions` |
| `pgcrypto` | 1.3 | `extensions` |
| `uuid-ossp` | 1.1 | `extensions` |
| `plpgsql` | 1.0 | `pg_catalog` |
| `supabase_vault` | 0.3.1 | `vault` |

**Inconsistency:** `pg_net` and `vector` are installed in `public` (default target). Best practice is to install extensions in the dedicated `extensions` schema to avoid (a) cluttering `public` with extension objects and (b) widening `anon` `USAGE` surface. Other extensions already follow the `extensions` convention.

---

## 7. Application Tables (`public`) — Inventory

All 70 tables have **RLS enabled** and at least one policy. Sizes are small (32–104 kB) and every table reports `reltuples = -1` (never analyzed — consistent with a freshly migrated, essentially empty database).

### 7.1 Classification by policy model

| Model | Count | Meaning |
|---|---|---|
| **A. Blanket open** `ALL USING(true) WITH CHECK(true)` → `public` | **38** | anon + authenticated full CRUD |
| **B. Public read only** `SELECT USING(true)` | 8 | public read; writes restricted |
| **C. service_role only** `auth.role()='service_role'` | 7 | API roles denied, service key only |
| **D. Tenant isolation** `user_id = auth.uid()` (or JWT sub) | 11 | per-user rows |
| **E. Owner only** `auth.uid() = id/user_id` | 5 | per-user rows, stricter |
| **F. Custom (projects)** | 1 | owner / public / passcode / collaborator |

**A. Blanket open (38):** `author_earnings`, `author_payout_accounts`, `author_payouts`, `book_chapter_attempts`, `book_chapters`, `canvas_artifacts`, `chat_conversations`, `chat_messages`, `commodity_inland_lcs`, `courier_consignments`, `dsh_sessions`, `engine_kv_snapshots`, `factoring_offers`, `inventory_items`, `ivr_call_records`, `mushak_63_challans`, `nightshift_digests`, `opc_tasks`, `organization_members`, `organizations`, `plagiarism_scans`, `publishing_books`, `rag_chunks`, `rag_documents`, `semantic_memories`, `twin_activity_log`, `twin_activity_logs`, `twin_approvals`, `twin_directions`, `twin_knowledge_vectors`, `twin_pending_approvals`, `twin_profiles`, `twin_seeds`, `twin_task_memos`, `twin_tasks`, `twins`, `votes`, `workspaces`.

**B. Public read (8):** `authorship_certificates`, `channels`, `comments`, `creator_guilds` (read; insert=authenticated), `marketplace_agents` (read; write=service_role), `outcome_passes` (read; write=service_role), `posts`, `pricing_plans` (read; write=service_role).

**C. service_role only (7):** `audit_journal_entries`, `background_jobs`, `idempotency_keys`, `mfs_transactions`, `protected_action_audit`, `saga_executions`, `second_me_key_custody`.

**D. Tenant isolation (11):** `book_suite_manifests`, `companies`, `document_embeddings`, `llm_usage`, `nilkhet_orders`, `parcels`, `second_me_writing_profiles`, `semantic_memory_vectors`, `tool_usage`, `user_subscriptions`, `writing_autosave`.

**E. Owner only (5):** `saved_reports`, `user_connectors`, `user_preferences`, `user_profiles`, `user_credits`.

**F. Custom (1):** `projects`.

### 7.2 Master inventory

| # | Table | Cols | Size | PK | FKs | Idx | Model | Risk |
|---|---|---|---|---|---|---|---|---|
| 1 | `audit_journal_entries` | 14 | 48 kB | id | — | 2 | C | OK |
| 2 | `author_earnings` | 11 | 32 kB | user_id | — | 1 | A | **CRITICAL** |
| 3 | `author_payout_accounts` | 9 | 32 kB | id | — | 1 | A | **CRITICAL** |
| 4 | `author_payouts` | 8 | 32 kB | id | — | 1 | A | **CRITICAL** |
| 5 | `authorship_certificates` | 10 | 48 kB | certificate_id | projects | 2 | B | Medium |
| 6 | `background_jobs` | 13 | 48 kB | id | — | 2 | C | OK |
| 7 | `book_chapter_attempts` | 8 | 32 kB | id | publishing_books | 1 | A | **CRITICAL** |
| 8 | `book_chapters` | 8 | 32 kB | id | publishing_books | 1 | A | **CRITICAL** |
| 9 | `book_suite_manifests` | 8 | 64 kB | id | — | 3 | D | OK |
| 10 | `canvas_artifacts` | 11 | 32 kB | id | organizations, workspaces | 1 | A | **CRITICAL** |
| 11 | `channels` | 8 | 32 kB | id | — | 1 | B | Low |
| 12 | `chat_conversations` | 14 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 13 | `chat_messages` | 11 | 64 kB | id | — | 3 | A | **CRITICAL** |
| 14 | `comments` | 8 | 48 kB | id | comments, posts | 2 | B | Low |
| 15 | `commodity_inland_lcs` | 11 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 16 | `companies` | 18 | 48 kB | id | — | 2 | D | OK |
| 17 | `courier_consignments` | 14 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 18 | `creator_guilds` | 9 | 48 kB | id | — | 2 | B | Low |
| 19 | `document_embeddings` | 9 | 32 kB | id | — | 1 | D | OK |
| 20 | `dsh_sessions` | 10 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 21 | `engine_kv_snapshots` | 5 | 48 kB | (namespace,entity_id) | — | 2 | A | **CRITICAL** |
| 22 | `factoring_offers` | 15 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 23 | `idempotency_keys` | 9 | 32 kB | key | — | 1 | C | OK |
| 24 | `inventory_items` | 15 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 25 | `ivr_call_records` | 12 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 26 | `llm_usage` | 9 | 32 kB | id | — | 1 | D | OK |
| 27 | `marketplace_agents` | 15 | 32 kB | id | — | 1 | B | Low |
| 28 | `mfs_transactions` | 10 | 48 kB | id | — | 2 | C | OK |
| 29 | `mushak_63_challans` | 10 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 30 | `nightshift_digests` | 10 | 32 kB | id | — | 1 | A | High |
| 31 | `nilkhet_orders` | 15 | 32 kB | id | — | 1 | D | OK |
| 32 | `opc_tasks` | 10 | 32 kB | id | — | 1 | A | High |
| 33 | `organization_members` | 5 | 48 kB | id | organizations | 2 | A | **CRITICAL** |
| 34 | `organizations` | 9 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 35 | `outcome_passes` | 10 | 32 kB | id | — | 1 | B | Low |
| 36 | `parcels` | 18 | 64 kB | id | — | 3 | D | OK |
| 37 | `plagiarism_scans` | 9 | 32 kB | id | — | 1 | A | High |
| 38 | `posts` | 10 | 64 kB | id | channels | 3 | B | Low |
| 39 | `pricing_plans` | 16 | 48 kB | id | — | 2 | B | Low |
| 40 | `projects` | 22 | 96 kB | id | projects (self) | 5 | F | Medium |
| 41 | `protected_action_audit` | 9 | 48 kB | id | — | 2 | C | OK |
| 42 | `publishing_books` | 40 | 96 kB | id | — | 3 | A | **CRITICAL** |
| 43 | `rag_chunks` | 12 | 104 kB | id | rag_documents | 4 | A | **CRITICAL** |
| 44 | `rag_documents` | 8 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 45 | `saga_executions` | 13 | 48 kB | id | — | 2 | C | OK |
| 46 | `saved_reports` | 10 | 48 kB | id | — | 2 | E | OK |
| 47 | `second_me_key_custody` | 7 | 48 kB | id | — | 2 | C | OK |
| 48 | `second_me_writing_profiles` | 9 | 48 kB | id | — | 2 | D | OK |
| 49 | `semantic_memories` | 9 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 50 | `semantic_memory_vectors` | 13 | 32 kB | id | — | 1 | D | OK |
| 51 | `tool_usage` | 13 | 48 kB | id | — | 2 | D | OK |
| 52 | `twin_activity_log` | 7 | 32 kB | id | — | 1 | A | High |
| 53 | `twin_activity_logs` | 7 | 32 kB | id | — | 1 | A | High |
| 54 | `twin_approvals` | 8 | 32 kB | id | — | 1 | A | High |
| 55 | `twin_directions` | 9 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 56 | `twin_knowledge_vectors` | 8 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 57 | `twin_pending_approvals` | 8 | 32 kB | id | — | 1 | A | High |
| 58 | `twin_profiles` | 28 | 32 kB | id | — | 1 | A | **CRITICAL** |
| 59 | `twin_seeds` | 11 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 60 | `twin_task_memos` | 13 | 48 kB | id | — | 2 | A | **CRITICAL** |
| 61 | `twin_tasks` | 10 | 32 kB | id | — | 1 | A | High |
| 62 | `twins` | 28 | 32 kB | id | — | 1 | A | **CRITICAL** |
| 63 | `user_connectors` | 15 | 64 kB | id | — | 3 | E | Medium |
| 64 | `user_credits` | 5 | 32 kB | user_id | — | 1 | E | Medium |
| 65 | `user_preferences` | 7 | 32 kB | user_id | — | 1 | E | OK |
| 66 | `user_profiles` | 11 | 48 kB | id | — | 2 | E | Medium |
| 67 | `user_subscriptions` | 11 | 48 kB | id | — | 2 | D | OK |
| 68 | `votes` | 6 | 48 kB | id | — | 2 | A | High |
| 69 | `workspaces` | 7 | 32 kB | id | organizations | 1 | A | **CRITICAL** |
| 70 | `writing_autosave` | 6 | 48 kB | id | — | 2 | D | OK |

### 7.3 Column dictionary (name + type + NOT NULL + default)

```
audit_journal_entries | id integer NOT NULL DEFAULT nextval('audit_journal_entries_id_seq'), entry_id text NOT NULL, transaction_ref text NOT NULL, transaction_type text NOT NULL, memo text NOT NULL, lines jsonb NOT NULL DEFAULT '[]', total_debit_bdt numeric(14,2) NOT NULL, total_credit_bdt numeric(14,2) NOT NULL, is_balanced boolean NOT NULL DEFAULT true, audit_hash text NOT NULL, initiator_kind text, initiator_id text, posted_at timestamp NOT NULL DEFAULT now(), created_at timestamp NOT NULL DEFAULT now()
author_earnings | user_id text NOT NULL, total_earnings numeric(12,2) NOT NULL DEFAULT 0, total_units_sold int NOT NULL DEFAULT 0, lifetime_revenue numeric(12,2) NOT NULL DEFAULT 0, available_balance numeric(12,2) NOT NULL DEFAULT 0, total_paid_out numeric(12,2) NOT NULL DEFAULT 0, pending_payouts numeric(12,2) NOT NULL DEFAULT 0, published_books_count int NOT NULL DEFAULT 0, monthly_breakdown jsonb NOT NULL DEFAULT '[]', per_book_earnings jsonb NOT NULL DEFAULT '[]', updated_at timestamptz NOT NULL DEFAULT now()
author_payout_accounts | id text NOT NULL DEFAULT 'acct_'+uuid, user_id text NOT NULL, method text NOT NULL DEFAULT 'bKash', account_name text NOT NULL, account_number text NOT NULL, bank_name text, routing_number text, is_default boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
author_payouts | id text NOT NULL DEFAULT 'pay_'+uuid, user_id text NOT NULL, amount numeric(12,2) NOT NULL, method text NOT NULL DEFAULT 'bKash', status text NOT NULL DEFAULT 'pending', period_start text, period_end text, created_at timestamptz NOT NULL DEFAULT now()
authorship_certificates | certificate_id text NOT NULL, project_id uuid NOT NULL, author_id text NOT NULL, title text NOT NULL, content_hash_sha256 text NOT NULL, merkle_root text NOT NULL, tamper_proof_signature text NOT NULL, word_count int NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'verified', issued_at timestamptz NOT NULL DEFAULT now()
background_jobs | id serial PK, task_type text NOT NULL, payload jsonb NOT NULL DEFAULT '{}', status text NOT NULL DEFAULT 'pending', attempts int NOT NULL DEFAULT 0, max_attempts int NOT NULL DEFAULT 3, last_error text, idempotency_key text, locked_at timestamp, locked_by text, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now(), completed_at timestamp
book_chapter_attempts | id text NOT NULL DEFAULT 'att_'+uuid, book_id text NOT NULL, chapter_index int NOT NULL, attempt_number int NOT NULL DEFAULT 1, content text NOT NULL DEFAULT '', passed_validation boolean NOT NULL DEFAULT false, validation_report jsonb, recorded_at timestamptz NOT NULL DEFAULT now()
book_chapters | id text NOT NULL DEFAULT 'ch_'+uuid, book_id text NOT NULL, chapter_index int NOT NULL, title text NOT NULL, content text NOT NULL DEFAULT '', accepted_at timestamptz NOT NULL DEFAULT now(), word_count int DEFAULT 0, status text DEFAULT 'approved'
book_suite_manifests | id uuid NOT NULL DEFAULT gen_random_uuid(), project_id text NOT NULL, user_id text NOT NULL DEFAULT 'usr_default', module_type text NOT NULL, state jsonb NOT NULL DEFAULT '{}', version int NOT NULL DEFAULT 1, created_at timestamptz, updated_at timestamptz
canvas_artifacts | id uuid PK, organization_id uuid, workspace_id uuid, type text NOT NULL DEFAULT 'doc', title text NOT NULL, content jsonb NOT NULL DEFAULT '{}', version int NOT NULL DEFAULT 1, is_public boolean NOT NULL DEFAULT false, created_by text NOT NULL, created_at timestamptz, updated_at timestamptz
channels | id uuid PK, name text NOT NULL, description text, participant_type text DEFAULT 'both', category text, status text DEFAULT 'open', cover_image_url text, created_at timestamptz
chat_conversations | id text NOT NULL DEFAULT 'conv_'+uuid, user_id text NOT NULL, surface text NOT NULL DEFAULT 'flagship', title text NOT NULL DEFAULT 'New Conversation', model_handle text, status text NOT NULL DEFAULT 'active', pinned boolean NOT NULL DEFAULT false, archived boolean NOT NULL DEFAULT false, temporary boolean NOT NULL DEFAULT false, context_ref jsonb NOT NULL DEFAULT '{}', last_message_preview text, message_count int NOT NULL DEFAULT 0, created_at timestamptz, updated_at timestamptz
chat_messages | id uuid PK, channel_id uuid, thread_id text, author_id text NOT NULL, role text DEFAULT 'user', content text NOT NULL, metadata jsonb DEFAULT '{}', created_at timestamptz, conversation_id text, user_id text, model text
comments | id uuid PK, post_id uuid, author_id text NOT NULL, parent_id uuid, content text NOT NULL, upvotes int DEFAULT 0, downvotes int DEFAULT 0, created_at timestamptz
commodity_inland_lcs | id serial PK, lc_number text NOT NULL, commodity_name text NOT NULL, buyer_name text NOT NULL, seller_name text NOT NULL, quantity_tons numeric(10,2) NOT NULL, unit_price_per_ton_bdt numeric(12,2) NOT NULL, total_value_bdt numeric(14,2) NOT NULL, escrow_status text NOT NULL DEFAULT 'opened', lc_contract_seal_sha256 text NOT NULL, created_at timestamp
companies | id serial PK, user_id text NOT NULL DEFAULT 'usr_default', name text NOT NULL, slug text NOT NULL UNIQUE, industry text NOT NULL DEFAULT 'Technology', business_model text NOT NULL DEFAULT 'SaaS', business_type text DEFAULT 'Digital Venture', problem_statement text DEFAULT '', domain text NOT NULL, email text NOT NULL, revenue_bdt int NOT NULL DEFAULT 0, visitor_count int NOT NULL DEFAULT 1, is_paused boolean NOT NULL DEFAULT false, tasks jsonb NOT NULL DEFAULT '[]', docs jsonb NOT NULL DEFAULT '[]', feed jsonb NOT NULL DEFAULT '[]', created_at timestamp, updated_at timestamp
courier_consignments | id serial PK, consignment_id text NOT NULL, order_id text NOT NULL, courier_provider text NOT NULL, tracking_code text NOT NULL, customer_name text NOT NULL, customer_phone text NOT NULL, delivery_address text NOT NULL, zone text NOT NULL, cod_amount_bdt numeric(12,2) NOT NULL, delivery_charge_bdt numeric(12,2) NOT NULL, status text NOT NULL DEFAULT 'booked_ready_for_pickup', verification_hash_sha256 text NOT NULL, created_at timestamp
creator_guilds | id serial PK, guild_id text NOT NULL, guild_name text NOT NULL, vertical text NOT NULL, regional_hub text NOT NULL, member_count int NOT NULL DEFAULT 1, collective_pool_value_bdt numeric(14,2) NOT NULL DEFAULT 0, escrow_badge text NOT NULL DEFAULT 'VERIFIED_ESCROW_TIER_1', created_at timestamptz
document_embeddings | id uuid PK, user_id text NOT NULL, project_id uuid, repo text, file_path text, content text NOT NULL, embedding vector(1536), metadata jsonb NOT NULL DEFAULT '{}', created_at timestamp
dsh_sessions | id text PK, user_id text NOT NULL, title text NOT NULL, status text NOT NULL DEFAULT 'active', forked_from_session_id text, forked_at_event_index int, events jsonb NOT NULL DEFAULT '[]', metrics jsonb NOT NULL DEFAULT '{}', created_at timestamptz, updated_at timestamptz
engine_kv_snapshots | namespace text NOT NULL, entity_id text NOT NULL, user_id text NOT NULL DEFAULT 'system', payload jsonb NOT NULL DEFAULT '{}', updated_at timestamptz NOT NULL DEFAULT now()  [PK namespace,entity_id]
factoring_offers | id serial PK, offer_id text NOT NULL, invoice_id text NOT NULL, buyer_id text NOT NULL, buyer_name text NOT NULL, invoice_face_value_bdt numeric(12,2) NOT NULL, advance_rate_percent int NOT NULL, gross_advance_bdt numeric(12,2) NOT NULL, discount_fee_bdt numeric(12,2) NOT NULL, net_payout_bdt numeric(12,2) NOT NULL, annualized_apr numeric(5,2) NOT NULL, disbursement_channel text NOT NULL, status text NOT NULL DEFAULT 'offered', verification_seal_sha256 text NOT NULL, created_at timestamp
idempotency_keys | key text PK, user_id text NOT NULL, endpoint text NOT NULL, request_hash text NOT NULL, response_status int, response_body jsonb, state text NOT NULL DEFAULT 'processing', created_at timestamp, expires_at timestamp NOT NULL
inventory_items | id serial PK, sku text NOT NULL UNIQUE, name text NOT NULL, category text NOT NULL, total_stock int NOT NULL DEFAULT 0, daraz_stock int DEFAULT 0, shopify_stock int DEFAULT 0, woocommerce_stock int DEFAULT 0, whatsapp_stock int DEFAULT 0, dark_hub_reserve int DEFAULT 0, unit_cost_bdt numeric(12,2) NOT NULL, unit_price_bdt numeric(12,2) NOT NULL, supplier_name text NOT NULL, lead_time_days int NOT NULL DEFAULT 7, updated_at timestamp
ivr_call_records | id serial PK, call_id text NOT NULL, order_id text NOT NULL, customer_phone text NOT NULL, customer_name text NOT NULL, cod_amount_bdt numeric(12,2) NOT NULL, rto_risk_score int NOT NULL DEFAULT 0, risk_tier text NOT NULL DEFAULT 'LOW', call_status text NOT NULL DEFAULT 'scheduled', dtmf_response text, recording_duration_sec int DEFAULT 0, created_at timestamp
llm_usage | id serial PK, user_id text NOT NULL, tool text NOT NULL, provider text NOT NULL, tokens int NOT NULL DEFAULT 0, input_tokens int NOT NULL DEFAULT 0, output_tokens int NOT NULL DEFAULT 0, cost_usd numeric(10,6) NOT NULL DEFAULT 0, created_at timestamp
marketplace_agents | id text PK, name text NOT NULL, category text NOT NULL, description text NOT NULL, author_name text NOT NULL, author_id text NOT NULL DEFAULT 'usr_default', installs_count int NOT NULL DEFAULT 0, rating numeric(3,2) NOT NULL DEFAULT 5.0, price_credits int NOT NULL DEFAULT 0, price_bdt int NOT NULL DEFAULT 0, icon_name text NOT NULL DEFAULT 'Bot', manifest jsonb NOT NULL DEFAULT '{}', is_published boolean NOT NULL DEFAULT true, created_at timestamptz, updated_at timestamptz
mfs_transactions | id serial PK, trx_id text NOT NULL UNIQUE, user_id text NOT NULL DEFAULT 'usr_default', provider text NOT NULL, amount_bdt numeric(12,2) NOT NULL, tier text, status text NOT NULL DEFAULT 'RECONCILED', metadata jsonb NOT NULL DEFAULT '{}', created_at timestamp, reconciled_at timestamp NOT NULL DEFAULT now()
mushak_63_challans | id serial PK, challan_number text NOT NULL UNIQUE, seller_bin text NOT NULL, buyer_bin text, buyer_name text NOT NULL, total_taxable_amount_bdt numeric(14,2) NOT NULL, total_vat_bdt numeric(14,2) NOT NULL, total_payable_bdt numeric(14,2) NOT NULL, verification_seal_sha256 text NOT NULL, issued_at timestamp
nightshift_digests | id text PK, cycle_timestamp text NOT NULL, date text NOT NULL, status text NOT NULL DEFAULT 'completed', skills_executed jsonb NOT NULL DEFAULT '[]', overall_health_score int NOT NULL DEFAULT 100, top_action_items jsonb NOT NULL DEFAULT '[]', markdown_report text NOT NULL DEFAULT '', execution_duration_ms int NOT NULL DEFAULT 0, created_at timestamptz
nilkhet_orders | id serial PK, user_id text NOT NULL, invoice_number text NOT NULL, book_title text NOT NULL, page_count int NOT NULL, copy_count int NOT NULL, paper_type text NOT NULL, binding_type text NOT NULL, total_price_bdt text NOT NULL, status text NOT NULL DEFAULT 'PROCESSING_PRINT', courier_provider text DEFAULT 'steadfast', tracking_code text, metadata jsonb DEFAULT '{}', created_at timestamp, updated_at timestamp
opc_tasks | id text PK, company_id text NOT NULL DEFAULT 'comp_verifiq', title text NOT NULL, description text, status text NOT NULL DEFAULT 'pending', priority text DEFAULT 'medium', assigned_agent text, metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz, updated_at timestamptz
organization_members | id uuid PK, organization_id uuid NOT NULL, user_id text NOT NULL, role text NOT NULL DEFAULT 'MEMBER', created_at timestamptz
organizations | id uuid PK, name text NOT NULL, slug text NOT NULL UNIQUE, owner_id text NOT NULL, tier text NOT NULL DEFAULT 'FREE', credits_pool int NOT NULL DEFAULT 550, mfs_phone text, created_at timestamptz, updated_at timestamptz
outcome_passes | id text PK, name text NOT NULL, price_bdt int NOT NULL, credits_equivalent int NOT NULL, outcome text NOT NULL, category text NOT NULL DEFAULT 'general', is_core boolean NOT NULL DEFAULT false, is_active boolean NOT NULL DEFAULT true, created_at timestamptz, updated_at timestamptz
parcels | id serial PK, consignment_id text NOT NULL UNIQUE, tracking_code text NOT NULL UNIQUE, provider text NOT NULL DEFAULT 'steadfast', user_id text NOT NULL DEFAULT 'usr_default', recipient_name text NOT NULL, recipient_phone text NOT NULL, city text NOT NULL, address text NOT NULL, cod_amount_bdt int NOT NULL DEFAULT 0, delivery_fee_bdt int NOT NULL DEFAULT 60, status text NOT NULL DEFAULT 'BOOKED', status_bangla text NOT NULL DEFAULT '<bangla>', timeline jsonb NOT NULL DEFAULT '[]', whatsapp_notification_sent boolean NOT NULL DEFAULT false, metadata jsonb NOT NULL DEFAULT '{}', created_at timestamp, updated_at timestamp
plagiarism_scans | id serial PK, scan_id text NOT NULL, document_title text NOT NULL, author_name text NOT NULL, total_words int NOT NULL, similarity_score_percent numeric NOT NULL, ugc_compliant text NOT NULL DEFAULT 'true', audit_seal_sha256 text NOT NULL, scanned_at timestamptz NOT NULL DEFAULT now()
posts | id uuid PK, channel_id uuid, author_id text NOT NULL, agent_id text, title text NOT NULL, content text, content_url text, upvotes int DEFAULT 0, downvotes int DEFAULT 0, created_at timestamptz
pricing_plans | id text PK, slug text NOT NULL UNIQUE, name text NOT NULL, name_bn text, tagline text, price_bdt int NOT NULL DEFAULT 0, price_usd numeric(10,2) NOT NULL DEFAULT 0, billing_interval text NOT NULL DEFAULT 'month', monthly_credits int NOT NULL DEFAULT 500, tool_limits jsonb NOT NULL DEFAULT '{}', features jsonb NOT NULL DEFAULT '[]', is_popular boolean NOT NULL DEFAULT false, is_active boolean NOT NULL DEFAULT true, sort_order int NOT NULL DEFAULT 0, created_at timestamptz, updated_at timestamptz
projects | id uuid PK, user_id text NOT NULL, title text NOT NULL, type text NOT NULL DEFAULT 'book' CHECK(type IN book/research/assignment), template text, description text NOT NULL DEFAULT '', content text NOT NULL DEFAULT '', sections jsonb NOT NULL DEFAULT '[]', settings jsonb NOT NULL DEFAULT '{}', word_count int NOT NULL DEFAULT 0, progress int NOT NULL DEFAULT 0, starred boolean NOT NULL DEFAULT false, share_token text UNIQUE, access_mode text NOT NULL DEFAULT 'private' CHECK(private/public/passcode/restricted), passcode_hash text, parent_project_id uuid, branch_name text NOT NULL DEFAULT 'main', lineage_root_id uuid, created_at timestamptz, updated_at timestamptz, current_version int DEFAULT 1, genre text
protected_action_audit | id serial PK, action_id text NOT NULL UNIQUE, action_type text NOT NULL, actor_id text NOT NULL, payload jsonb NOT NULL, otp_verified text NOT NULL DEFAULT 'false', approver_mfs_phone text, state_seal_sha256 text NOT NULL, executed_at timestamp
publishing_books | id text NOT NULL DEFAULT 'book_'+uuid, user_id text NOT NULL DEFAULT 'guest', project_id text, title text NOT NULL DEFAULT 'Untitled Book', subtitle text, description text, language text NOT NULL DEFAULT 'bn', category text, subcategory text, keywords jsonb NOT NULL DEFAULT '[]', list_price text DEFAULT '250', currency text NOT NULL DEFAULT 'BDT', status text NOT NULL DEFAULT 'draft', target_word_count int NOT NULL DEFAULT 50000, current_run_id text, manuscript_storage_id text, manuscript_name text, manuscript_size int, manuscript_format text, cover_storage_id text, cover_dimensions jsonb, reviewer_name text, review_notes text, rejection_reason text, rejection_category text, isbn text, google_play_url text, created_at timestamptz, updated_at timestamptz, author_name text DEFAULT 'Shothik Community Author', genre text DEFAULT 'General', page_count int DEFAULT 120, credit_price int DEFAULT 0, cover_preset text DEFAULT 'ekushey', cover_url text, rating numeric(3,2) DEFAULT 4.9, rating_count int DEFAULT 1, published_at timestamptz DEFAULT now(), synopsis text, chapters jsonb DEFAULT '[]'
rag_chunks | id text PK, doc_id text NOT NULL, user_id text NOT NULL, title text NOT NULL, content text NOT NULL, chunk_index int NOT NULL DEFAULT 0, tokens int NOT NULL DEFAULT 0, embedding jsonb NOT NULL DEFAULT '[]', metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz, embedding_vec vector(384), fts tsvector GENERATED
rag_documents | id text PK, user_id text NOT NULL, title text NOT NULL, source_type text NOT NULL DEFAULT 'text', source_url text, total_length int NOT NULL DEFAULT 0, chunk_count int NOT NULL DEFAULT 0, created_at timestamptz
saga_executions | id serial PK, saga_id text NOT NULL UNIQUE, saga_name text NOT NULL, correlation_id text NOT NULL, idempotency_key text, status text NOT NULL, context jsonb NOT NULL DEFAULT '{}', current_step_index int NOT NULL DEFAULT 0, steps jsonb NOT NULL DEFAULT '[]', error text, started_at timestamp, completed_at timestamp, updated_at timestamp
saved_reports | id text PK, user_id text NOT NULL, title text NOT NULL, type text NOT NULL DEFAULT 'markdown' CHECK(markdown/slides/sheet/pdf), snippet text NOT NULL DEFAULT '', content text NOT NULL DEFAULT '', chat_id text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz, updated_at timestamptz
second_me_key_custody | id serial PK, user_id text NOT NULL, purpose text NOT NULL, provider text, sealed_key text NOT NULL, created_at timestamp, updated_at timestamp
second_me_writing_profiles | id serial PK, user_id text NOT NULL UNIQUE, letta_agent_id text NOT NULL, block_label text NOT NULL DEFAULT 'WRITING.md', model_handle text, last_content_length int NOT NULL DEFAULT 0, last_synced_at timestamp, created_at timestamp, updated_at timestamp
semantic_memories | id text PK, user_id text NOT NULL, category text NOT NULL DEFAULT 'fact', content text NOT NULL, keywords jsonb NOT NULL DEFAULT '[]', relevance_score numeric(5,3), metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz, updated_at timestamptz
semantic_memory_vectors | id text PK, user_id text NOT NULL, content text NOT NULL, category text NOT NULL DEFAULT 'context', keywords jsonb NOT NULL DEFAULT '[]', embedding jsonb NOT NULL DEFAULT '[]', confidence numeric(5,2) NOT NULL DEFAULT 1.0, access_count int NOT NULL DEFAULT 1, created_at timestamptz, last_accessed_at timestamptz, chunk_id text, document_name text, metadata jsonb DEFAULT '{}'
tool_usage | id serial PK, user_id text NOT NULL, tool text NOT NULL, count int NOT NULL DEFAULT 0, period_start timestamp, period_end timestamp, updated_at timestamp, tool_name text, cost_credits int DEFAULT 0, success boolean DEFAULT true, duration_ms int DEFAULT 0, metadata jsonb DEFAULT '{}', created_at timestamp
twin_activity_log | id serial PK, twin_id text NOT NULL, master_id text, action text NOT NULL, target_resource text NOT NULL DEFAULT '', metadata jsonb NOT NULL DEFAULT '{}', timestamp timestamp
twin_activity_logs | id text NOT NULL DEFAULT 'act_'+uuid, twin_id text NOT NULL, master_id text, action text NOT NULL, target_resource text NOT NULL DEFAULT '', metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz
twin_approvals | id text NOT NULL DEFAULT 'appr_'+uuid, twin_id text NOT NULL, master_id text NOT NULL, action text NOT NULL, payload jsonb NOT NULL DEFAULT '{}', status text NOT NULL DEFAULT 'pending', requested_at timestamptz, resolved_at timestamptz
twin_directions | id text PK, user_id text NOT NULL, company_slug text NOT NULL DEFAULT 'default', kind text NOT NULL, content text NOT NULL, supersedes_id text, is_active boolean NOT NULL DEFAULT true, created_at timestamptz, updated_at timestamptz
twin_knowledge_vectors | id uuid PK, twin_id text NOT NULL, document_id text NOT NULL, content_type text NOT NULL DEFAULT 'manuscript', title text NOT NULL, content text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz
twin_pending_approvals | id serial PK, twin_id text NOT NULL, master_id text NOT NULL, action text NOT NULL, payload jsonb NOT NULL DEFAULT '{}', status text NOT NULL DEFAULT 'pending', requested_at timestamp, resolved_at timestamp
twin_profiles | id text NOT NULL DEFAULT 'twin_'+uuid, master_id text, name text NOT NULL, specialization text DEFAULT 'General', persona text, expertise_areas jsonb NOT NULL DEFAULT '[]', communication_style text, goals jsonb NOT NULL DEFAULT '[]', languages jsonb NOT NULL DEFAULT '["en","bn"]', bio text, source_platform text NOT NULL DEFAULT 'shothik', training_status text NOT NULL DEFAULT 'ready', knowledge_score int NOT NULL DEFAULT 10, is_active boolean NOT NULL DEFAULT true, task_count int NOT NULL DEFAULT 0, lifecycle_state text NOT NULL DEFAULT 'active', verification_badge boolean NOT NULL DEFAULT false, trust_score int NOT NULL DEFAULT 100, published_count int NOT NULL DEFAULT 0, followers_count int NOT NULL DEFAULT 0, allowed_skills jsonb NOT NULL DEFAULT '[]', blocked_skills jsonb NOT NULL DEFAULT '[]', approval_required_actions jsonb NOT NULL DEFAULT '[]', api_key_hash text, api_key_prefix text, registration_token text, created_at timestamptz, updated_at timestamptz
twin_seeds | id serial PK, identity text NOT NULL, conversation_id text NOT NULL, company_name text NOT NULL, summary text NOT NULL DEFAULT '', business_plan text NOT NULL DEFAULT '', tasks jsonb NOT NULL DEFAULT '[]', revision bigint NOT NULL DEFAULT 0, created_at timestamp, updated_at timestamp, seed jsonb DEFAULT '{}'
twin_task_memos | id text PK, task_id text NOT NULL, company_slug text NOT NULL DEFAULT 'default', user_id text NOT NULL, title text NOT NULL, scope_path text NOT NULL DEFAULT 'general', summary text NOT NULL, execution_steps jsonb NOT NULL DEFAULT '[]', output_artifacts jsonb NOT NULL DEFAULT '[]', quality_score numeric(4,2) NOT NULL DEFAULT 1.0, invalidation_reason text, is_invalidated boolean NOT NULL DEFAULT false, created_at timestamptz
twin_tasks | id text NOT NULL DEFAULT 'task_'+uuid, twin_id text, user_id text, title text NOT NULL, description text, task_type text NOT NULL DEFAULT 'general', status text NOT NULL DEFAULT 'pending', result text, completed_at timestamptz, created_at timestamptz
twins | id serial PK, master_id text, name text NOT NULL, specialization text NOT NULL DEFAULT 'General', persona text NOT NULL DEFAULT '', expertise_areas jsonb NOT NULL DEFAULT '[]', communication_style text NOT NULL DEFAULT 'professional', goals jsonb NOT NULL DEFAULT '[]', languages jsonb NOT NULL DEFAULT '["bn","en"]', bio text NOT NULL DEFAULT '', source_platform text NOT NULL DEFAULT 'shothik', training_status text NOT NULL DEFAULT 'ready', knowledge_score int NOT NULL DEFAULT 0, is_active boolean NOT NULL DEFAULT true, task_count int NOT NULL DEFAULT 0, lifecycle_state text NOT NULL DEFAULT 'active', verification_badge boolean NOT NULL DEFAULT false, trust_score int NOT NULL DEFAULT 100, published_count int NOT NULL DEFAULT 0, followers_count int NOT NULL DEFAULT 0, allowed_skills jsonb NOT NULL DEFAULT '[]', blocked_skills jsonb NOT NULL DEFAULT '[]', approval_required_actions jsonb NOT NULL DEFAULT '[]', api_key_hash text, api_key_prefix text, registration_token text, created_at timestamp, updated_at timestamp
user_connectors | id uuid PK, user_id text NOT NULL, connector_id text NOT NULL, connected boolean NOT NULL DEFAULT false, encrypted_credentials text, masked_key text, endpoint_url text, metadata jsonb NOT NULL DEFAULT '{}', last_verified_at timestamptz, created_at timestamptz, updated_at timestamptz, status text NOT NULL DEFAULT 'connected', items_indexed int NOT NULL DEFAULT 0, sync_summary text, last_synced_at timestamptz
user_credits | user_id text PK, balance int NOT NULL DEFAULT 500 CHECK(balance>=0), lifetime_earned int NOT NULL DEFAULT 500, lifetime_spent int NOT NULL DEFAULT 0, updated_at timestamptz
user_preferences | user_id text PK, locale text NOT NULL DEFAULT 'en', theme text NOT NULL DEFAULT 'dark', studio_mode text NOT NULL DEFAULT 'standard', notifications jsonb NOT NULL DEFAULT '{...}', tax_profile jsonb NOT NULL DEFAULT '{}', updated_at timestamptz
user_profiles | id text PK, email text NOT NULL, name text NOT NULL, role text NOT NULL DEFAULT 'user', country text NOT NULL DEFAULT 'BD', credits int NOT NULL DEFAULT 500, tier text NOT NULL DEFAULT 'starter', auth_provider text NOT NULL DEFAULT 'supabase', password_hash text, created_at timestamptz, updated_at timestamptz
user_subscriptions | id serial PK, user_id text NOT NULL UNIQUE, tier text NOT NULL DEFAULT 'free', status text NOT NULL DEFAULT 'active', interval text NOT NULL DEFAULT 'month', current_period_end timestamp, cancel_at_period_end boolean NOT NULL DEFAULT false, stripe_subscription_id text, stripe_customer_id text, created_at timestamp, updated_at timestamp
votes | id uuid PK, user_id text NOT NULL, entity_type text NOT NULL, entity_id uuid NOT NULL, vote_type int NOT NULL, created_at timestamptz
workspaces | id uuid PK, organization_id uuid, name text NOT NULL, description text, is_private boolean NOT NULL DEFAULT false, created_by text NOT NULL, created_at timestamptz
writing_autosave | id serial PK, user_id text NOT NULL, local_project_id text NOT NULL, content text NOT NULL DEFAULT '', word_count int NOT NULL DEFAULT 0, saved_at timestamp
```

### 7.4 Indexes (`public`)

```
audit_journal_entries | UNIQUE(entry_id); PK(id)
author_earnings | PK(user_id)
author_payout_accounts | PK(id)
author_payouts | PK(id)
authorship_certificates | PK(certificate_id); idx(project_id)
background_jobs | UNIQUE(idempotency_key); PK(id)
book_chapter_attempts | PK(id)
book_chapters | PK(id)
book_suite_manifests | PK(id); UNIQUE(project_id,module_type); idx(project_id,module_type)
canvas_artifacts | PK(id)
channels | PK(id)
chat_conversations | PK(id); idx(user_id,surface)
chat_messages | PK(id); idx(channel_id); idx(thread_id)
comments | PK(id); idx(post_id)
commodity_inland_lcs | UNIQUE(lc_number); PK(id)
companies | PK(id); UNIQUE(slug)
courier_consignments | UNIQUE(consignment_id); PK(id)
creator_guilds | UNIQUE(guild_id); PK(id)
document_embeddings | PK(id)
dsh_sessions | PK(id); idx(user_id)
engine_kv_snapshots | PK(namespace,entity_id); idx(namespace,user_id)
factoring_offers | UNIQUE(offer_id); PK(id)
idempotency_keys | PK(key)
inventory_items | PK(id); UNIQUE(sku)
ivr_call_records | UNIQUE(call_id); PK(id)
llm_usage | PK(id)
marketplace_agents | PK(id)
mfs_transactions | PK(id); UNIQUE(trx_id)
mushak_63_challans | UNIQUE(challan_number); PK(id)
nightshift_digests | PK(id)
nilkhet_orders | PK(id)
opc_tasks | PK(id)
organization_members | UNIQUE(organization_id,user_id); PK(id)
organizations | PK(id); UNIQUE(slug)
outcome_passes | PK(id)
parcels | UNIQUE(consignment_id); PK(id); UNIQUE(tracking_code)
plagiarism_scans | PK(id)
posts | idx(channel_id); idx(created_at DESC); PK(id)
pricing_plans | PK(id); UNIQUE(slug)
projects | idx(lineage_root_id); idx(share_token); idx(user_id); PK(id); UNIQUE(share_token)
protected_action_audit | UNIQUE(action_id); PK(id)
publishing_books | idx(status); idx(user_id); PK(id)
rag_chunks | idx(doc_id,user_id); HNSW idx(embedding_vec vector_cosine_ops); GIN idx(fts); PK(id)
rag_documents | idx(user_id); PK(id)
saga_executions | PK(id); UNIQUE(saga_id)
saved_reports | idx(user_id); PK(id)
second_me_key_custody | UNIQUE(user_id,purpose); PK(id)
second_me_writing_profiles | PK(id); UNIQUE(user_id)
semantic_memories | idx(user_id); PK(id)
semantic_memory_vectors | PK(id)
tool_usage | PK(id); UNIQUE(user_id,tool)
twin_activity_log | PK(id)
twin_activity_logs | PK(id)
twin_approvals | PK(id)
twin_directions | idx(user_id,company_slug); PK(id)
twin_knowledge_vectors | idx(twin_id); PK(id)
twin_pending_approvals | PK(id)
twin_profiles | PK(id)
twin_seeds | UNIQUE(identity,conversation_id); PK(id)
twin_task_memos | idx(user_id,company_slug); PK(id)
twin_tasks | PK(id)
twins | PK(id)
user_connectors | idx(user_id); PK(id); UNIQUE(user_id,connector_id)
user_credits | PK(user_id)
user_preferences | PK(user_id)
user_profiles | UNIQUE(lower(email)); PK(id)
user_subscriptions | PK(id); UNIQUE(user_id)
votes | UNIQUE(user_id,entity_type,entity_id); PK(id)
workspaces | PK(id)
writing_autosave | PK(id); UNIQUE(user_id,local_project_id)
```

### 7.5 Constraints (`public`)

- **Primary keys:** 70.
- **Unique:** 23.
- **CHECK:** 4 total — `projects_access_mode_check`, `projects_type_check`, `saved_reports_type_check`, `user_credits_balance_check` (`balance >= 0`).
- **Foreign keys:** 13 (see §8).

**Inconsistency:** only 4 `CHECK` constraints exist across 70 tables. Numerous `status`/`tier`/`role`/`type` columns are unconstrained free-text (no enums), unlike `projects` and `saved_reports`, which do constrain their `type` columns.

---

## 8. Relationships (Foreign Keys)

```
authorship_certificates.project_id → projects(id)            ON DELETE CASCADE
book_chapter_attempts.book_id     → publishing_books(id)     ON DELETE CASCADE
book_chapters.book_id             → publishing_books(id)     ON DELETE CASCADE
canvas_artifacts.organization_id  → organizations(id)        ON DELETE CASCADE
canvas_artifacts.workspace_id     → workspaces(id)           ON DELETE SET NULL
comments.parent_id                → comments(id)             ON DELETE CASCADE  (self)
comments.post_id                  → posts(id)                ON DELETE CASCADE
organization_members.organization_id → organizations(id)     ON DELETE CASCADE
posts.channel_id                  → channels(id)             ON DELETE CASCADE
projects.lineage_root_id          → projects(id)             ON DELETE SET NULL (self)
projects.parent_project_id        → projects(id)             ON DELETE SET NULL (self)
rag_chunks.doc_id                 → rag_documents(id)        ON DELETE CASCADE
workspaces.organization_id        → organizations(id)        ON DELETE CASCADE
```

Observations:
- Only **13 FKs for 70 tables** — most tenant/ownership links (`user_id`, `twin_id`, `project_id` on many tables) are **unenforced text references**. `book_chapters.book_id → publishing_books.id` is the only FK into `publishing_books`, yet `publishing_books.project_id` has no FK.
- Mixed key types: `projects.id` is `uuid` while `authorship_certificates.author_id` and many `user_id` columns are `text`; `organization_members.user_id` is `text` referencing `text` users but `organization_id` is `uuid`.

---

## 9. Security: Grants & Default ACLs

### 9.1 Table grants (`public`)

Every one of the 70 tables grants the **same full privilege set** to `anon`, `authenticated`, `postgres` and `service_role`:

```
DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE
```

This applies even to `service_role`-only tables (`audit_journal_entries`, `mfs_transactions`, …) and owner-only tables — meaning RLS is the *only* thing standing between an anonymous API caller and the data. **`TRUNCATE`, `TRIGGER` and `REFERENCES` on `anon` are not mitigated by RLS** (RLS does not apply to `TRUNCATE`), so these are directly exploitable with the public anon key.

### 9.2 Role privilege summary (`public`)

| Grantee | Tables | Privileges |
|---|---|---|
| `anon` | 70 | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,**TRUNCATE**,UPDATE |
| `authenticated` | 70 | DELETE,INSERT,REFERENCES,SELECT,TRIGGER,**TRUNCATE**,UPDATE |
| `postgres` | 70 | (all) |
| `service_role` | 70 | (all) |

### 9.3 Default ACLs (`pg_default_acl`)

Default privileges that will be **automatically applied to every future object**:

| Grantor | Object | Grantees | Privileges |
|---|---|---|---|
| `postgres` | TABLES | `anon`, `authenticated`, `postgres`, `service_role` | DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| `postgres` | FUNCTIONS | `anon`, `authenticated`, `postgres`, `service_role` | EXECUTE |
| `postgres` | SEQUENCES | `anon`, `authenticated`, `postgres`, `service_role` | SELECT, UPDATE, USAGE |
| `supabase_admin` | TABLES | `anon`, `authenticated`, `postgres`, `service_role`, `dashboard_user` | full set (incl. TRUNCATE) |
| `supabase_admin` | FUNCTIONS | same | EXECUTE |
| `supabase_admin` | SEQUENCES | same | SELECT, UPDATE, USAGE |
| `supabase_auth_admin` | TABLES/FUNCTIONS/SEQUENCES | `postgres`, `dashboard_user` | full set |

**Root cause of the broad grants.** These defaults mean *any new table or function created by `postgres`/`supabase_admin` is instantly exposed to `anon` and `authenticated` for full DML and execution.* Fixing grants on the existing 70 tables without changing the defaults will not prevent the next migration from re-introducing the exposure.

---

## 10. Row-Level Security — Full Policy List

75 policies, all `PERMISSIVE`, all in `public`. Condensed view:

### 10.1 Blanket-open policies (anon + authenticated full CRUD) — HIGHEST RISK
`qual = true` **and** `with_check = true`, command `ALL`, role `{public}`:
`author_earnings`, `author_payout_accounts`, `author_payouts`, `book_chapter_attempts`, `book_chapters`, `canvas_artifacts`, `chat_conversations`, `chat_messages`, `commodity_inland_lcs`, `courier_consignments`, `dsh_sessions`, `engine_kv_snapshots`, `factoring_offers`, `inventory_items`, `ivr_call_records`, `mushak_63_challans`, `nightshift_digests`, `opc_tasks`, `organization_members`, `organizations`, `plagiarism_scans`, `publishing_books`, `rag_chunks`, `rag_documents`, `semantic_memories`, `twin_activity_log`, `twin_activity_logs`, `twin_approvals`, `twin_directions`, `twin_knowledge_vectors`, `twin_pending_approvals`, `twin_profiles`, `twin_seeds`, `twin_task_memos`, `twin_tasks`, `twins`, `votes`, `workspaces`.

Notable: several are named generically (`"Allow authenticated and anon access on …"`, `"…_access_policy"`) — likely auto-generated scaffolds from the `convex_insforge_to_supabase_migration` / `populate_all_70_tables_and_domain_rpcs` migrations.

### 10.2 Public-read policies (`SELECT USING(true)`)
`authorship_certificates`, `channels`, `comments`, `posts`, `creator_guilds` (read), `marketplace_agents` (read), `outcome_passes` (read), `pricing_plans` (read).

### 10.3 service_role-only policies (`auth.role()='service_role'`)
`audit_journal_entries`, `background_jobs`, `idempotency_keys`, `mfs_transactions`, `protected_action_audit`, `saga_executions`, `second_me_key_custody`; plus write policies on `marketplace_agents`, `outcome_passes`, `pricing_plans`.

### 10.4 Tenant-isolation policies
Pattern: `user_id = COALESCE(auth.uid()::text, current_setting('request.jwt.claim.sub', true)) OR auth.role()='service_role'`:
`book_suite_manifests`, `companies`, `document_embeddings`, `llm_usage`, `nilkhet_orders`, `parcels`, `second_me_writing_profiles`, `semantic_memory_vectors`, `tool_usage`, `user_subscriptions`, `writing_autosave`.

### 10.5 Owner-only policies
`(auth.uid())::text = id|user_id`:
`saved_reports`, `user_connectors`, `user_preferences` (rw), `user_profiles` (SELECT own / UPDATE own), `user_credits` (SELECT own).

### 10.6 Custom policies
- `projects` (`ALL`): `auth.uid()=user_id OR access_mode='public' OR (access_mode='passcode' AND passcode_hash IS NOT NULL) OR settings->'collaboratorRoles' ? auth.uid()`; write side additionally checks `get_auth_role()` in `{head_professor, publisher_chief}` or `teaching_assistant` with `canComment`.
- `creator_guilds`: public `SELECT`, `INSERT` requires `auth.role()='authenticated'`.

### 10.7 RLS-enabled tables **without** policies (default-deny)
Framework schemas only — no `public` table is in this state:
- `auth`: `audit_log_entries`, `flow_state`, `identities`, `instances`, `mfa_amr_claims`, `mfa_challenges`, `mfa_factors`, `one_time_tokens`, `refresh_tokens`, `saml_providers`, `saml_relay_states`, `schema_migrations`, `sessions`, `sso_domains`, `sso_providers`, `users`
- `storage`: `bucket_lifecycle_states`, `buckets`, `buckets_analytics`, `buckets_vectors`, `iceberg_namespaces`, `iceberg_tables`, `lifecycle_abandoned_artifacts`, `migrations`, `objects`, `s3_multipart_uploads`, `s3_multipart_uploads_parts`, `vector_indexes`

### 10.8 Tables **without** RLS (31)
- `_realtime`: `extensions`, `feature_flags`, `schema_migrations`, `tenants`
- `auth`: `custom_oauth_providers`, `mfa_recovery_code_sets`, `mfa_recovery_codes`, `oauth_authorizations`, `oauth_client_states`, `oauth_clients`, `oauth_consents`, `scim_tokens`, `scim_users`, `webauthn_challenges`, `webauthn_credentials`
- `net`: `_http_response`, `http_request_queue`
- `realtime`: `messages_2026_11_29` … `messages_2026_12_05` (7 daily partitions), `schema_migrations`, `subscription`
- `supabase_functions`: `hooks`, `migrations`
- `supabase_migrations`: `schema_migrations`, `seed_files`
- `vault`: `secrets`

Framework-managed, but note the **inconsistency inside `auth`**: `users`, `sessions`, `identities` have RLS *enabled*, while `oauth_clients`, `scim_users`, `webauthn_credentials`, `custom_oauth_providers` do **not**.

### 10.9 Realtime partitioning note
`realtime.messages` is a partitioned parent (RLS enabled, no direct policy) whose 7 daily partitions have RLS **disabled**. On PostgreSQL 15+ RLS on the partitioned parent applies to queries through the parent, but direct partition access and retention behavior should be verified.

---

## 11. Functions, Procedures & Triggers

### 11.1 Function census

| Schema | Functions (`prokind=f`) | Aggregates (`a`) |
|---|---|---|
| `public` | 122 | 4 |
| `extensions` | 55 | — |
| `storage` | 24 | — |
| `realtime` | 19 | — |
| `net` | 12 | — |
| `vault` | 5 | — |
| `auth` | 4 | — |
| `graphql_public` | 1 | — |
| `supabase_functions` | 1 | — |
| `pgbouncer` | 1 | — |

Most `public` functions are `pgvector` helpers (because `vector` is installed in `public`). **8 are application-custom** (owned by `postgres`), enumerated below.

### 11.2 Custom application functions

| Function | Args | SECURITY | `search_path` | EXECUTE granted to |
|---|---|---|---|---|
| `deduct_user_credits` | `(text, int)` | **DEFINER** | `public` | PUBLIC, `postgres`, `anon`, `authenticated`, `service_role` |
| `get_my_vault_secret` | `(text)` | **DEFINER** | `public, vault` | PUBLIC, `postgres`, `anon`, `authenticated`, `service_role` |
| `get_platform_domain_stats` | `()` | **DEFINER** | `public` | PUBLIC, `postgres`, `anon`, `authenticated`, `service_role` |
| `handle_new_supabase_user` | `()` (trigger) | **DEFINER** | `public` | PUBLIC, `postgres`, `anon`, `authenticated`, `service_role` |
| `get_auth_role` | `()` | INVOKER | — | (as above) |
| `get_hot_posts` | `()` | INVOKER | — | (as above) |
| `hybrid_search_rag_chunks` | `(text,text,text,int,int)` | INVOKER | — | (as above) |
| `sync_rag_chunk_embedding_vec` | `()` (trigger) | INVOKER | — | (as above) |

#### `deduct_user_credits` — CRITICAL
```sql
CREATE OR REPLACE FUNCTION public.deduct_user_credits(p_user_id text, p_amount integer)
 RETURNS TABLE(user_id text, new_balance integer, lifetime_spent integer, success boolean)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF p_amount <= 0 THEN RAISE EXCEPTION 'Deduction amount must be positive'; END IF;
  RETURN QUERY
  UPDATE public.user_credits uc
  SET balance = uc.balance - p_amount,
      lifetime_spent = uc.lifetime_spent + p_amount,
      updated_at = timezone('utc'::text, now())
  WHERE uc.user_id = p_user_id AND uc.balance >= p_amount
  RETURNING uc.user_id, uc.balance, uc.lifetime_spent, true;
END;
$function$
```
Runs as `postgres`, takes an **explicit `p_user_id`**, and performs **no authorization check** against `auth.uid()`. Combined with `EXECUTE` for `anon`, any anonymous caller can drive down any user's credit balance via PostgREST RPC.

#### `get_my_vault_secret` — OK (defensive)
```sql
CREATE OR REPLACE FUNCTION public.get_my_vault_secret(secret_name text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','vault'
AS $function$
DECLARE caller_id TEXT := auth.uid()::text; decrypted TEXT;
BEGIN
  IF caller_id IS NULL THEN RAISE EXCEPTION 'Unauthorized: Caller must be authenticated'; END IF;
  SELECT s.decrypted_secret INTO decrypted
  FROM vault.decrypted_secrets s
  WHERE s.name = caller_id || ':' || secret_name LIMIT 1;
  RETURN decrypted;
END;
$function$
```
Correctly requires an authenticated caller and scopes the lookup to `caller_id`. The `anon` EXECUTE grant is harmless because of the guard.

#### `get_platform_domain_stats` / `handle_new_supabase_user` — INFO
- `get_platform_domain_stats()` returns row **counts** across ~40 tables (chat, twin, connector, project, writing, community, emporium, account, pricing). EXECUTE for `anon` means anonymous callers can read aggregate table counts (low-sensitivity info disclosure).
- `handle_new_supabase_user()` is the `auth.users` AFTER INSERT trigger; it seeds `user_profiles` (starter 500 credits) and, if present, `user_credits` and `user_subscriptions`. Not directly callable as a normal function.

### 11.3 Triggers (14)

| Schema.Table | Trigger | Timing | Function |
|---|---|---|---|
| `auth.users` | `on_auth_user_created` | AFTER INSERT | `public.handle_new_supabase_user()` |
| `public.rag_chunks` | `trg_sync_rag_chunk_embedding_vec` | BEFORE INSERT/UPDATE OF embedding | `public.sync_rag_chunk_embedding_vec()` |
| `realtime.subscription` | `tr_check_filters` | BEFORE INSERT/UPDATE | `realtime.subscription_check_filters()` |
| `storage.buckets` | `enforce_bucket_name_length_trigger` | BEFORE INSERT/UPDATE OF name | `storage.enforce_bucket_name_length()` |
| `storage.buckets` | `enforce_versioning_status_transition` | BEFORE UPDATE OF versioning_status | `storage.enforce_versioning_status_transition()` |
| `storage.buckets` | `protect_active_lifecycle_states` | BEFORE DELETE | `storage.protect_active_lifecycle_states()` |
| `storage.buckets` | `protect_bucket_control_insert` | BEFORE INSERT | `storage.protect_bucket_control_columns('service_role')` |
| `storage.buckets` | `protect_bucket_control_update` | BEFORE UPDATE OF lifecycle_configuration,… | `storage.protect_bucket_control_columns()` |
| `storage.buckets` | `protect_bucket_control_update_role` | AFTER UPDATE OF lifecycle_configuration,… | `storage.enforce_bucket_lifecycle_service_role('service_role')` |
| `storage.buckets` | `protect_buckets_delete` | BEFORE DELETE (statement) | `storage.protect_delete()` |
| `storage.buckets` | `wake_lifecycle_on_policy_write` | AFTER INSERT/UPDATE OF lifecycle_configuration_generation | `storage.wake_lifecycle_state()` |
| `storage.buckets` | `wake_lifecycle_on_versioning_enable` | AFTER UPDATE OF versioning_status | `storage.wake_lifecycle_state()` |
| `storage.objects` | `protect_objects_delete` | BEFORE DELETE (statement) | `storage.protect_delete()` |
| `storage.objects` | `update_objects_updated_at` | BEFORE UPDATE | `storage.update_updated_at_column()` |

Only **2 application-owned triggers** (`on_auth_user_created`, `trg_sync_rag_chunk_embedding_vec`); the rest are Storage/Realtime internals.

---

## 12. Views, Materialized Views, Sequences, Enums

### Views (3)
| View | Schema | Note |
|---|---|---|
| `pg_stat_statements` | `extensions` | extension view |
| `pg_stat_statements_info` | `extensions` | extension view |
| `decrypted_secrets` | `vault` | vault extension view — consumed by `get_my_vault_secret` |

### Materialized views
None.

### Sequences (`public`, 26)
`audit_journal_entries_id_seq`, `background_jobs_id_seq`, `commodity_inland_lcs_id_seq`, `companies_id_seq`, `courier_consignments_id_seq`, `creator_guilds_id_seq`, `factoring_offers_id_seq`, `inventory_items_id_seq`, `ivr_call_records_id_seq`, `llm_usage_id_seq`, `mfs_transactions_id_seq`, `mushak_63_challans_id_seq`, `nilkhet_orders_id_seq`, `parcels_id_seq`, `plagiarism_scans_id_seq`, `protected_action_audit_id_seq`, `saga_executions_id_seq`, `second_me_key_custody_id_seq`, `second_me_writing_profiles_id_seq`, `tool_usage_id_seq`, `twin_activity_log_id_seq`, `twin_pending_approvals_id_seq`, `twin_seeds_id_seq`, `twins_id_seq`, `user_subscriptions_id_seq`, `writing_autosave_id_seq`.
(Plus 1 in `auth`, 1 in `net`, 1 in `realtime`, 1 in `supabase_functions`.)

### Enums (`public`)
None. All categorical columns are free-text — see §7.5.

---

## 13. Migrations

`supabase_migrations.schema_migrations` (9 applied):

| Version | Name |
|---|---|
| 20261101000000 | `supabase_deeptech_schema` |
| 20261106000000 | `unified_deeptech_domains` |
| 20261107000000 | `supabase_auth_profiles_trigger` |
| 20261107010000 | `convex_insforge_to_supabase_migration` |
| 20261107020000 | `in_memory_engines_to_supabase` |
| 20261107030000 | `sync_missing_drizzle_tables_and_rls` |
| 20261107040000 | `deeptech_rls_pgvector_hnsw_realtime` |
| 20261107050000 | `ten_core_domains_complete_schema_and_seed` |
| 20261107060000 | `populate_all_70_tables_and_domain_rpcs` |

Framework migration trackers: `auth.schema_migrations` = 82, `storage.migrations` = 80.

**Observations:**
- Migration names confirm a **Convex → InsForge → Supabase** port, and that the current schema was largely produced by bulk "populate all 70 tables" migrations — this explains the blanket `USING(true)` policies and duplicate/legacy tables.
- All 9 application migrations share the same day (2026-11-07 cluster) — a single bulk backfill rather than incremental feature migrations.
- No migration hash/rollback metadata is visible in this table (name + version only).

---

## 14. Findings — Inconsistencies & Potential Issues

### CRITICAL

1. **`anon` can `TRUNCATE` every `public` table.** RLS does not apply to `TRUNCATE`, and all 70 tables grant `TRUNCATE` to `anon`/`authenticated`. Anyone with the public anon key (shipped in the browser) can wipe all application data.
2. **38 tables have blanket `USING(true) WITH CHECK(true)` ALL policies for `public`** → anonymous, unauthenticated full read/write/delete of PII and financial data (`author_payout_accounts` account numbers, `chat_*`, `ivr_call_records` phone numbers, `commodity_inland_lcs`, `factoring_offers`, `mushak_63_challans`, `courier_consignments`, …).
3. **`deduct_user_credits` is a `SECURITY DEFINER` RPC callable by `anon` with no caller check** → arbitrary credit manipulation for any `user_id`.
4. **Twins API secrets are openly readable/writable**: `twins` and `twin_profiles` (blanket-open) hold `api_key_hash`, `api_key_prefix`, `registration_token` → anonymous read of key material and anonymous overwrite (impersonation/hijack).

### HIGH

5. **Broad, inherited grants**: `anon`/`authenticated` receive `DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` on all 70 tables — RLS is the sole control, and it is missing/blanket on most.
6. **`DEFAULT PRIVILEGES` auto-expose future objects** to `anon`/`authenticated` (full DML + EXECUTE) for both `postgres` and `supabase_admin` grantors. Root cause of #1/#5; must be fixed or regressions recur on every migration.
7. `get_platform_domain_stats()` exposes platform-wide row counts to `anon`.

### MEDIUM

8. **Cross-tenant placeholder defaults**: `user_id DEFAULT 'usr_default'` (`companies`, `marketplace_agents`, `mfs_transactions`, `parcels`, `book_suite_manifests`), `'guest'` (`publishing_books`), `'system'` (`engine_kv_snapshots`), `company_id DEFAULT 'comp_verifiq'` (`opc_tasks`) — inserts that omit the owner can land under a shared identity.
9. **Duplicate/legacy table pairs** from the migration: `twins` ↔ `twin_profiles`; `twin_activity_log` ↔ `twin_activity_logs`; `twin_approvals` ↔ `twin_pending_approvals`; `semantic_memories` ↔ `semantic_memory_vectors`. Only one of each pair should be authoritative.
10. **Inconsistent embedding dimensions**: `document_embeddings.embedding = vector(1536)` vs `rag_chunks.embedding_vec = vector(384)`, and `rag_chunks.embedding jsonb` duplicates `embedding_vec vector`.
11. **`user_profiles.password_hash`** stores a credential hash in an app table alongside Supabase Auth (`auth.users.encrypted_password`) → duplicate/legacy auth path.
12. **Sensitive secrets in `public` schema**: `second_me_key_custody.sealed_key` (service_role-only, but should live in `vault`), `user_connectors.encrypted_credentials`.
13. **No `public` enums; only 4 CHECK constraints** across 70 tables → free-text `status`/`role`/`tier` columns are prone to drift.
14. **Only 13 FKs** — most ownership relations are unenforced text columns (no referential integrity, no cascade).
15. **Extensions `pg_net` and `vector` installed in `public`** instead of `extensions`.
16. **`realtime.messages` partitioned parent has RLS enabled but its 7 daily partitions do not**; verify RLS enforcement and a partition-retention policy.

### LOW / INFO

17. **`auth` schema RLS inconsistency**: some tables have RLS (`users`, `sessions`), others don't (`oauth_clients`, `scim_users`, `webauthn_credentials`, `custom_oauth_providers`) — framework-managed; verify against the hosted project's GoTrue version.
18. **`storage` tables have RLS enabled but no policies** (Supabase default; enforced via the Storage API/service role).
19. **Every table reports `reltuples = -1`** — `ANALYZE`/autovacuum has never run; the DB appears freshly migrated and essentially empty. Confirm statistics are collected once data lands.
20. **Role surface**: 16+ roles, several with `BYPASSRLS`/superuser (`supabase_admin`, `service_role`, `supabase_etl_admin`, `supabase_read_only_user`).
21. **`anon`/`authenticated`/`service_role` hold `USAGE` on framework schemas** (`auth`, `storage`, `realtime`, `extensions`, `graphql_public`, `net`) — Supabase-standard but widens blast radius.
22. **Multiple databases on one instance**: `langfuse` (11 MB) and `storage_vectors` co-located with the app DB — confirm isolation and backup coverage.

---

## 15. Recommended Remediation (severity-ordered)

1. **Revoke `TRUNCATE`, `TRIGGER`, `REFERENCES` from `anon` and `authenticated`** on all `public` tables; keep only `SELECT/INSERT/UPDATE/DELETE` where RLS governs and the app needs it.
2. **Alter default privileges** (`ALTER DEFAULT PRIVILEGES … REVOKE ALL ON TABLES/FUNCTIONS/SEQUENCES FROM anon, authenticated`) so future migrations stop re-exposing objects.
3. **Replace the 38 blanket `USING(true)` policies** with owner/tenant predicates (`user_id = auth.uid()`), or restrict to `authenticated` + service-role writes.
4. **Harden `deduct_user_credits`**: add an `auth.uid()`/role guard (or make it `service_role`-only) and revoke `EXECUTE` from `anon`/`PUBLIC`.
5. **Lock down `twins`/`twin_profiles`** and treat `api_key_hash`/`api_key_prefix`/`registration_token` as sensitive; consider `vault`/`service_role`-only access and rotate exposed tokens.
6. **Revoke `EXECUTE` from `anon`/`PUBLIC`** on all app `SECURITY DEFINER` functions (`get_platform_domain_stats`, `get_my_vault_secret`, `handle_new_supabase_user`).
7. Remove placeholder `user_id` defaults; make ownership columns `NOT NULL` and set from `auth.uid()`.
8. Drop or archive the duplicate/legacy table pairs; standardize on one embedding column/dimension.
9. Remove `user_profiles.password_hash`; rely solely on Supabase Auth.
10. Move sensitive secrets from `public` to `vault`; reconsider `pg_net`/`vector` schema placement.
11. Add `CHECK` constraints or enums for high-cardinality categorical columns; add FKs for ownership relations.
12. Run `ANALYZE` and confirm autovacuum/statistics once data is present.

---

*Report generated from read-only introspection of `supabase_db_shothik-web-mirror-v2` on 2026-12-03. Re-run against the hosted production project before remediation, as hosted grants/default-ACLs may differ from this local mirror.*
