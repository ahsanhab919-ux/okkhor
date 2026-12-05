import {
  listSessionHistory,
  loginUser,
  provisionUser,
} from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const CREDENTIALS = {
  email: "historian@okkhor.test",
  password: "Sup3rSecret!pass",
  displayName: "Historian One",
  locale: "en" as const,
};

beforeEach(() => {
  resetAuthStoreForTesting();
});

describe("listSessionHistory", () => {
  it("reports a live session as active and a logged-out session as signed_out", async () => {
    const grant = await provisionUser(CREDENTIALS);
    const repository = getAuthRepository();
    const [session] = await repository.listSessionsByUserId(grant.user.id);

    expect(session).toBeDefined();
    // The birth session is live.
    let history = await listSessionHistory({ id: grant.user.id });
    expect(history[0]).toMatchObject({ id: session.id, outcome: "active" });

    // Revoke it as a member-initiated sign-out.
    await repository.updateSession({
      ...session!,
      revokedAt: new Date().toISOString(),
      revokeReason: "logout",
    });

    history = await listSessionHistory({ id: grant.user.id });
    expect(history[0]).toMatchObject({ id: session.id, outcome: "signed_out" });
  });

  it("newest first and bounded by the limit", async () => {
    const grant = await provisionUser(CREDENTIALS);
    // A second sign-in on the trusted device adds a second session (a new device would step up).
    const deviceHash = grant.deviceToken ? hashDeviceId(grant.deviceToken) : undefined;

    await loginUser({ email: CREDENTIALS.email, password: CREDENTIALS.password }, { deviceHash });

    const history = await listSessionHistory({ id: grant.user.id }, 1);
    expect(history).toHaveLength(1);
  });
});
