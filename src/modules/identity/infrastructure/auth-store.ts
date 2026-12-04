import type {
  AuthRepository,
  AuthSessionRecord,
  AuthStore,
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
    async getUserByEmail(email) {
      const store = getAuthStore();
      const userId = store.usersByEmail.get(email);

      return userId ? store.usersById.get(userId) : undefined;
    },
    async getUserByPhone(phoneNumber) {
      const store = getAuthStore();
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
    async listUsers() {
      return Array.from(getAuthStore().usersById.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    },
    async listUsersByRole(role, options) {
      const limit = Math.min(Math.max(options?.limit ?? 100, 1), 200);
      return Array.from(getAuthStore().usersById.values())
        .filter((user) => user.roles.includes(role))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    },
    async createUser(user) {
      const store = getAuthStore();
      store.usersById.set(user.id, user);
      store.usersByEmail.set(user.email, user.id);

      if (user.phoneNumber) {
        store.usersByPhone.set(user.phoneNumber, user.id);
      }
    },
    async updateUser(user) {
      const store = getAuthStore();
      store.usersById.set(user.id, user);
      clearUserIndexes(store, user.id);
      store.usersByEmail.set(user.email, user.id);

      if (user.phoneNumber) {
        store.usersByPhone.set(user.phoneNumber, user.id);
      }
    },
    async getSessionById(id) {
      return getAuthStore().sessionsById.get(id);
    },
    async createSession(session) {
      getAuthStore().sessionsById.set(session.id, session);
    },
    async updateSession(session) {
      getAuthStore().sessionsById.set(session.id, session);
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
