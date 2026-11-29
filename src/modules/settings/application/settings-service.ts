import { ZodError } from "zod";

import { createDefaultPreferences } from "@/src/modules/settings/domain/settings-config";
import { SettingsError } from "@/src/modules/settings/domain/settings-errors";
import { updatePreferencesSchema, type UpdatePreferencesPayload } from "@/src/modules/settings/domain/settings-schemas";
import type {
  MemberPreferences,
  SettingsActor,
  UpdatePreferencesInput,
  WeeklyRoundupRecipient,
} from "@/src/modules/settings/domain/settings-types";
import { getSettingsRepository } from "@/src/modules/settings/infrastructure/settings-repository";

function parseSettingsSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Settings request failed validation.";
      throw new SettingsError(detail, "SETTINGS_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

/** Validates a preferences payload, converting a schema failure into a 400 `SETTINGS_VALIDATION_FAILED`. */
export function parseUpdatePreferencesInput(input: unknown): UpdatePreferencesPayload {
  return parseSettingsSchema(updatePreferencesSchema, input);
}

/**
 * The acting member's preferences. A member who has never saved any sees the defaults
 * (`createDefaultPreferences`) rather than a `404`, so the settings screen always has a state to
 * render.
 */
export async function getPreferences(actor: SettingsActor): Promise<MemberPreferences> {
  const stored = await getSettingsRepository().getPreferences(actor.id);

  return stored ?? createDefaultPreferences(actor.id, new Date().toISOString());
}

/**
 * Merges the supplied preferences over the member's current ones (stored or default) and upserts
 * the complete row. Absent fields are preserved, so a partial PATCH never resets an unmentioned
 * preference.
 */
export async function updatePreferences(
  actor: SettingsActor,
  input: UpdatePreferencesInput,
): Promise<MemberPreferences> {
  const parsed = parseUpdatePreferencesInput(input);
  const repository = getSettingsRepository();
  const current =
    (await repository.getPreferences(actor.id)) ?? createDefaultPreferences(actor.id, new Date().toISOString());

  return repository.upsertPreferences({
    ...current,
    ...parsed,
    userId: actor.id,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * The members who opted in to weekly roundups (`weeklyRoundups` stored as `true`), each with their
 * `emailDispatch` choice — the weekly-roundups fan-out's recipient set. Delegates to the repository;
 * it is the only new persistence read the slice adds and changes no schema
 * (`weekly-roundups-slice.md` §5, §9.2).
 */
export async function listWeeklyRoundupRecipients(): Promise<WeeklyRoundupRecipient[]> {
  return getSettingsRepository().listWeeklyRoundupRecipients();
}
