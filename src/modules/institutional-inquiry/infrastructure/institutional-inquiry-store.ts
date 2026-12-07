import type {
  InstitutionalInquiryRepository,
  InstitutionalInquiryStore,
} from "@/src/modules/institutional-inquiry/domain/institutional-inquiry-types";

declare global {
  var __okkhorInstitutionalInquiryStore: InstitutionalInquiryStore | undefined;
  var __okkhorMemoryInstitutionalInquiryRepository: InstitutionalInquiryRepository | undefined;
}

function createStore(): InstitutionalInquiryStore {
  return {
    inquiries: [],
  };
}

function createMemoryInstitutionalInquiryRepository(): InstitutionalInquiryRepository {
  return {
    async createInquiry(inquiry) {
      getInstitutionalInquiryStore().inquiries.push(inquiry);

      return inquiry;
    },
  };
}

export function getInstitutionalInquiryStore(): InstitutionalInquiryStore {
  if (!globalThis.__okkhorInstitutionalInquiryStore) {
    globalThis.__okkhorInstitutionalInquiryStore = createStore();
  }

  return globalThis.__okkhorInstitutionalInquiryStore;
}

export function getMemoryInstitutionalInquiryRepository(): InstitutionalInquiryRepository {
  if (!globalThis.__okkhorMemoryInstitutionalInquiryRepository) {
    globalThis.__okkhorMemoryInstitutionalInquiryRepository =
      createMemoryInstitutionalInquiryRepository();
  }

  return globalThis.__okkhorMemoryInstitutionalInquiryRepository;
}

export function resetInstitutionalInquiryStoreForTesting() {
  globalThis.__okkhorInstitutionalInquiryStore = createStore();
  globalThis.__okkhorMemoryInstitutionalInquiryRepository =
    createMemoryInstitutionalInquiryRepository();
}
