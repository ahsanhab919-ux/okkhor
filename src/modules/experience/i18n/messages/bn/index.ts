import type { MessageKey } from "../en";
import { accountMessagesBn } from "./account";
import { communityMessagesBn } from "./community";
import { contentMessagesBn } from "./content";
import { coreMessagesBn } from "./core";
import { identityMessagesBn } from "./identity";
import { libraryMessagesBn } from "./library";
import { marketingMessagesBn } from "./marketing";
import { notificationMessagesBn } from "./notification";
import { settingsMessagesBn } from "./settings";
import { studioMessagesBn } from "./studio";

/**
 * The Bangla catalog, exhaustive over `MessageKey`. Each area is typed as `Record<AreaKey, string>`
 * against its English sibling, so a missing translation is a type error at the area file.
 */
export const bnMessages: Record<MessageKey, string> = {
  ...accountMessagesBn,
  ...coreMessagesBn,
  ...marketingMessagesBn,
  ...contentMessagesBn,
  ...communityMessagesBn,
  ...identityMessagesBn,
  ...libraryMessagesBn,
  ...notificationMessagesBn,
  ...settingsMessagesBn,
  ...studioMessagesBn,
};
