import "server-only";

import { getPublicDb } from "./db";
import { fallbackServices, type Service } from "./services";
import { defaultSettings, normalizeSettings, SETTINGS_COLUMNS, type SalonSettings } from "./settings";

// Public website reads, as delavandis_anon. Kept apart from lib/services.ts and
// lib/settings.ts because client components import those for their formatters.

/** Active services, in the owner's chosen order. */
export async function getServices(): Promise<Service[]> {
  const db = getPublicDb();
  if (!db) return fallbackServices;

  const { data, error } = await db.query<Service>(
    `select id, name, category, description, price_npr, duration_min
       from services
      where active = $1
      order by sort_order, name`,
    [true],
  );

  if (error) {
    console.error("Could not load services:", error.message);
    return fallbackServices;
  }
  return data;
}

/** Public pages still render with the defaults if the database can't be reached. */
export async function getSettings(): Promise<SalonSettings> {
  const db = getPublicDb();
  if (!db) return defaultSettings;

  // SETTINGS_COLUMNS is a fixed column list from lib/settings.ts, never user input.
  const { data, error } = await db.query<SalonSettings>(
    `select ${SETTINGS_COLUMNS} from settings where id = $1`,
    [1],
  );

  if (error) console.error("Could not load settings:", error.message);
  return data?.[0] ? normalizeSettings(data[0]) : defaultSettings;
}
