"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import type {
  ScholarVerification,
  VerificationAffiliation,
  VerificationDegree,
} from "@/src/modules/verification/domain/verification-types";

/** The resolved copy the scholar application island renders. Built by the server page. */
export type VerificationFormLabels = {
  errorSave: string;
  updateApplication: string;
  step1: string;
  title: string;
  lead: string;
  identityTitle: string;
  identityLead: string;
  fieldDisplayName: string;
  degreesTitle: string;
  degreesLead: string;
  addDegree: string;
  fieldDegreeType: string;
  fieldInstitution: string;
  fieldYear: string;
  fieldEvidence: string;
  removeDegree: string;
  affiliationsTitle: string;
  affiliationsLead: string;
  addAffiliation: string;
  noAffiliations: string;
  fieldRole: string;
  fieldSince: string;
  fieldOrganization: string;
  removeRole: string;
  portfolioTitle: string;
  portfolioLead: string;
  fieldPortfolio: string;
  specializationTitle: string;
  specializationLead: string;
  fieldSpecializations: string;
  fieldLanguages: string;
  saving: string;
  saveDraft: string;
  submit: string;
};

/** The English fallback, so the island still renders for consumers that pass no `labels`. */
const DEFAULT_LABELS: VerificationFormLabels = {
  errorSave: "The application could not be saved.",
  updateApplication: "Update application",
  step1: "Step 1 of 4",
  title: "Credentials",
  lead: "Provide verifiable evidence of academic and professional authority. Every profile is reviewed by the Okkhor scholarly committee before publication.",
  identityTitle: "Identity",
  identityLead: "Confirm how learners should recognize you.",
  fieldDisplayName: "Display name",
  degreesTitle: "Academic Degrees",
  degreesLead: "List your highest relevant degree and supporting evidence.",
  addDegree: "Add Another Degree",
  fieldDegreeType: "Degree Type",
  fieldInstitution: "Institution",
  fieldYear: "Year",
  fieldEvidence: "Evidence link",
  removeDegree: "Remove degree",
  affiliationsTitle: "Professional Affiliations",
  affiliationsLead: "Show the roles and institutions that establish present authority.",
  addAffiliation: "Add Historical Role",
  noAffiliations: "No affiliations added yet.",
  fieldRole: "Current Role",
  fieldSince: "Since",
  fieldOrganization: "Organization",
  removeRole: "Remove role",
  portfolioTitle: "Research Portfolio",
  portfolioLead: "Link the work that learners should trust first.",
  fieldPortfolio: "Selected publications or documentary work",
  specializationTitle: "Specialization",
  specializationLead: "Declare research areas, languages, and teaching strength.",
  fieldSpecializations: "Research specializations (comma separated)",
  fieldLanguages: "Languages (comma separated)",
  saving: "Saving...",
  saveDraft: "Save Draft",
  submit: "Submit for Review",
};

type VerificationFormProps = {
  application: ScholarVerification | null;
  defaultDisplayName: string;
  labels?: VerificationFormLabels;
};

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

const EMPTY_DEGREE: VerificationDegree = { degreeType: "", institution: "", year: "", evidenceUrl: "" };
const EMPTY_AFFILIATION: VerificationAffiliation = { role: "", organization: "", since: "", evidenceUrl: "" };

