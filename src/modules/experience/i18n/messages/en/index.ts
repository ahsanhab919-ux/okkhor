import { accountMessages } from "./account";
import { communityMessages } from "./community";
import { contentMessages } from "./content";
import { coreMessages } from "./core";
import { identityMessages } from "./identity";
import { libraryMessages } from "./library";
import { marketingMessages } from "./marketing";
import { notificationMessages } from "./notification";
import { settingsMessages } from "./settings";
import { studioMessages } from "./studio";

/**
 * The English catalog: every area merged into one flat, dotted-key map. `MessageKey` is derived
 * from this object, so a key added here (an area file) is a compile error until the Bangla area
 * supplies it too (`bangla-localization-slice.md` §11).
 */
export const enMessages = {
  ...accountMessages,
  ...coreMessages,
  ...marketingMessages,
  ...contentMessages,
  ...communityMessages,
  ...identityMessages,
  ...libraryMessages,
  ...notificationMessages,
  ...settingsMessages,
  ...studioMessages,
} as const;

export type MessageKey = keyof typeof enMessages;
