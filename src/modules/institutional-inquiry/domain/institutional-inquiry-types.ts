/**
 * An institutional lead captured from the public "Talk to a Strategist" form on the marketing
 * landing page. Its identity is a surrogate `id`; `email` is the institution contact the visitor
 * supplied and no account is created.
 */
export type InstitutionalInquiry = {
  id: string;
  email: string;
  createdAt: string;
};

/** The public create payload as received; `email` is required and validated by the domain schema. */
export type CreateInstitutionalInquiryInput = {
  email: string;
};

export type InstitutionalInquiryRepository = {
  /** Persists a captured inquiry. Returns the stored record. */
  createInquiry(inquiry: InstitutionalInquiry): Promise<InstitutionalInquiry>;
};

export type InstitutionalInquiryStore = {
  inquiries: InstitutionalInquiry[];
};