function splitList(value: string) {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * The applicant island. It creates the draft with `POST /api/verification/application`, or
 * saves/submits an existing one with `PATCH /api/verification/application`. The stored
 * `updatedAt` is sent back so the server can reject a stale write with `409`.
 *
 * `labels` is optional: the studio consumer resolves the catalog server-side, but the island keeps
 * an English fallback so it stays self-contained where no copy is passed (`ADR-002`).
 */
export function VerificationForm({ application, defaultDisplayName, labels = DEFAULT_LABELS }: VerificationFormProps) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(application?.displayName || defaultDisplayName);
  const [degrees, setDegrees] = useState<VerificationDegree[]>(
    application && application.degrees.length > 0 ? application.degrees : [{ ...EMPTY_DEGREE }],
  );
  const [affiliations, setAffiliations] = useState<VerificationAffiliation[]>(application?.affiliations ?? []);
  const [portfolio, setPortfolio] = useState(application?.portfolio ?? "");
  const [specializations, setSpecializations] = useState((application?.specializations ?? []).join(", "));
  const [languages, setLanguages] = useState((application?.languages ?? []).join(", "));
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function updateDegree(index: number, patch: Partial<VerificationDegree>) {
    setDegrees((current) => current.map((degree, i) => (i === index ? { ...degree, ...patch } : degree)));
  }

  function updateAffiliation(index: number, patch: Partial<VerificationAffiliation>) {
    setAffiliations((current) => current.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)));
  }

  async function persist(target: "draft" | "submitted") {
    if (busy) {
      return;
    }

    setBusy(true);
    setErrorMessage("");

    const payload = {
      displayName,
      degrees: degrees
        .filter((degree) => degree.degreeType || degree.institution || degree.year)
        .map((degree) => ({
          degreeType: degree.degreeType,
          institution: degree.institution,
          year: degree.year,
          evidenceUrl: degree.evidenceUrl?.trim() || undefined,
        })),
      affiliations: affiliations
        .filter((entry) => entry.role || entry.organization || entry.since)
        .map((entry) => ({
          role: entry.role,
          organization: entry.organization,
          since: entry.since,
          evidenceUrl: entry.evidenceUrl?.trim() || undefined,
        })),
      portfolio,
      specializations: splitList(specializations),
      languages: splitList(languages),
      status: target,
      ...(application ? { updatedAt: application.updatedAt } : {}),
    };

    try {
      const response = await fetch("/api/verification/application", {
        method: application ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;

        setErrorMessage(body?.error?.message || labels.errorSave);
        return;
      }

      router.refresh();
    } catch {
      setErrorMessage(labels.errorSave);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="verification-main verification-main--embedded">
      <section className="verification-card">
        <p className="eyebrow eyebrow--blue">{application ? labels.updateApplication : labels.step1}</p>
        <h1>{labels.title}</h1>
        <p className="verification-card__lead">{labels.lead}</p>

        {errorMessage ? (
          <p className="session-banner session-banner--error" role="alert">
            {errorMessage}
          </p>
        ) : null}

        <section className="form-panel">
          <div className="form-panel__header">
            <div>
              <h2>{labels.identityTitle}</h2>
              <p>{labels.identityLead}</p>
            </div>
          </div>
          <div className="field-grid">
            <label className="field field--full">
              <span>{labels.fieldDisplayName}</span>
              <input name="displayName" onChange={(event) => setDisplayName(event.target.value)} value={displayName} />
            </label>
          </div>
        </section>

        <section className="form-panel">
          <div className="form-panel__header">
            <div>
              <h2>{labels.degreesTitle}</h2>
              <p>{labels.degreesLead}</p>
            </div>
            <button
              className="button button--ghost button--small"
              onClick={() => setDegrees((current) => [...current, { ...EMPTY_DEGREE }])}
              type="button"
            >
              {labels.addDegree}
            </button>
          </div>

          {degrees.map((degree, index) => (
            <div className="field-grid" key={`degree-${index}`}>
              <label className="field">
                <span>{labels.fieldDegreeType}</span>
                <input
                  name={`degreeType-${index}`}
                  onChange={(event) => updateDegree(index, { degreeType: event.target.value })}
                  value={degree.degreeType}
                />
              </label>
              <label className="field">
                <span>{labels.fieldInstitution}</span>
                <input
                  name={`institution-${index}`}
                  onChange={(event) => updateDegree(index, { institution: event.target.value })}
                  value={degree.institution}
                />
              </label>
              <label className="field">
                <span>{labels.fieldYear}</span>
                <input
                  name={`year-${index}`}
                  onChange={(event) => updateDegree(index, { year: event.target.value })}
                  value={degree.year}
                />
              </label>
              <label className="field">
                <span>{labels.fieldEvidence}</span>
                <input
                  name={`degreeEvidence-${index}`}
                  onChange={(event) => updateDegree(index, { evidenceUrl: event.target.value })}
                  value={degree.evidenceUrl ?? ""}
                />
              </label>
              {degrees.length > 1 ? (
                <button
                  className="button button--ghost button--small"
                  onClick={() => setDegrees((current) => current.filter((_, i) => i !== index))}
                  type="button"
                >
                  {labels.removeDegree}
                </button>
              ) : null}
            </div>
          ))}
        </section>

        <section className="form-panel">
          <div className="form-panel__header">
            <div>
              <h2>{labels.affiliationsTitle}</h2>
              <p>{labels.affiliationsLead}</p>
            </div>
            <button
              className="button button--ghost button--small"
              onClick={() => setAffiliations((current) => [...current, { ...EMPTY_AFFILIATION }])}
              type="button"
            >
              {labels.addAffiliation}
            </button>
          </div>

          {affiliations.length === 0 ? (
            <p>{labels.noAffiliations}</p>
          ) : (
            affiliations.map((entry, index) => (
              <div className="field-grid" key={`affiliation-${index}`}>
                <label className="field">
                  <span>{labels.fieldRole}</span>
                  <input
                    name={`role-${index}`}
                    onChange={(event) => updateAffiliation(index, { role: event.target.value })}
                    value={entry.role}
                  />
                </label>
                <label className="field">
                  <span>{labels.fieldSince}</span>
                  <input
                    name={`since-${index}`}
                    onChange={(event) => updateAffiliation(index, { since: event.target.value })}
                    value={entry.since}
                  />
                </label>
                <label className="field field--full">
                  <span>{labels.fieldOrganization}</span>
                  <input
                    name={`organization-${index}`}
                    onChange={(event) => updateAffiliation(index, { organization: event.target.value })}
                    value={entry.organization}
                  />
                </label>
                <label className="field">
                  <span>{labels.fieldEvidence}</span>
                  <input
                    name={`affiliationEvidence-${index}`}
                    onChange={(event) => updateAffiliation(index, { evidenceUrl: event.target.value })}
                    value={entry.evidenceUrl ?? ""}
                  />
                </label>
                <button
                  className="button button--ghost button--small"
                  onClick={() => setAffiliations((current) => current.filter((_, i) => i !== index))}
                  type="button"
                >
                  {labels.removeRole}
                </button>
              </div>
            ))
          )}
        </section>

        <section className="form-panel">
          <div className="form-panel__header">
            <div>
              <h2>{labels.portfolioTitle}</h2>
              <p>{labels.portfolioLead}</p>
            </div>
          </div>
          <div className="field-grid">
            <label className="field field--full">
              <span>{labels.fieldPortfolio}</span>
              <textarea
                name="portfolio"
                onChange={(event) => setPortfolio(event.target.value)}
                rows={6}
                value={portfolio}
              />
            </label>
          </div>
        </section>

        <section className="form-panel">
          <div className="form-panel__header">
            <div>
              <h2>{labels.specializationTitle}</h2>
              <p>{labels.specializationLead}</p>
            </div>
          </div>
          <div className="field-grid">
            <label className="field">
              <span>{labels.fieldSpecializations}</span>
              <input
                name="specializations"
                onChange={(event) => setSpecializations(event.target.value)}
                value={specializations}
              />
            </label>
            <label className="field">
              <span>{labels.fieldLanguages}</span>
              <input name="languages" onChange={(event) => setLanguages(event.target.value)} value={languages} />
            </label>
          </div>
        </section>

        <div className="verification-actions">
          <button
            className="button button--ghost button--large"
            disabled={busy}
            onClick={() => void persist("draft")}
            type="button"
          >
            {busy ? labels.saving : labels.saveDraft}
          </button>
          <button
            className="button button--primary button--large"
            disabled={busy}
            onClick={() => void persist("submitted")}
            type="button"
          >
            {labels.submit}
          </button>
        </div>
      </section>
    </div>
  );
}
