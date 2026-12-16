import type { MembershipPaymentStatus } from "@/src/modules/membership/domain/membership-types";
import type { SelectablePaymentProvider } from "@/src/modules/membership/domain/membership-schemas";

import type { AccountSectionKey } from "./account-sections";

/** The Hub sub-nav copy, resolved server-side (`ADR-002`) and passed in as plain strings. */
export type AccountNavLabels = {
  ariaLabel: string;
} & Record<AccountSectionKey, string>;

/** The shell account-menu copy, resolved server-side. */
export type AccountMenuLabels = {
  ariaLabel: string;
  signOut: string;
  signingOut: string;
  signOutFailed: string;
  retrySignOut: string;
} & Record<AccountSectionKey, string>;

/** The pre-resolved copy for the `/account/devices` island. */
export type AccountDeviceLabels = {
  title: string;
  lead: string;
  thisDevice: string;
  firstSeen: string;
  lastSeen: string;
  maskedIp: string;
  rename: string;
  renamePlaceholder: string;
  save: string;
  cancel: string;
  renamed: string;
  renameFailed: string;
  signOut: string;
  signOutAll: string;
  signOutAllHint: string;
  confirmSignOutAll: string;
  cancelSignOutAll: string;
  signedOut: string;
  signOutFailed: string;
  allSignedOut: string;
  gone: string;
  /** Device-type display names, keyed by device-type code. */
  typeNames: Record<"phone" | "tablet" | "computer" | "tv" | "other", string>;
};

/** The pre-resolved copy for the login-history list. */
export type AccountHistoryLabels = {
  title: string;
  empty: string;
  unknownDevice: string;
  outcomes: Record<"active" | "signed_out" | "revoked" | "expired", string>;
};

/** One login-history row, date pre-formatted. */
export type HistoryRowView = {
  id: string;
  date: string;
  deviceName: string;
  outcome: "active" | "signed_out" | "revoked" | "expired";
};

/** The billing terms the plan comparison can toggle between. */
export type PlanTermCode = "monthly" | "quarterly" | "annual";

/** A checkout method the plan page can offer; the same ids the checkout API accepts. */
export type PaymentMethodId = SelectablePaymentProvider;

/** The pre-resolved copy for the `/account/plan` island; every string comes from the catalog. */
export type AccountPlanLabels = {
  currentTier: string;
  none: string;
  renewsOn: string;
  usage: string;
  usageDevices: string;
  usageStreams: string;
  limitDevices: string;
  limitStreams: string;
  limitDownloads: string;
  limitQuality: string;
  limitDeviceTypes: string;
  compare: string;
  subscribe: string;
  starting: string;
  checkoutFailed: string;
  unreachable: string;
  /** The reassurance-first heading above the plan comparison. */
  reassureTitle: string;
  reassureCancel: string;
  reassureDevices: string;
  reassureSwitch: string;
  /** The single primary CTA that leads into the comparison grid. */
  choosePlan: string;
  continueFree: string;
  /** aria-label for the Monthly / Quarterly / Annual segmented control. */
  termAria: string;
  /** The ribbon on the recommended column. */
  mostPopular: string;
  /** Formats the active price, e.g. `"৳349 / Monthly"` ({price} and {term} placeholders). */
  priceTemplate: string;
  /** The heading of the payment-method step. */
  methodTitle: string;
  methodLead: string;
  /** aria-label for the payment-method radio group. */
  methodAria: string;
  /** The label above the plan the member is about to pay for. */
  methodPlanLabel: string;
  methodTotal: string;
  /** The primary CTA that leaves for the gateway. */
  methodContinue: string;
  /** The `Step {current} of {total}` marker on the funnel's checkout step. */
  checkoutStep: string;
  /** The checkout step's heading and lede. */
  checkoutTitle: string;
  checkoutLead: string;
  /** The legal consent paragraph; the box must be ticked before the CTA submits. */
  consent: string;
  /** The inline reason shown when the CTA is pressed without consent. */
  consentRequired: string;
  /** The checkout step's single primary CTA. */
  checkoutCta: string;
  /** The secondary CTA that returns to the comparison. */
  methodCancel: string;
  /** The alert shown when the member returns from a declined payment. */
  returnedFailed: string;
  /** The alert shown when the member leaves the gateway before paying. */
  returnedCancelled: string;
  /** The label that clears the return alert and drops the query string. */
  returnedDismiss: string;
  /** Method display names, keyed by provider id. */
  methodNames: Record<PaymentMethodId, string>;
  /** Short method blurbs, keyed by provider id. */
  methodHints: Record<PaymentMethodId, string>;
  /** Tier display names, keyed by tier code. */
  tierNames: Record<"mobile" | "standard" | "premium", string>;
  /** Billing-term display names, keyed by term code. */
  termNames: Record<PlanTermCode, string>;
  /** Device-type display names, keyed by device-type code. */
  deviceTypeNames: Record<"phone" | "tablet" | "computer" | "tv" | "other", string>;
};

