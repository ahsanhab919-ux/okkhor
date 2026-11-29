import type { UserRole } from "@/src/modules/identity/domain/auth-types";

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
};

/**
 * The acting administrator, passed into payment use cases as plain data. The module treats it as an
 * opaque actor; the app layer resolves it from the identity module.
 */
export type PaymentActor = {
  id: string;
  roles: UserRole[];
};

/** The record-entry payload as received. */
export type RecordRevenueInput = {
  label: string;
  source: RevenueSource;
  amount: number;
};

/** The settlement payload as received, naming the entry to advance. */
export type SettleRevenueInput = {
  id: string;
  status: RevenueStatus;
};

export type RevenueRepository = {
  /** Persists an entry. Returns the stored record. */
  createEntry(entry: RevenueEntry): Promise<RevenueEntry>;
  /** Lists every entry, newest first. */
  listEntries(): Promise<RevenueEntry[]>;
  /** Advances an entry's status. Returns the stored record, or `undefined` when no such entry exists. */
  updateEntryStatus(id: string, status: RevenueStatus, updatedAt: string): Promise<RevenueEntry | undefined>;
};

export type RevenueStore = {
  entries: RevenueEntry[];
};
