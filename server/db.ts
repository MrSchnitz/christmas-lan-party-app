import Database from "better-sqlite3";
import path from "path";

const DB_FILE = process.env.DB_FILE || path.join(process.cwd(), "lan-party-db");

export const db = new Database(DB_FILE);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// Schema is identical to the one the old NestJS/TypeORM backend generated,
// so an existing `lan-party-db` file keeps working as-is.
db.exec(`
  CREATE TABLE IF NOT EXISTS "gif" (
    "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    "url" varchar NOT NULL,
    "height" integer NOT NULL,
    "width" integer NOT NULL
  );
  CREATE TABLE IF NOT EXISTS "chat_message" (
    "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    "type" varchar NOT NULL,
    "color" varchar NOT NULL,
    "date" varchar NOT NULL,
    "sender" varchar NOT NULL,
    "senderId" varchar NOT NULL,
    "text" varchar,
    "gifId" integer,
    CONSTRAINT "REL_34e26602b2641ef03ade77a99f" UNIQUE ("gifId"),
    CONSTRAINT "FK_34e26602b2641ef03ade77a99ff" FOREIGN KEY ("gifId") REFERENCES "gif" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
  );
  CREATE TABLE IF NOT EXISTS "pool" (
    "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    "name" varchar NOT NULL,
    "description" varchar NOT NULL,
    "date" varchar NOT NULL
  );
  CREATE TABLE IF NOT EXISTS "pool_option" (
    "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    "value" varchar NOT NULL,
    "poolId" integer,
    CONSTRAINT "FK_e3a388cc8613726a53713e30651" FOREIGN KEY ("poolId") REFERENCES "pool" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
  );
  CREATE TABLE IF NOT EXISTS "pool_sender" (
    "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    "name" varchar NOT NULL,
    "senderId" varchar NOT NULL,
    "poolOptionId" integer,
    CONSTRAINT "FK_855285ed10a81e0d6f70030e4b3" FOREIGN KEY ("poolOptionId") REFERENCES "pool_option" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
  );
  CREATE TABLE IF NOT EXISTS "game_note" (
    "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    "gameName" varchar NOT NULL,
    "content" varchar NOT NULL
  );
  -- Added for the redesign. Additive only: the tables above are untouched.
  CREATE TABLE IF NOT EXISTS "memo" (
    "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    "text" varchar NOT NULL,
    "date" varchar NOT NULL
  );
  CREATE TABLE IF NOT EXISTS "server_entry" (
    "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    "game" varchar NOT NULL,
    "address" varchar NOT NULL,
    "position" integer NOT NULL
  );
  CREATE TABLE IF NOT EXISTS "person" (
    "senderId" varchar PRIMARY KEY NOT NULL,
    "name" varchar NOT NULL,
    "color" varchar NOT NULL,
    "canUpload" integer NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS "setting" (
    "key" varchar PRIMARY KEY NOT NULL,
    "value" varchar NOT NULL
  );
`);

// Columns added after a table first shipped. SQLite has no "ADD COLUMN IF NOT EXISTS", so look first.
function addColumn(table: string, column: string, definition: string) {
  const columns = db.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[];
  if (!columns.some((c) => c.name === column)) db.exec(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${definition}`);
}
addColumn("memo", "gifUrl", "varchar");
// Who wrote a tip and who uploaded a file, so that they can delete their own. Older tips have no author.
addColumn("game_note", "senderId", "varchar");
// The order the admin gave a game's tips. Tips without one (new ones) follow, oldest first.
addColumn("game_note", "position", "integer");
// The network address a person last joined from and when, for "one account per device".
addColumn("person", "address", "varchar");
addColumn("person", "seenAt", "integer");
db.exec(`CREATE TABLE IF NOT EXISTS "upload" ("path" varchar PRIMARY KEY NOT NULL, "senderId" varchar NOT NULL)`);

// Everyone who already chatted is known from the start; people who only voted have no colour on record.
db.exec(`
  INSERT OR IGNORE INTO person (senderId, name, color)
    SELECT senderId, sender, color FROM chat_message WHERE id IN (SELECT MAX(id) FROM chat_message GROUP BY senderId);
  INSERT OR IGNORE INTO person (senderId, name, color)
    SELECT senderId, name, '#607d8b' FROM pool_sender WHERE id IN (SELECT MAX(id) FROM pool_sender GROUP BY senderId);
`);
