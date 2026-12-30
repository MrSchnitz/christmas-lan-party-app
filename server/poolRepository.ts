import { db } from "./db.ts";

export interface PoolSender {
  id: number;
  name: string;
  senderId: string;
}

export interface PoolOption {
  id: number;
  value: string;
  senders: PoolSender[];
}

export interface Pool {
  id: number;
  name: string;
  description: string;
  date: string;
  options: PoolOption[];
}

export interface PoolCreateDTO {
  name: string;
  description: string;
  date: string;
  options: { value: string }[];
}

export interface PoolVoteDTO {
  poolId: string | number;
  poolOptionId: string | number;
  senderId: string;
  sender: string;
}

function getOptionsForPool(poolId: number): PoolOption[] {
  const options = db
    .prepare(`SELECT id, value FROM pool_option WHERE poolId = ? ORDER BY id`)
    .all(poolId) as { id: number; value: string }[];

  const sendersStmt = db.prepare(
    `SELECT id, name, senderId FROM pool_sender WHERE poolOptionId = ? ORDER BY id`,
  );

  return options.map((option) => ({
    ...option,
    senders: sendersStmt.all(option.id) as PoolSender[],
  }));
}

export function getPools(): Pool[] {
  const pools = db.prepare(`SELECT * FROM pool ORDER BY id`).all() as Omit<Pool, "options">[];
  return pools.map((pool) => ({ ...pool, options: getOptionsForPool(pool.id) }));
}

export function getPoolById(poolId: string | number): Pool | undefined {
  const pool = db.prepare(`SELECT * FROM pool WHERE id = ?`).get(poolId) as
    | Omit<Pool, "options">
    | undefined;
  if (!pool) return undefined;
  return { ...pool, options: getOptionsForPool(pool.id) };
}

export function savePool(pool: PoolCreateDTO): Pool {
  const exists = db.prepare(`SELECT 1 FROM pool WHERE name = ?`).get(pool.name);
  if (exists) {
    throw new Error("Pool with same name already exists");
  }

  const result = db
    .prepare(`INSERT INTO pool (name, description, date) VALUES (?, ?, ?)`)
    .run(pool.name, pool.description, pool.date);
  const poolId = Number(result.lastInsertRowid);

  const insertOption = db.prepare(`INSERT INTO pool_option (value, poolId) VALUES (?, ?)`);
  for (const option of pool.options) {
    if (option.value) {
      insertOption.run(option.value, poolId);
    }
  }

  return getPoolById(poolId)!;
}

/** Toggles the sender's vote on an option, then returns the fresh pool. */
export function votePool(vote: PoolVoteDTO): Pool | undefined {
  const option = db.prepare(`SELECT id FROM pool_option WHERE id = ?`).get(vote.poolOptionId) as
    | { id: number }
    | undefined;
  if (!option) return undefined;

  const existingVote = db
    .prepare(`SELECT id FROM pool_sender WHERE poolOptionId = ? AND senderId = ?`)
    .get(option.id, vote.senderId) as { id: number } | undefined;

  if (existingVote) {
    db.prepare(`DELETE FROM pool_sender WHERE id = ?`).run(existingVote.id);
  } else {
    db.prepare(`INSERT INTO pool_sender (name, senderId, poolOptionId) VALUES (?, ?, ?)`).run(
      vote.sender,
      vote.senderId,
      option.id,
    );
  }

  return getPoolById(vote.poolId);
}

/**
 * Adds an option. When the request says who is adding it (a player on the page, not the admin's
 * editor), that person's vote goes to the new option straight away.
 */
export function addPoolOption(data: { poolId: string | number; optionValue: string; senderId?: string; sender?: string }): Pool | undefined {
  const pool = getPoolById(data.poolId);
  const value = String(data.optionValue ?? "").trim();
  if (!pool || !value) return undefined;

  const optionId = Number(db.prepare(`INSERT INTO pool_option (value, poolId) VALUES (?, ?)`).run(value, pool.id).lastInsertRowid);
  if (data.senderId && data.sender) {
    db.prepare(`INSERT INTO pool_sender (name, senderId, poolOptionId) VALUES (?, ?, ?)`).run(String(data.sender), String(data.senderId), optionId);
  }
  return getPoolById(pool.id);
}

export function updatePool(
  poolId: string | number,
  name: string,
  description: string,
): Pool | undefined {
  if (name) {
    db.prepare(`UPDATE pool SET name = ? WHERE id = ?`).run(name, poolId);
  }
  // An empty string clears the description; only a missing value leaves it alone.
  if (typeof description === "string") {
    db.prepare(`UPDATE pool SET description = ? WHERE id = ?`).run(description, poolId);
  }
  return getPoolById(poolId);
}

export function updatePoolOption(
  poolId: string | number,
  poolOptionId: string | number,
  value: string,
): Pool | undefined {
  if (!value) {
    db.prepare(`DELETE FROM pool_option WHERE id = ?`).run(poolOptionId);
  } else {
    db.prepare(`UPDATE pool_option SET value = ? WHERE id = ?`).run(value, poolOptionId);
  }
  return getPoolById(poolId);
}

export function deletePool(poolId: string | number): void {
  db.prepare(`DELETE FROM pool WHERE id = ?`).run(poolId);
}