/** One tier's fully-resolved comparison card — no policy objects cross into the client. */
export type TierCardView = {
  tier: "mobile" | "standard" | "premium";
  name: string;
  isCurrent: boolean;
  maxSignedInDevices: number;
  maxConcurrentStreams: number;
  maxDownloads: number;
  maxVideoHeight: number;
  /** Already mapped to display names via `deviceTypeNames`. */
  allowedDeviceTypes: string[];
  /** One entry per billing term, price pre-formatted; the toggle picks which is shown. */
  plans: { code: string; term: PlanTermCode; price: string }[];
};

/** The pre-resolved copy for the `/account/welcome` confirmation island. */
export type AccountWelcomeLabels = {
  eyebrow: string;
  title: string;
  lead: string;
  /** The heading of the transaction-confirmation block. */
  receiptTitle: string;
  receiptPlan: string;
  receiptAmount: string;
  receiptMethod: string;
  receiptTransaction: string;
  receiptDate: string;
  receiptStatus: string;
  /** The value shown for an active membership. */
  receiptActive: string;
  /** `"Renews {date}"` — the receipt's renewal line. */
  receiptRenews: string;
  /** The placeholder for a receipt field the gateway did not return. */
  receiptEmpty: string;
  /** The primary CTA back into the product. */
  start: string;
  /** The secondary CTA to the plan & billing tab. */
  plan: string;
  /** The footnote about the recorded transaction. */
  help: string;
  pendingTitle: string;
  pendingLead: string;
  failedTitle: string;
  failedLead: string;
  /** The CTA on the pending / failed states, back to the plan grid. */
  back: string;
};

/** The transaction-confirmation block, fully resolved for the client (no payment row crosses). */
export type AccountWelcomeReceipt = {
  planName: string;
  amount: string;
  method: string;
  transactionId: string;
  date: string;
  /** e.g. `"2027-03-04"`, or `null` when there is no active window. */
  renewsOn: string | null;
};

/** The `/account/welcome` state: the confirmed receipt, a provider check still in flight, or a decline. */
export type AccountWelcomeView = {
  state: "success" | "pending" | "failed";
  /** Present only in the `success` state. */
  receipt: AccountWelcomeReceipt | null;
};

/** The pre-resolved copy for the `/account/membership` screen. */
export type AccountMembershipLabels = {
  /** "Plan details" — the heading of the plan card. */
  planTitle: string;
  /** The link that opens the plan & billing surface to change the plan. */
  changePlan: string;
  /** Shown inside the plan card when the member has no plan. */
  noPlan: string;
  /** The CTA shown instead of "change plan" when there is no plan. */
  choosePlan: string;
  /** "Payment info" — the heading of the payment card. */
  paymentTitle: string;
  nextPaymentLabel: string;
  /** `"{amount} on {date}"` — the next-charge line. */
  nextPayment: string;
  /** Shown when there is no upcoming charge (no active window). */
  noUpcomingCharge: string;
  methodLabel: string;
  /** The link to the plan & billing surface, where a new payment starts. */
  manageMethod: string;
  /** Shown when no confirmed payment is on file. */
  noMethod: string;
  historyTitle: string;
  historyEmpty: string;
  /** Payment-status display names, keyed by status code. */
  statusNames: Record<MembershipPaymentStatus, string>;
  // Cancel / resume ("Cancel Membership", `subscription-payment-flow.md`).
  /** The button that opens the cancel confirmation. */
  cancel: string;
  /** The confirmation body; carries the `{date}` the member keeps access through. */
  cancelHint: string;
  /** The confirmation's primary button. */
  cancelConfirm: string;
  /** The confirmation's secondary button that backs out. */
  cancelKeep: string;
  /** The note shown once a cancellation is pending; carries the `{date}` access ends. */
  cancelledUntil: string;
  /** The button that clears a pending cancellation. */
  resume: string;
  /** The confirmation that a pending cancellation was cleared. */
  resumed: string;
  /** The error shown when the cancel / resume request fails. */
  cancelFailed: string;
  // History depth.
  /** Reveals the next page of the loaded payment history. */
  loadMore: string;
  /** Shown when the next page of history fails to load. */
  historyFailed: string;
  /** Expands one history row into its receipt. */
  detailShow: string;
  /** Collapses one history row's receipt. */
  detailHide: string;
  /** The heading of a history row's receipt. */
  detailTitle: string;
  detailTransaction: string;
  detailReference: string;
  detailPaidOn: string;
  detailTerm: string;
  /** The label above a receipt's covered window — Netflix's Billing Details column. */
  detailServicePeriod: string;
  /** `"{days} days"` — the value beside `detailTerm`. */
  detailDays: string;
  detailRefundedOn: string;
  detailRefundReference: string;
  /** The placeholder for a receipt field the gateway did not return. */
  detailEmpty: string;
};

