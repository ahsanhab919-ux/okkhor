import { z } from "zod";

/**
 * A partial preferences update. Every field is optional so the workbench can send all of them at
 * once, but the payload must carry at least one preference — an empty body is a client bug, not a
 * no-op. Only the module's own fields are accepted; anything else is stripped.
 */
export const updatePreferencesSchema = z
  .object({
    theme: z.enum(["dark", "light", "system"]).optional(),
    fontScale: z
      .number()
      .int("Font size must be a whole number of pixels.")
      .min(12, "Font size must be at least 12px.")
      .max(24, "Font size must be at most 24px.")
      .optional(),
    emailDispatch: z.boolean().optional(),
    systemPush: z.boolean().optional(),
    weeklyRoundups: z.boolean().optional(),
    screenReaderOptimized: z.boolean().optional(),
    notifySecurity: z.boolean().optional(),
    notifyMembership: z.boolean().optional(),
    notifyContent: z.boolean().optional(),
    notifyCommunity: z.boolean().optional(),
    notifySessions: z.boolean().optional(),
    brandSound: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one preference to update.",
  });

export type UpdatePreferencesPayload = z.infer<typeof updatePreferencesSchema>;
