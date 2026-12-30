import { db } from "./db.ts";

export interface Memo {
  id: number;
  text: string;
  date: string;
  gifUrl: string | null;
}

export interface ServerEntry {
  id?: number;
  game: string;
  address: string;
}

export const THEMES = ["christmas", "casual"] as const;
export type Theme = (typeof THEMES)[number];

/** Pinned memos, newest first. */
export function getMemos(): Memo[] {
  return db.prepare(`SELECT id, text, date, gifUrl FROM memo ORDER BY id DESC`).all() as Memo[];
}

export function addMemo(text: string, date: string, gifUrl: string | null = null): void {
  db.prepare(`INSERT INTO memo (text, date, gifUrl) VALUES (?, ?, ?)`).run(text, date, gifUrl);
}

export function deleteMemo(memoId: number | string): void {
  db.prepare(`DELETE FROM memo WHERE id = ?`).run(memoId);
}

export function getServers(): ServerEntry[] {
  return db
    .prepare(`SELECT id, game, address FROM server_entry ORDER BY position, id`)
    .all() as ServerEntry[];
}

/** Replaces the whole list; the admin page edits it as one small table. */
export function saveServers(servers: ServerEntry[]): void {
  const insert = db.prepare(`INSERT INTO server_entry (game, address, position) VALUES (?, ?, ?)`);
  db.transaction(() => {
    db.prepare(`DELETE FROM server_entry`).run();
    (Array.isArray(servers) ? servers : []).forEach((server, index) => {
      insert.run(String(server.game ?? ""), String(server.address ?? ""), index);
    });
  })();
}

export function getTheme(): Theme {
  const row = db.prepare(`SELECT value FROM setting WHERE key = 'theme'`).get() as
    | { value: string }
    | undefined;
  return THEMES.includes(row?.value as Theme) ? (row!.value as Theme) : "christmas";
}

export function setTheme(theme: string): Theme {
  const value: Theme = THEMES.includes(theme as Theme) ? (theme as Theme) : "christmas";
  db.prepare(
    `INSERT INTO setting (key, value) VALUES ('theme', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(value);
  return value;
}

// ---- People and upload permissions ----

export interface Person {
  senderId: string;
  name: string;
  color: string;
  canUpload: boolean;
  online?: boolean;
}

export const UPLOAD_MODES = ["admin", "chosen", "everyone"] as const;
export type UploadMode = (typeof UPLOAD_MODES)[number];

export function getPeople(): Person[] {
  const rows = db.prepare(`SELECT senderId, name, color, canUpload FROM person ORDER BY name COLLATE NOCASE`).all() as any[];
  return rows.map((row) => ({ ...row, canUpload: !!row.canUpload }));
}

/**
 * Records a person the first time they join and keeps their nick and colour current.
 * `address` is the device they are on right now; without one (the server's own machine) the last known stays.
 */
export function upsertPerson(person: { senderId: string; sender: string; color: string }, address: string | null = null): void {
  if (!person?.senderId || !person.sender) return;
  db.prepare(
    `INSERT INTO person (senderId, name, color, address, seenAt) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(senderId) DO UPDATE SET name = excluded.name, color = excluded.color,
       address = COALESCE(excluded.address, person.address), seenAt = excluded.seenAt`,
  ).run(String(person.senderId), String(person.sender), String(person.color || "#607d8b"), address, Date.now());
}

export const personExists = (senderId: string) => !!db.prepare(`SELECT 1 FROM person WHERE senderId = ?`).get(senderId);

// One account per device.
//
// A browser without an identity yet (an anonymous window, another browser, cleared cookies) that
// joins from a device someone joined from recently is not given a second account: it continues
// as that person. Addresses are handed out again by the router after a while, so only a recent
// visit counts; an old one would hand a newcomer somebody else's account.
const DEVICE_MEMORY_MS = 12 * 60 * 60 * 1000;

/** Off only when ONE_ACCOUNT_PER_DEVICE is set to off, false, no or 0. */
export const onePerDevice = () => !["off", "false", "no", "0"].includes((process.env.ONE_ACCOUNT_PER_DEVICE ?? "").trim().toLowerCase());

/** Who joined from this address lately: someone online now if there is one, otherwise whoever was seen last. */
export function personOnDevice(address: string, online: Set<string>): Person | undefined {
  const rows = db
    .prepare(`SELECT senderId, name, color, canUpload FROM person WHERE address = ? AND seenAt > ? ORDER BY seenAt DESC`)
    .all(address, Date.now() - DEVICE_MEMORY_MS) as any[];
  const found = rows.find((row) => online.has(row.senderId)) ?? rows[0];
  return found && { ...found, canUpload: !!found.canUpload };
}

export function deletePerson(senderId: string): void {
  db.prepare(`DELETE FROM person WHERE senderId = ?`).run(senderId);
}

export function setCanUpload(senderId: string, allow: boolean): void {
  db.prepare(`UPDATE person SET canUpload = ? WHERE senderId = ?`).run(allow ? 1 : 0, senderId);
}

export function getUploadMode(): UploadMode {
  const row = db.prepare(`SELECT value FROM setting WHERE key = 'uploads'`).get() as { value: string } | undefined;
  return UPLOAD_MODES.includes(row?.value as UploadMode) ? (row!.value as UploadMode) : "admin";
}

export function setUploadMode(mode: string): UploadMode {
  const value: UploadMode = UPLOAD_MODES.includes(mode as UploadMode) ? (mode as UploadMode) : "admin";
  db.prepare(
    `INSERT INTO setting (key, value) VALUES ('uploads', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(value);
  return value;
}

/** Whether the person with this id may upload files and create folders right now. */
export function mayUpload(senderId: string | undefined): boolean {
  const mode = getUploadMode();
  if (mode === "everyone") return true;
  if (mode !== "chosen" || !senderId) return false;
  const row = db.prepare(`SELECT canUpload FROM person WHERE senderId = ?`).get(senderId) as { canUpload: number } | undefined;
  return !!row?.canUpload;
}