/** One history row's receipt, fully resolved (`null` when the gateway did not return the field). */
export type AccountMembershipHistoryDetail = {
  /** The gateway's own transaction id (`gatewayTrxId`), or the provider reference as a fallback. */
  transactionId: string | null;
  /** The provider-side order reference. */
  reference: string | null;
  /** e.g. `"2026-03-04"`. */
  paidOn: string | null;
  /** e.g. `"90 days"`. */
  term: string | null;
  /** e.g. `"2026-03-04 → 2026-06-02"` — the window the payment covers, or `null` when none. */
  servicePeriod: string | null;
  refundedOn: string | null;
  refundReference: string | null;
};

/** The keyset cursor of the last loaded history row, so "Load more" resumes strictly after it. */
export type AccountMembershipHistoryCursor = { createdAt: string; id: string };

/** One payment-history row, fully resolved for the client (no payment row crosses). */
export type AccountMembershipHistoryRow = {
  id: string;
  /** e.g. `"2026-03-04"`. */
  date: string;
  planName: string;
  amount: string;
  method: string;
  status: MembershipPaymentStatus;
  statusLabel: string;
  detail: AccountMembershipHistoryDetail;
};

/** The `/account/membership` view: the current plan, the payment standing, and the history list. */
export type AccountMembershipView = {
  hasPlan: boolean;
  /** e.g. `"Standard · Quarterly"`, or `null` when the member has no plan. */
  planName: string | null;
  /** The tier's entitlements, as label/value rows; empty when there is no plan. */
  entitlementRows: { label: string; value: string }[];
  /** e.g. `"৳939 on 2026-06-02"`, or the "no upcoming charge" copy when the window is not active. */
  nextPayment: string;
  /** The display name of the method on the latest confirmed payment, or `null` when there is none. */
  methodName: string | null;
  /** Whether a cancellation is pending for the end of the current window. */
  cancelAtPeriodEnd: boolean;
  /** The current window's end date (`"2026-06-02"`), or `null` when there is no active window. */
  expiresOn: string | null;
  history: AccountMembershipHistoryRow[];
};

/** The pre-resolved copy for the `/account/overview` screen. */
export type AccountOverviewLabels = {
  /** "Membership details" — the heading of the plan card. */
  membershipTitle: string;
  /** "Quick links" — the heading of the shortcut list. */
  quickLinksTitle: string;
  /** The plan card's CTA. */
  changePlan: string;
};

/** One quick-link row: its localized label and its destination. */
export type AccountOverviewLink = {
  label: string;
  href: string;
};

/**
 * The `/account/overview` view (Netflix's Account landing, adapted): the member's plan name, the
 * one-line membership standing, and the shortcut list — all as client-safe strings.
 */
export type AccountOverviewView = {
  /** The current plan's display name, or `null` when the member has no plan. */
  planName: string | null;
  /** `"{amount} on {date}"` when a charge is due, else the no-charge line. */
  membershipLine: string;
  quickLinks: AccountOverviewLink[];
};

/** The pre-resolved copy for the hub-wide cancellation banner. */
export type AccountCancelBannerLabels = {
  /** The notice body; carries the `{date}` access ends (`account.membership.cancelledUntil`). */
  message: string;
  /** The button that clears the pending cancellation. */
  resume: string;
  /** The notice shown when the resume request fails. */
  resumeFailed: string;
};
