import { describe, expect, it } from "vitest";

import { canReadContentAudit } from "@/src/modules/audit/domain/audit-authorization";
import {
  canManageCommunity,
  canModerateCommunity,
} from "@/src/modules/community/domain/community-authorization";
import { canManageCommunications } from "@/src/modules/communications/domain/announcement-authorization";
import { canCurate } from "@/src/modules/curriculum/domain/curriculum-authorization";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import { isStaff } from "@/src/modules/identity/domain/staff-authorization";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";
import { canManageCalendar } from "@/src/modules/operational-calendar/domain/calendar-authorization";
import { canManagePayments } from "@/src/modules/payments/domain/payment-authorization";
import {
  canManagePayouts,
  canRequestPayout,
} from "@/src/modules/payouts/domain/payout-authorization";
import {
  canHostSession,
  canManageSessions,
} from "@/src/modules/sessions/domain/session-authorization";
import { canReview } from "@/src/modules/verification/domain/verification-authorization";
import { canManageVideo } from "@/src/modules/video/domain/video-authorization";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

/** A staff principal holding exactly one scope — the shape an admin actually gets. */
function scoped(sub: string, scope: StaffScope): AccessClaims {
  return staffClaims(sub, "admin", [scope]);
}

const owner = staffClaims("u-owner", "owner", []);
const scholar = memberClaims("u-scholar", ["scholar"]);
const learner = memberClaims("u-learner", ["learner"]);

describe("each predicate answers only to its own scope (spec §6.1)", () => {
  it("maps finance to the revenue ledger and the payout queue", () => {
    expect(canManagePayments(scoped("u-fin", "finance"))).toBe(true);
    expect(canManagePayments(owner)).toBe(true);
    expect(canManagePayments(scoped("u-mod", "moderation"))).toBe(false);
    expect(canManagePayments(scholar)).toBe(false);

    expect(canManagePayouts(scoped("u-fin", "finance"))).toBe(true);
    expect(canManagePayouts(owner)).toBe(true);
    // Adjudicating the queue is not the same grant as managing the ledger's siblings.
    expect(canManagePayouts(scoped("u-tasks", "task-manager"))).toBe(false);
  });

  it("lets a member scholar request a payout, and a finance holder on their behalf", () => {
    expect(canRequestPayout(scholar)).toBe(true);
    expect(canRequestPayout(scoped("u-fin", "finance"))).toBe(true);
    expect(canRequestPayout(learner)).toBe(false);
    expect(canRequestPayout(owner)).toBe(true);
  });

  it("maps the six single-area scopes", () => {
    expect(canReview(scoped("u-v", "scholar-review"))).toBe(true);
    expect(canReview(scoped("u-v", "content-review"))).toBe(false);
    expect(canReview(owner)).toBe(true);

    expect(canManageCommunications(scoped("u-c", "communications"))).toBe(true);
    expect(canManageCommunications(scoped("u-c", "finance"))).toBe(false);

    // A video production is media, so the video studio answers to media-manager (Task 12's nav map).
    expect(canManageVideo(scoped("u-vid", "media-manager"))).toBe(true);
    expect(canManageVideo(scoped("u-vid", "communications"))).toBe(false);

    expect(canManageCalendar(scoped("u-cal", "task-manager"))).toBe(true);
    expect(canManageCalendar(scoped("u-cal", "settings-admin"))).toBe(false);

    expect(canReadContentAudit(scoped("u-au", "audit-viewer"))).toBe(true);
    expect(canReadContentAudit(scoped("u-au", "analytics-viewer"))).toBe(false);

    expect(canCurate(scoped("u-cur", "curriculum-editor"))).toBe(true);
    expect(canCurate(scoped("u-cur", "content-review"))).toBe(false);
  });
});

describe("the community split — reading is not removing (spec §6.1)", () => {
  it("reads as a community-manager and moderates as a moderator", () => {
    expect(canManageCommunity(scoped("u-cm", "community-manager"))).toBe(true);
    expect(canManageCommunity(scoped("u-mod", "moderation"))).toBe(false);

    expect(canModerateCommunity(scoped("u-mod", "moderation"))).toBe(true);
    // §6.1: community-manager carries "no takedown authority".
    expect(canModerateCommunity(scoped("u-cm", "community-manager"))).toBe(false);

    expect(canManageCommunity(owner)).toBe(true);
    expect(canModerateCommunity(owner)).toBe(true);
  });
});

describe("the sessions module follows D5", () => {
  it("hosts only as a member scholar, and oversees as a community-manager", () => {
    expect(canHostSession(scholar)).toBe(true);
    expect(canHostSession(learner)).toBe(false);
    // Staff are never hosts (D5), exactly as they are never authors.
    expect(canHostSession(owner)).toBe(false);
    expect(canHostSession(scoped("u-cm", "community-manager"))).toBe(false);

    expect(canManageSessions(scoped("u-cm", "community-manager"))).toBe(true);
    expect(canManageSessions(owner)).toBe(true);
    expect(canManageSessions(scholar)).toBe(false);
  });
});

describe("no converted predicate answers to the member audience (spec §7's additive window)", () => {
  const predicates: readonly [string, (claims: AccessClaims) => boolean][] = [
    ["canManagePayments", canManagePayments],
    ["canManagePayouts", canManagePayouts],
    ["canReview", canReview],
    ["canManageCommunications", canManageCommunications],
    ["canManageVideo", canManageVideo],
    ["canManageCalendar", canManageCalendar],
    ["canReadContentAudit", canReadContentAudit],
    ["canManageCommunity", canManageCommunity],
    ["canModerateCommunity", canModerateCommunity],
    ["canCurate", canCurate],
    ["canManageSessions", canManageSessions],
  ];

  for (const [name, predicate] of predicates) {
    it(`${name} refuses a member whose roles still read "admin"`, () => {
      // During the additive deploy window a member token minted by the old build still carries
      // `roles: ["admin"]`. The audience is what decides, and it says member (spec §7, §6.5).
      const legacy = {
        sub: "u-legacy",
        sessionId: "s-legacy",
        emailVerified: true,
        aud: "member",
        roles: ["scholar", "admin", "super_admin"],
        type: "access",
      } as unknown as AccessClaims;

      expect(predicate(legacy)).toBe(false);
      expect(isStaff(legacy)).toBe(false);
    });
  }
});
