import type { MemberPreferences, SettingsRepository, SettingsStore } from "@/src/modules/settings/domain/settings-types";

declare global {
  var __okkhorSettingsStore: SettingsStore | undefined;
  var __okkhorMemorySettingsRepository: SettingsRepository | undefined;
}

function createStore(): SettingsStore {
  return {
    preferences: new Map(),
  };
}

function createMemorySettingsRepository(): SettingsRepository {
  return {
    async getPreferences(userId) {
      return getSettingsStore().preferences.get(userId);
    },
    async upsertPreferences(preferences) {
      getSettingsStore().preferences.set(preferences.userId, preferences);

      return preferences;
    },
    async listWeeklyRoundupRecipients() {
      return Array.from(getSettingsStore().preferences.values())
        .filter((preferences) => preferences.weeklyRoundups)
        .map((preferences) => ({ userId: preferences.userId, emailDispatch: preferences.emailDispatch }));
    },
  };
}

export function getSettingsStore(): SettingsStore {
  if (!globalThis.__okkhorSettingsStore) {
    globalThis.__okkhorSettingsStore = createStore();
  }

  return globalThis.__okkhorSettingsStore;
}

export function getMemorySettingsRepository(): SettingsRepository {
  if (!globalThis.__okkhorMemorySettingsRepository) {
    globalThis.__okkhorMemorySettingsRepository = createMemorySettingsRepository();
  }

  return globalThis.__okkhorMemorySettingsRepository;
}

export function resetSettingsStoreForTesting() {
  globalThis.__okkhorSettingsStore = createStore();
  globalThis.__okkhorMemorySettingsRepository = createMemorySettingsRepository();
}
