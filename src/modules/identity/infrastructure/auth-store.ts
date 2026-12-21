import type {
  AdminAuditRecord,
  AuthRepository,
  AuthSessionRecord,
  AuthStore,
  RecoveryCodeRecord,
  TotpCredentialRecord,
  UserRecord,
  VerificationCodeRecord,
} from "@/src/modules/identity/domain/auth-types";

declare global {
  var __okkhorAuthStore: AuthStore | undefined;
}

function createStore(): AuthStore {
  return {
    usersById: new Map(),
    usersByEmail: new Map(),
    usersByPhone: new Map(),
    sessionsById: new Map(),
    verificationCodeById: new Map(),
    devicesById: new Map(),
    totpCredentialsByUserId: new Map(),
    recoveryCodesByUserId: new Map(),
    adminAudit: [],
  };
}

function clearUserIndexes(store: AuthStore, userId: string) {
  for (const [email, id] of store.usersByEmail) {
    if (id === userId) {
      store.usersByEmail.delete(email);
    }
  }

  for (const [phone, id] of store.usersByPhone) {
    if (id === userId) {
      store.usersByPhone.delete(phone);
    }
  }
}

function createMemoryAuthRepository(): AuthRepository {
  return {
    async getUserById(id) {
      return getAuthStore().usersById.get(id);
    },
    async getUserByEmail(email, accountKind) {
      const store = getAuthStore();
      const lower = email.toLowerCase();
      if (accountKind) {
        return Array.from(store.usersById.values()).find(
          (user) => user.email.toLowerCase() === lower && user.accountKind === accountKind,
        );
      }
      // Case-insensitive lookup: emails are stored lowercased, and the lookup normalizes too, so a
      // case variation resolves to the same account.
      const userId = store.usersByEmail.get(lower);

      return userId ? store.usersById.get(userId) : undefined;
    },
    async getUserByPhone(phoneNumber, accountKind) {
      const store = getAuthStore();
      if (accountKind) {
        return Array.from(store.usersById.values()).find(
          (user) => user.phoneNumber === phoneNumber && user.accountKind === accountKind,
        );
      }
      const userId = store.usersByPhone.get(phoneNumber);

      return userId ? store.usersById.get(userId) : undefined;
    },
    async listProfilesByIds(ids) {
      const store = getAuthStore();

      return ids
        .map((id) => store.usersById.get(id))
        .filter((user): user is UserRecord => user !== undefined)
        .map((user) => ({ id: user.id, displayName: user.displayName }));
    },
    async listUsersPage({ limit, offset }) {
      // The same ordering the Postgres repository uses, including the `id` tiebreaker, so a paged
      // reader behaves identically in memory mode.
      return Array.from(getAuthStore().usersById.values())
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
        .slice(offset, offset + limit);
    },
    async listUsersByRole(role, options) {
      const limit = Math.min(Math.max(options?.limit ?? 100, 1), 200);
      return Array.from(getAuthStore().usersById.values())
        .filter((user) => user.roles.includes(role))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    },
    async countUsersByRole(role) {
      return Array.from(getAuthStore().usersById.values()).filter((user) => user.roles.includes(role))
        .length;
    },
    async createUser(user) {
      const store = getAuthStore();
      store.usersById.set(user.id, user);
      store.usersByEmail.set(user.email.toLowerCase(), user.id);

      if (user.phoneNumber) {
        store.usersByPhone.set(user.phoneNumber, user.id);
      }
    },
    async updateUser(user) {
      const store = getAuthStore();
      store.usersById.set(user.id, user);
      clearUserIndexes(store, user.id);
      store.usersByEmail.set(user.email.toLowerCase(), user.id);

      if (user.phoneNumber) {
        store.usersByPhone.set(user.phoneNumber, user.id);
      }
    },
    async touchUserLastLogin(userId, timestamp) {
      const user = getAuthStore().usersById.get(userId);
      if (!user || user.deactivatedAt) {
        return false;
      }
      user.lastLoginAt = timestamp;
      user.updatedAt = timestamp;
      return true;
    },
    async getSessionById(id) {
      const session = getAuthStore().sessionsById.get(id);

      return session ? { ...session } : undefined;
    },
    async createSession(session) {
      getAuthStore().sessionsById.set(session.id, session);
    },
    async updateSession(session) {
      getAuthStore().sessionsById.set(session.id, session);
    },
    rotateSession: async (record) => {
      const current = getAuthStore().sessionsById.get(record.id);

      if (!current || current.rotatedAt || current.revokedAt) {
        return false;
      }

      current.rotatedAt = record.rotatedAt;
      current.lastSeenAt = record.lastSeenAt;
      return true;
    },
    revokeSessionsByFamilyId: async (familyId, reason) => {
      const now = new Date().toISOString();

      for (const record of getAuthStore().sessionsById.values()) {
        if (record.familyId === familyId && !record.revokedAt) {
          record.revokedAt = now;
          record.revokeReason = reason;
        }
      }
    },
    revokeAllSessionsByUserId: async (userId, revokedAt, reason) => {
      for (const record of getAuthStore().sessionsById.values()) {
        if (record.userId === userId && !record.revokedAt) {
          record.revokedAt = revokedAt;
          record.revokeReason = reason;
        }
      }
    },
    getDeviceByUserAndHash: async (userId, deviceHash) =>
      Array.from(getAuthStore().devicesById.values()).find(
        (device) => device.userId === userId && device.deviceHash === deviceHash,
      ),
    getDeviceById: async (id) => getAuthStore().devicesById.get(id),
    listDevicesByUserId: async (userId) =>
      Array.from(getAuthStore().devicesById.values())
        .filter((device) => device.userId === userId)
        .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt)),
    createDevice: async (record) => {
      getAuthStore().devicesById.set(record.id, { ...record });
    },
    createDeviceWithinLimit: async (record, limit) => {
      const store = getAuthStore();
      // No `await` between the count and the insert, so the check-and-store is atomic the way the
      // postgres transaction is — two concurrent sign-ins cannot both pass the cap (device-limit race).
      if (limit !== undefined) {
        const count = Array.from(store.devicesById.values()).filter(
          (device) => device.userId === record.userId,
        ).length;

        if (count >= limit) {
          return false;
        }
      }

      store.devicesById.set(record.id, { ...record });
      return true;
    },
    setDeviceName: async (id, name) => {
      const device = getAuthStore().devicesById.get(id);

      if (device) {
        device.deviceName = name;
      }
    },
    touchDevice: async (id, lastSeenAt) => {
      const device = getAuthStore().devicesById.get(id);

      if (device) {
        device.lastSeenAt = lastSeenAt;
      }
    },
    deleteDevice: async (id) => {
      getAuthStore().devicesById.delete(id);
    },
    deleteDevicesByUserId: async (userId, exceptDeviceId) => {
      const store = getAuthStore();
      for (const [id, device] of store.devicesById.entries()) {
        if (device.userId === userId && id !== exceptDeviceId) {
          store.devicesById.delete(id);
        }
      }
    },
    async listSessionsByUserId(userId) {
      return Array.from(getAuthStore().sessionsById.values()).filter((session) => session.userId === userId);
    },
    async createVerificationCode(record) {
      getAuthStore().verificationCodeById.set(record.id, record);
    },
    async getLatestVerificationCode(userId, purpose) {
      const matches = Array.from(getAuthStore().verificationCodeById.values())
        .filter((record) => record.userId === userId && record.purpose === purpose)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      return matches[0];
    },
    async getVerificationCodeByHash(codeHash, purpose) {
      return Array.from(getAuthStore().verificationCodeById.values()).find(
        (record) => record.codeHash === codeHash && record.purpose === purpose,
      );
    },
    async updateVerificationCode(record) {
      getAuthStore().verificationCodeById.set(record.id, record);
    },
    async applyPasswordReset(commit) {
      // No `await` between the reads and writes below, so the memory store applies the reset
      // atomically the way the postgres transaction does (`WP-C confirmPasswordReset`).
      const store = getAuthStore();
      const user = store.usersById.get(commit.userId);

      if (user) {
        user.passwordHash = commit.passwordHash;
        user.passwordUpdatedAt = commit.passwordUpdatedAt;
        user.emailVerifiedAt = user.emailVerifiedAt ?? commit.passwordUpdatedAt;
        user.mustChangePassword = false;
        user.updatedAt = commit.passwordUpdatedAt;
      }

      const code = store.verificationCodeById.get(commit.resetCodeId);

      if (code && !code.usedAt) {
        code.usedAt = commit.resetCodeUsedAt;
      }

      for (const session of store.sessionsById.values()) {
        if (session.userId === commit.userId && !session.revokedAt) {
          session.revokedAt = commit.resetCodeUsedAt;
          session.revokeReason = commit.revokeReason;
        }
      }

      for (const [id, device] of store.devicesById.entries()) {
        if (device.userId === commit.userId) {
          store.devicesById.delete(id);
        }
      }
    },
    async getTotpCredential(userId) {
      const credential = getAuthStore().totpCredentialsByUserId.get(userId);

      return credential ? { ...credential } : undefined;
    },
    async upsertTotpCredential(record) {
      getAuthStore().totpCredentialsByUserId.set(record.userId, { ...record });
    },
    async initializeTotpCredential(record) {
      const store = getAuthStore();

      // Mirrors the Postgres `ON CONFLICT DO NOTHING`: an existing pending or confirmed credential is
      // left untouched and the caller is told so by the `false` return.
      if (store.totpCredentialsByUserId.has(record.userId)) {
        return false;
      }

      store.totpCredentialsByUserId.set(record.userId, { ...record });

      return true;
    },
    async claimTotpEnrollment(userId, step, confirmedAt) {
      const store = getAuthStore();
      const credential = store.totpCredentialsByUserId.get(userId);

      // Mirrors the Postgres conditional update: only one caller can flip a pending credential to
      // confirmed, so the loser is refused rather than allowed to mint a second session.
      if (!credential || credential.confirmedAt) {
        return false;
      }

      store.totpCredentialsByUserId.set(userId, {
        ...credential,
        confirmedAt,
        lastUsedStep: step,
        updatedAt: confirmedAt,
      });

      return true;
    },
    async consumeTotpStep(userId, step, updatedAt) {
      const store = getAuthStore();
      const credential = store.totpCredentialsByUserId.get(userId);

      // Mirrors the Postgres compare-and-set: only a strictly newer step advances the guard, so a
      // replay (step <= lastUsedStep) and a lost concurrent race both return false.
      if (!credential || (credential.lastUsedStep !== undefined && credential.lastUsedStep >= step)) {
        return false;
      }

      store.totpCredentialsByUserId.set(userId, { ...credential, lastUsedStep: step, updatedAt });

      return true;
    },
    async getRecoveryCodesByUserId(userId) {
      return [...(getAuthStore().recoveryCodesByUserId.get(userId) ?? [])];
    },
    async createRecoveryCodes(records) {
      const store = getAuthStore();

      for (const record of records) {
        const existing = store.recoveryCodesByUserId.get(record.userId) ?? [];
        existing.push({ ...record });
        store.recoveryCodesByUserId.set(record.userId, existing);
      }
    },
    async consumeRecoveryCode(id, usedAt) {
      for (const codes of getAuthStore().recoveryCodesByUserId.values()) {
        const match = codes.find((code) => code.id === id && !code.usedAt);

        if (match) {
          match.usedAt = usedAt;
          return true;
        }
      }

      return false;
    },
    async deleteRecoveryCodesByUserId(userId) {
      getAuthStore().recoveryCodesByUserId.delete(userId);
    },
    async createAdminAudit(record) {
      getAuthStore().adminAudit.push({ ...record });
    },
    async listAdminAudit(options) {
      const limit = Math.min(Math.max(options?.limit ?? 100, 1), 500);

      return getAuthStore()
        .adminAudit.filter((record) => (options?.userId ? record.userId === options.userId : true))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit)
        .map((record) => ({ ...record }));
    },
  };
}

declare global {
  var __okkhorMemoryAuthRepository: AuthRepository | undefined;
}

export function getAuthStore(): AuthStore {
  if (!globalThis.__okkhorAuthStore) {
    globalThis.__okkhorAuthStore = createStore();
  }

  return globalThis.__okkhorAuthStore;
}

export function getMemoryAuthRepository(): AuthRepository {
  if (!globalThis.__okkhorMemoryAuthRepository) {
    globalThis.__okkhorMemoryAuthRepository = createMemoryAuthRepository();
  }

  return globalThis.__okkhorMemoryAuthRepository;
}

export function resetAuthStoreForTesting() {
  globalThis.__okkhorAuthStore = createStore();
  globalThis.__okkhorMemoryAuthRepository = createMemoryAuthRepository();
}
