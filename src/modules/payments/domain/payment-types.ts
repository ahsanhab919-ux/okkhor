import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";

/**
 * The revenue streams the Stitch "Payments & Revenue" screen groups income by, as a closed set
 * (`payments-slice.md` §5). Every entry is an inflow, so its amount is always positive; payouts to
 * scholars are a separate concern and are out of scope for this slice.
 */
export const REVENUE_SOURCES = ["subscription", "episode", "sponsorship", "licensing"] as const;

export type RevenueSource = (typeof REVENUE_SOURCES)[number];

/**
 * A revenue entry's lifecycle. An administrator records an entry as `pending`, then marks it
 * `settled` once the funds have cleared (`payments-slice.md` §5).
 */
export const REVENUE_STATUSES = ["pending", "settled"] as const;

export type RevenueStatus = (typeof REVENUE_STATUSES)[number];

/**
 * One revenue entry in the ledger: a labelled inflow from one source, recorded in whole taka. Its
 * identity is a surrogate `id`; `recordedBy` records which administrator booked it
 * (`payments-slice.md` §5).
 */
export type RevenueEntry = {
  id: string;
  label: string;
  source: RevenueSource;
  /** The inflow amount in whole BDT taka; always a positive integer. */
  amount: number;
  status: RevenueStatus;
  recordedBy: string;
  recordedAt: string;
  updatedAt: string;
  /**
   * The scholar whose channel earned this entry, when the administrator attributes it. Absent for
   * unattributed platform revenue. This is how a scholar's "channel income" is resolved for their
   * creator-scoped Analytics and Wallet.
   */
  attributedScholarId?: string;
};

/**
 * The acting user, passed into payment use cases as plain data. `claims` is the authorization
 * source for every predicate in this module; `roles` is retained until Task 17 retires it.
 */
export type PaymentActor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};

/** The record-entry payload as received. */
export type RecordRevenueInput = {
  label: string;
  source: RevenueSource;
  amount: number;
  /** Optionally attributes the entry to a scholar's channel. */
  attributedScholarId?: string;
};

/** The settlement payload as received, naming the entry to advance. */
export type SettleRevenueInput = {
  id: string;
  status: RevenueStatus;
};

/**
 * A revenue status with the summed inflow held under it (audit D7). Produced by a
 * `SUM(amount) … GROUP BY status`, so the ledger's totals never depend on materialising the rows.
 */
export type RevenueStatusTotal = {
  status: RevenueStatus;
  /** The summed amounts in whole BDT taka. */
  total: number;
  /** How many entries hold this status. */
  count: number;
};

export type RevenueRepository = {
  /** Persists an entry. Returns the stored record. */
  createEntry(entry: RevenueEntry): Promise<RevenueEntry>;
  /** Lists every entry, newest first. */
  listEntries(): Promise<RevenueEntry[]>;
  /** Lists the entries attributed to one scholar, newest first. The creator-scoped earnings read. */
  listEntriesByScholar(scholarId: string): Promise<RevenueEntry[]>;
  /**
   * The summed inflow and entry count per status — a `SUM(amount), COUNT(*) … GROUP BY status`.
   * Scoped to one scholar when `scholarId` is given. The console's revenue totals come from this
   * rather than adding up the (bounded) ledger in memory (audit D7).
   */
  sumEntriesByStatus(scholarId?: string): Promise<RevenueStatusTotal[]>;
  /** Advances an entry's status. Returns the stored record, or `undefined` when no such entry exists. */
  updateEntryStatus(id: string, status: RevenueStatus, updatedAt: string): Promise<RevenueEntry | undefined>;
};

export type RevenueStore = {
  entries: RevenueEntry[];
};
