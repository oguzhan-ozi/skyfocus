import { z } from 'zod';
import { SETTING_KEYS, type Setting } from '../session/db';
import type { LogEntry } from './entry';

/** Backup file format (spec §6.4). Bump on breaking changes and add a step to `migrate`. */
export const BACKUP_SCHEMA_VERSION = 1;

const airport = z.object({
  iata: z.string().min(3).max(4),
  city: z.string(),
  country: z.string().length(2),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});

const entry = z.object({
  id: z.string().min(1).max(100),
  mode: z.enum(['A', 'B']),
  status: z.enum(['completed', 'diverted', 'left']),
  origin: airport,
  dest: airport,
  plannedDest: z.string().exactOptional(),
  aircraft: z.string(),
  startedAt: z.number(),
  endedAt: z.number(),
  focusSec: z.number().nonnegative(),
  distanceNm: z.number().nonnegative(),
  turbulence: z.number().int().nonnegative(),
  callsign: z.string().exactOptional(),
  breakSec: z.number().nonnegative().exactOptional(),
  goal: z.string().max(500).exactOptional(),
});

const setting = z.object({ key: z.enum(SETTING_KEYS), value: z.unknown() });

const backupV1 = z.object({
  app: z.literal('skyfocus'),
  schemaVersion: z.literal(1),
  exportedAt: z.string(),
  appVersion: z.string(),
  flights: z.array(entry),
  settings: z.array(setting),
});

export type Backup = z.infer<typeof backupV1>;

export function makeBackup(
  flights: LogEntry[],
  settings: Setting[],
  appVersion: string,
  now = new Date(),
): Backup {
  return {
    app: 'skyfocus',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    appVersion,
    flights,
    settings,
  };
}

export const backupFileName = (now = new Date()) =>
  `skyfocus-backup-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`;

export type ParseResult = { ok: true; backup: Backup } | { ok: false; error: string };

/** Validates an uploaded file; never throws. Older schema versions are migrated here. */
export function parseBackup(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Dosya okunamadı: geçerli bir JSON değil.' };
  }
  const head = z.object({ app: z.literal('skyfocus'), schemaVersion: z.number() }).safeParse(raw);
  if (!head.success) return { ok: false, error: 'Bu bir SkyFocus yedek dosyası değil.' };
  if (head.data.schemaVersion > BACKUP_SCHEMA_VERSION)
    return {
      ok: false,
      error:
        'Bu yedek SkyFocus’un daha yeni bir sürümüyle alınmış. Uygulamayı güncelleyip tekrar dene.',
    };
  // shortcut: only version 1 exists; add `if (v === 1) raw = upgrade1to2(raw)` steps when it changes.
  const p = backupV1.safeParse(raw);
  if (!p.success) {
    const issue = p.error.issues[0];
    return {
      ok: false,
      error: `Yedek dosyası bozuk (${issue ? issue.path.join('.') || 'kök' : 'bilinmeyen alan'}). Hiçbir şey değiştirilmedi.`,
    };
  }
  return { ok: true, backup: p.data };
}
