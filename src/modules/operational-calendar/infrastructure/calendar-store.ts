import type { CalendarRepository, CalendarStore } from "@/src/modules/operational-calendar/domain/calendar-types";

declare global {
  var __okkhorOperationalCalendarStore: CalendarStore | undefined;
  var __okkhorMemoryOperationalCalendarRepository: CalendarRepository | undefined;
}

function createStore(): CalendarStore {
  return {
    events: [],
    actions: [],
  };
}

function createMemoryCalendarRepository(): CalendarRepository {
  return {
    async createEvent(event) {
      getOperationalCalendarStore().events.push(event);

      return event;
    },
    async listEvents() {
      return [...getOperationalCalendarStore().events].sort(
        (left, right) =>
          Date.parse(left.windowStart) - Date.parse(right.windowStart) || left.id.localeCompare(right.id),
      );
    },
    async countEvents() {
      return getOperationalCalendarStore().events.length;
    },
    async findEventById(id) {
      return getOperationalCalendarStore().events.find((event) => event.id === id);
    },
    async createAction(action) {
      getOperationalCalendarStore().actions.push(action);

      return action;
    },
    async listActionsByEvent(eventId) {
      return getOperationalCalendarStore()
        .actions.filter((action) => action.eventId === eventId)
        .sort(
          (left, right) =>
            Date.parse(left.createdAt) - Date.parse(right.createdAt) || left.id.localeCompare(right.id),
        );
    },
  };
}

export function getOperationalCalendarStore(): CalendarStore {
  if (!globalThis.__okkhorOperationalCalendarStore) {
    globalThis.__okkhorOperationalCalendarStore = createStore();
  }

  return globalThis.__okkhorOperationalCalendarStore;
}

export function getMemoryCalendarRepository(): CalendarRepository {
  if (!globalThis.__okkhorMemoryOperationalCalendarRepository) {
    globalThis.__okkhorMemoryOperationalCalendarRepository = createMemoryCalendarRepository();
  }

  return globalThis.__okkhorMemoryOperationalCalendarRepository;
}

export function resetOperationalCalendarStoreForTesting() {
  globalThis.__okkhorOperationalCalendarStore = createStore();
  globalThis.__okkhorMemoryOperationalCalendarRepository = createMemoryCalendarRepository();
}
