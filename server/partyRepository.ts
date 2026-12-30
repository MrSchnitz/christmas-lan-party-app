import { db } from "./db.ts";
import { getPoolById, type Pool } from "./poolRepository.ts";

// Teams, the seat map and private messages. Small JSON documents live in the "setting" table.

function readJson<T>(key: string, fallback: T): T {
  const row = db.prepare(`SELECT value FROM setting WHERE key = ?`).get(key) as { value: string } | undefined;
  try {
    return row ? (JSON.parse(row.value) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  db.prepare(
    `INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, JSON.stringify(value));
}

/* ---------- Teams ---------- */

export interface TeamSetup {
  game: string;
  mode: string;
  /** Players are person ids. */
  teams: { name: string; players: string[] }[];
}

const EMPTY_TEAMS: TeamSetup = {
  game: "",
  mode: "",
  teams: [{ name: "Tým 1", players: [] }, { name: "Tým 2", players: [] }],
};

function cleanTeams(input: any): TeamSetup {
  const seen = new Set<string>();
  const teams = (Array.isArray(input?.teams) ? input.teams : []).slice(0, 4).map((team: any, i: number) => ({
    name: String(team?.name ?? `Tým ${i + 1}`).slice(0, 40),
    // A person can be in one team only.
    players: (Array.isArray(team?.players) ? team.players : []).map(String).filter((id: string) => !seen.has(id) && !!seen.add(id)),
  }));
  while (teams.length < 2) teams.push({ name: `Tým ${teams.length + 1}`, players: [] });
  return { game: String(input?.game ?? "").slice(0, 80), mode: String(input?.mode ?? "").slice(0, 80), teams };
}

/** What the admin is editing. Players only ever see the published copy. */
export const getTeamsDraft = () => readJson<TeamSetup>("teamsDraft", EMPTY_TEAMS);
export const getTeamsPublished = () => readJson<TeamSetup | null>("teamsPublished", null);

export function saveTeamsDraft(input: unknown): TeamSetup {
  const draft = cleanTeams(input);
  writeJson("teamsDraft", draft);
  return draft;
}

export function publishTeams(): TeamSetup {
  const draft = getTeamsDraft();
  writeJson("teamsPublished", draft);
  return draft;
}

/**
 * Takes a removed person out of everything that lists people: both copies of the teams, the seat
 * map and private messages. What they wrote in the public chat and how they voted stays.
 */
export function forgetPerson(senderId: string): { teams: TeamSetup | null; teamsDraft: TeamSetup; seats: Seats } {
  const without = (setup: TeamSetup): TeamSetup => ({ ...setup, teams: setup.teams.map((team) => ({ ...team, players: team.players.filter((id) => id !== senderId) })) });
  const teamsDraft = without(getTeamsDraft());
  writeJson("teamsDraft", teamsDraft);
  const published = getTeamsPublished();
  const teams = published ? without(published) : null;
  if (teams) writeJson("teamsPublished", teams);
  const seats = getSeats();
  delete seats.assign[senderId];
  writeJson("seatAssign", seats.assign);
  db.prepare(`DELETE FROM dm WHERE fromId = ? OR toId = ?`).run(senderId, senderId);
  return { teams, teamsDraft, seats };
}

/** Takes the teams away from the players again. The admin's draft stays as it is. */
export function unpublishTeams(): null {
  writeJson("teamsPublished", null);
  return null;
}

/* ---------- Seats ---------- */

/** cells holds one character per cell, row by row: "s" is a seat, "." is empty floor. */
export interface SeatLayout {
  cols: number;
  rows: number;
  cells: string;
}

/** Seat assignments by person id. A seat is named by its position, "row:col", so resizing the room never renumbers people. */
export type SeatAssign = Record<string, string>;

export interface Seats {
  layout: SeatLayout | null;
  assign: SeatAssign;
}

const isSeat = (layout: SeatLayout | null, key: string) => {
  if (!layout) return false;
  const [row, col] = String(key).split(":").map(Number);
  return Number.isInteger(row) && Number.isInteger(col) && row >= 0 && col >= 0 && row < layout.rows && col < layout.cols && layout.cells[row * layout.cols + col] === "s";
};

export function getSeats(): Seats {
  return { layout: readJson<SeatLayout | null>("seatLayout", null), assign: readJson<SeatAssign>("seatAssign", {}) };
}

/** Removes the seat map altogether: the room and who sits where. Players then see no seat map. */
export function clearSeats(): Seats {
  writeJson("seatLayout", null);
  writeJson("seatAssign", {});
  return { layout: null, assign: {} };
}

export function saveSeatLayout(input: any): Seats {
  const cols = Math.max(2, Math.min(12, Math.round(Number(input?.cols)) || 2));
  const rows = Math.max(1, Math.min(8, Math.round(Number(input?.rows)) || 1));
  const cells = String(input?.cells ?? "").replace(/[^s.]/g, ".").padEnd(cols * rows, ".").slice(0, cols * rows);
  const layout = { cols, rows, cells };
  // People whose seat was removed lose it; everyone else stays exactly where they were.
  const assign = Object.fromEntries(Object.entries(getSeats().assign).filter(([, key]) => isSeat(layout, key)));
  writeJson("seatLayout", layout);
  writeJson("seatAssign", assign);
  return { layout, assign };
}

/** A person sits down on a free seat (or stands up with key = null). Returns null when the seat is not available. */
export function takeSeat(senderId: string, key: string | null): Seats | null {
  const { layout, assign } = getSeats();
  if (key !== null && (!isSeat(layout, key) || Object.entries(assign).some(([id, k]) => k === key && id !== senderId))) return null;
  if (key === null) delete assign[senderId];
  else assign[senderId] = key;
  writeJson("seatAssign", assign);
  return { layout, assign };
}

/** The admin puts a person on a seat. Whoever sat there moves to the newcomer's old seat, if there was one. */
export function assignSeat(senderId: string, key: string | null): Seats | null {
  const { layout, assign } = getSeats();
  if (key !== null && !isSeat(layout, key)) return null;
  if (key === null) {
    delete assign[senderId];
  } else {
    const previous = assign[senderId];
    const occupant = Object.keys(assign).find((id) => assign[id] === key && id !== senderId);
    if (occupant) {
      if (previous) assign[occupant] = previous;
      else delete assign[occupant];
    }
    assign[senderId] = key;
  }
  writeJson("seatAssign", assign);
  return { layout, assign };
}

/* ---------- Private messages ---------- */

db.exec(`
  CREATE TABLE IF NOT EXISTS "dm" (
    "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    "fromId" varchar NOT NULL,
    "toId" varchar NOT NULL,
    "text" varchar,
    "gifUrl" varchar,
    "date" varchar NOT NULL
  );
`);

export interface DirectMessage {
  id: number;
  fromId: string;
  toId: string;
  text: string | null;
  gifUrl: string | null;
  date: string;
}

export function getDms(personId: string): DirectMessage[] {
  return db.prepare(`SELECT * FROM dm WHERE fromId = ? OR toId = ? ORDER BY id`).all(personId, personId) as DirectMessage[];
}

export function saveDm(fromId: string, toId: string, text: string | null, gifUrl: string | null): DirectMessage {
  const date = new Date().toString();
  const result = db.prepare(`INSERT INTO dm (fromId, toId, text, gifUrl, date) VALUES (?, ?, ?, ?, ?)`).run(fromId, toId, text, gifUrl, date);
  return { id: Number(result.lastInsertRowid), fromId, toId, text, gifUrl, date };
}

/** Only the author can delete a private message. */
export function deleteDm(id: number, fromId: string): DirectMessage | undefined {
  const message = db.prepare(`SELECT * FROM dm WHERE id = ? AND fromId = ?`).get(id, fromId) as DirectMessage | undefined;
  if (message) db.prepare(`DELETE FROM dm WHERE id = ?`).run(id);
  return message;
}

/* ---------- Admin editing of single votes ---------- */

export function setVote(data: { poolId: string | number; poolOptionId: string | number; senderId: string; name: string; vote: boolean }): Pool | undefined {
  const option = db.prepare(`SELECT id FROM pool_option WHERE id = ? AND poolId = ?`).get(data.poolOptionId, data.poolId) as { id: number } | undefined;
  if (!option || !data.senderId) return undefined;
  db.prepare(`DELETE FROM pool_sender WHERE poolOptionId = ? AND senderId = ?`).run(option.id, data.senderId);
  if (data.vote) {
    db.prepare(`INSERT INTO pool_sender (name, senderId, poolOptionId) VALUES (?, ?, ?)`).run(String(data.name || "?"), data.senderId, option.id);
  }
  return getPoolById(data.poolId);
}
