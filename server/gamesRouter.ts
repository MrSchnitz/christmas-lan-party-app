import { Router } from "express";
import multer from "multer";
import { ZipFile } from "yazl";
import { createReadStream } from "fs";
import type { ReadStream } from "fs";
import { lstat, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "fs/promises";
import path, { join } from "path";
import type { NextFunction, Request, Response } from "express";
import { db } from "./db.ts";
import { mayUpload } from "./stateRepository.ts";
import { isAdminCookie } from "./admin.ts";

export const GAMES_FOLDER = process.env.GAMES_FOLDER || join(process.cwd(), "games");

/** Resolves a user-supplied path inside GAMES_FOLDER, refusing attempts to escape it. */
function safeGamesPath(userPath: string): string {
  const resolved = path.resolve(GAMES_FOLDER, "." + path.sep + userPath);
  if (resolved !== GAMES_FOLDER && !resolved.startsWith(GAMES_FOLDER + path.sep)) {
    throw new Error("Invalid path");
  }
  return resolved;
}

function getPathFileName(dirPath: string, fileName: string): string {
  return `${dirPath}/${fileName}`.replace(GAMES_FOLDER, "");
}

async function getNestedFolderStructure(
  dirPath: string,
): Promise<Array<Record<string, any> | string>> {
  const dir = await readdir(dirPath, { withFileTypes: true });
  return Promise.all(
    dir.map(async (file) => {
      if (file.isDirectory()) {
        // Folders prefixed with "_" hold a single image shown as the game cover.
        if (file.name.startsWith("_")) {
          const imgDir = await readdir(`${dirPath}/${file.name}`, { withFileTypes: true });
          const img = await readFile(`${dirPath}/${file.name}/${imgDir[0].name}`, "base64");
          return { [file.name]: `data:image/png;base64,${img}` };
        }
        return {
          [getPathFileName(dirPath, file.name)]: await getNestedFolderStructure(
            `${dirPath}/${file.name}`,
          ),
        };
      }
      if (file.name.startsWith(".")) {
        return "";
      }
      return getPathFileName(dirPath, file.name);
    }),
  );
}

async function getFolderStructure(): Promise<Record<string, any> | null> {
  try {
    const dir = await readdir(GAMES_FOLDER, { withFileTypes: true });
    const data = await Promise.all(
      dir.map(async (file): Promise<[string, any] | []> => {
        if (file.isDirectory()) {
          const folder = await getNestedFolderStructure(`${GAMES_FOLDER}/${file.name}`);
          return [
            file.name,
            folder.filter(Boolean).sort((a) => (typeof a === "object" ? -1 : 1)),
          ];
        }
        return [];
      }),
    );
    return Object.fromEntries(data.filter((entry) => entry.length));
  } catch (e) {
    return null;
  }
}

function cookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

// The admin is whoever signed in with ADMIN_PASSWORD, or, when none is set, any browser with the adminMode cookie.
const isAdmin = (req: Request) => isAdminCookie(req.headers.cookie);

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (isAdmin(req)) return next();
  res.status(403).json(false);
}

/** Admins always; other people according to the upload setting and their own permission. */
function requireUpload(req: Request, res: Response, next: NextFunction) {
  if (isAdmin(req) || mayUpload(cookie(req, "uuid"))) return next();
  res.status(403).json(false);
}

const storage = multer.diskStorage({
  destination: (req, _file, callback) => {
    const folderPath = req.query?.folderPath;
    if (!folderPath) {
      callback(new Error("Folder path not specified!"), "");
      return;
    }
    try {
      callback(null, safeGamesPath(String(folderPath)));
    } catch (e) {
      callback(e as Error, "");
    }
  },
  filename: (_req, file, callback) => {
    callback(null, file.originalname);
  },
});
const upload = multer({ storage });

interface ZipItem {
  full: string;
  /** Path inside the zip, with "/" between the parts. */
  rel: string;
  dir: boolean;
  size: number;
  mtime: Date;
  mode: number;
}

/** Everything in a folder, in the order it goes into the zip. Empty folders are kept. */
async function listForZip(dirPath: string, relPath = "", items: ZipItem[] = []): Promise<ZipItem[]> {
  const entries = (await readdir(dirPath, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = join(dirPath, entry.name);
    const rel = relPath ? `${relPath}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      const before = items.length;
      await listForZip(full, rel, items);
      if (items.length === before) {
        const info = await lstat(full);
        items.push({ full, rel, dir: true, size: 0, mtime: info.mtime, mode: info.mode });
      }
      continue;
    }
    // A link to a file is followed; anything else that is not a file is left out.
    const info = await stat(full).catch(() => null);
    if (info?.isFile()) items.push({ full, rel, dir: false, size: info.size, mtime: info.mtime, mode: info.mode });
  }
  return items;
}

/**
 * Sends a folder as a zip without holding it in memory: files are read one at a time
 * and written straight into the response. Nothing is compressed (games rarely shrink,
 * and it keeps the server fast), so the size is known up front and the browser can
 * show progress.
 */
async function sendFolderAsZip(res: Response, folderPath: string, zipName: string) {
  const items = await listForZip(folderPath);
  const zip = new ZipFile();
  let reading: ReadStream | null = null;
  let finished = false;

  const stop = (err?: unknown) => {
    if (finished) return;
    finished = true;
    if (err) console.log("Zip download error", err);
    reading?.destroy();
    zip.outputStream.unpipe(res);
    // Cutting the connection makes the browser report a failed download instead of
    // keeping a zip that ends too early.
    if (!res.writableEnded) res.destroy();
  };

  for (const item of items) {
    if (item.dir) {
      zip.addEmptyDirectory(item.rel, { mtime: item.mtime, mode: item.mode });
      continue;
    }
    zip.addReadStreamLazy(item.rel, { size: item.size, mtime: item.mtime, mode: item.mode, compress: false }, (cb) => {
      if (finished) return;
      reading = createReadStream(item.full);
      reading.on("error", stop);
      cb(null, reading);
    });
  }

  zip.on("error", stop);
  res.on("close", () => stop());
  res.on("finish", () => { finished = true; });

  res.attachment(zipName);
  res.set("Content-Type", "application/octet-stream");
  // The library's type definitions leave out the size the callback receives.
  const start = (totalSize: number) => {
    if (finished) return;
    if (totalSize >= 0) res.set("Content-Length", String(totalSize));
    zip.outputStream.pipe(res);
  };
  zip.end({ forceZip64Format: false, comment: "" }, start as () => void);
}

export const gamesRouter = Router();

gamesRouter.get("/files-structure", async (_req, res) => {
  res.json(await getFolderStructure());
});

gamesRouter.get("/", async (req, res) => {
  try {
    const requestedPath = String(req.query.path ?? "");
    const fullPath = safeGamesPath(requestedPath);
    const stats = await lstat(fullPath);

    if (stats.isDirectory()) {
      const zipName = `${path.basename(fullPath)}.zip`;
      await sendFolderAsZip(res, fullPath, zipName);
    } else {
      res.download(fullPath, requestedPath.split("/").pop()!);
    }
  } catch (e) {
    console.log("Download error", e);
    res.status(500).end();
  }
});

gamesRouter.put("/", (req, res) => {
  try {
    const fullPath = safeGamesPath(String(req.body.gamePath ?? ""));
    res.set("Content-Type", "application/octet-stream");
    createReadStream(fullPath).pipe(res);
  } catch (e) {
    res.status(500).end();
  }
});

/** A file's path the way the library lists it: relative to the games folder, starting with "/". */
const libraryPath = (fullPath: string) => "/" + path.relative(GAMES_FOLDER, fullPath).split(path.sep).join("/");

// Who uploaded what, so that people can delete their own files.
const uploads = {
  record: (filePath: string, senderId: string) =>
    db.prepare(`INSERT INTO upload (path, senderId) VALUES (?, ?) ON CONFLICT(path) DO UPDATE SET senderId = excluded.senderId`).run(filePath, senderId),
  owner: (filePath: string) => (db.prepare(`SELECT senderId FROM upload WHERE path = ?`).get(filePath) as { senderId: string } | undefined)?.senderId,
  of: (senderId: string) => new Set((db.prepare(`SELECT path FROM upload WHERE senderId = ?`).all(senderId) as { path: string }[]).map((row) => row.path)),
  /** Forgets a deleted file, or everything inside a deleted folder. */
  forget: (deletedPath: string) =>
    db.prepare(`DELETE FROM upload WHERE path = ? OR substr(path, 1, length(?)) = ?`).run(deletedPath, deletedPath + "/", deletedPath + "/"),
  /** Keeps the records pointing at the right files when a game folder is renamed. */
  move: (from: string, to: string) =>
    db.prepare(`UPDATE upload SET path = ? || substr(path, length(?) + 1) WHERE substr(path, 1, length(?)) = ?`).run(to + "/", from + "/", from + "/", from + "/"),
};

gamesRouter.post("/upload", requireUpload, upload.single("file"), (req, res) => {
  const senderId = cookie(req, "uuid");
  if (req.file && senderId) uploads.record(libraryPath(req.file.path), senderId);
  res.status(201).end();
});

gamesRouter.put("/create-folder", requireUpload, async (req, res) => {
  try {
    await mkdir(safeGamesPath(String(req.query.path ?? "")), { recursive: true });
    res.json(true);
  } catch (e) {
    console.error("Error creating folder", e);
    res.status(500).json(false);
  }
});

// Admins delete anything. Other people delete only a file they uploaded themselves.
gamesRouter.put("/delete", async (req, res) => {
  try {
    const fullPath = safeGamesPath(String(req.query.path ?? ""));
    const target = libraryPath(fullPath);
    if (!isAdmin(req)) {
      const senderId = cookie(req, "uuid");
      const own = !!senderId && uploads.owner(target) === senderId && (await lstat(fullPath)).isFile();
      if (!own) {
        res.status(403).json(false);
        return;
      }
    }
    await rm(fullPath, { recursive: true, force: true });
    uploads.forget(target);
    res.json(true);
  } catch (e) {
    console.error("Error deleting", e);
    res.json(false);
  }
});

// LIBRARY — the games as a tree with sizes, for the redesigned pages.
export interface LibraryNode {
  name: string;
  /** Path relative to the games folder, starting with "/" (the form the download endpoint takes). */
  path: string;
  size: number;
  dir: boolean;
  children?: LibraryNode[];
  /** Set on files the asking visitor uploaded. */
  mine?: boolean;
}

async function readTree(dirPath: string, relPath: string, mine: Set<string>): Promise<LibraryNode[]> {
  const entries = await readdir(dirPath, { withFileTypes: true });
  const nodes = await Promise.all(
    entries
      .filter((entry) => !entry.name.startsWith(".") && !(entry.isDirectory() && entry.name.startsWith("_")))
      .map(async (entry): Promise<LibraryNode> => {
        const full = join(dirPath, entry.name);
        const rel = `${relPath}/${entry.name}`;
        if (entry.isDirectory()) {
          const children = await readTree(full, rel, mine);
          return { name: entry.name, path: rel, dir: true, children, size: children.reduce((sum, c) => sum + c.size, 0) };
        }
        return { name: entry.name, path: rel, dir: false, size: (await lstat(full)).size, ...(mine.has(rel) ? { mine: true } : {}) };
      }),
  );
  // Folders first, then by name.
  return nodes.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
}

/** The file inside a game's "_…" folder that serves as its cover, if any. */
async function findCover(gameDir: string): Promise<string | null> {
  const entries = await readdir(gameDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && entry.name.startsWith("_")) {
      const images = (await readdir(join(gameDir, entry.name))).filter((name) => !name.startsWith("."));
      if (images.length) return join(gameDir, entry.name, images[0]);
    }
  }
  return null;
}

const countFiles = (nodes: LibraryNode[]): number =>
  nodes.reduce((sum, node) => sum + (node.dir ? countFiles(node.children ?? []) : 1), 0);

gamesRouter.get("/library", async (req, res) => {
  try {
    // Files this visitor uploaded are marked, so the page can offer them a delete button.
    const senderId = cookie(req, "uuid");
    const mine = senderId ? uploads.of(senderId) : new Set<string>();
    const entries = (await readdir(GAMES_FOLDER, { withFileTypes: true })).filter(
      (entry) => entry.isDirectory() && !entry.name.startsWith("."),
    );
    const games = await Promise.all(
      entries.map(async (entry) => {
        const gameDir = join(GAMES_FOLDER, entry.name);
        const files = await readTree(gameDir, `/${entry.name}`, mine);
        const cover = await findCover(gameDir);
        return {
          name: entry.name,
          size: files.reduce((sum, node) => sum + node.size, 0),
          fileCount: countFiles(files),
          // The modified time busts the browser cache when the cover is replaced.
          cover: cover ? `/games/cover?game=${encodeURIComponent(entry.name)}&v=${Math.round((await lstat(cover)).mtimeMs)}` : null,
          files,
        };
      }),
    );
    res.json(games.sort((a, b) => a.name.localeCompare(b.name)));
  } catch (e) {
    console.error("Library error", e);
    res.status(500).json([]);
  }
});

const isGameName = (name: string) => !!name && !/[\\/]/.test(name) && !name.startsWith(".") && !name.startsWith("_");

gamesRouter.get("/cover", async (req, res) => {
  try {
    const game = String(req.query.game ?? "");
    if (!isGameName(game)) throw new Error("Invalid game");
    const cover = await findCover(safeGamesPath(game));
    if (!cover) {
      res.status(404).end();
      return;
    }
    res.sendFile(cover);
  } catch (e) {
    res.status(404).end();
  }
});

const coverUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

gamesRouter.post("/cover", requireAdmin, coverUpload.single("file"), async (req, res) => {
  try {
    const game = String(req.query.game ?? "");
    if (!isGameName(game) || !req.file || !req.file.mimetype.startsWith("image/")) throw new Error("Invalid cover");
    const gameDir = safeGamesPath(game);
    const coverDir = join(gameDir, "_cover");
    // Only the previous cover image is replaced; game files are never touched.
    const previous = await findCover(gameDir);
    if (previous) await rm(previous, { force: true });
    await mkdir(coverDir, { recursive: true });
    await writeFile(join(coverDir, `cover${path.extname(req.file.originalname).toLowerCase() || ".png"}`), req.file.buffer);
    res.status(201).json(true);
  } catch (e) {
    console.error("Cover upload error", e);
    res.status(400).json(false);
  }
});

gamesRouter.put("/rename", requireAdmin, async (req, res) => {
  try {
    const from = String(req.body.from ?? "");
    const to = String(req.body.to ?? "").trim();
    if (!isGameName(from) || !isGameName(to)) throw new Error("Invalid name");
    if (from !== to) {
      const target = safeGamesPath(to);
      if (await lstat(target).then(() => true, () => false)) {
        res.status(409).json(false);
        return;
      }
      await rename(safeGamesPath(from), target);
      db.prepare(`UPDATE game_note SET gameName = ? WHERE gameName = ?`).run(to, from);
      uploads.move(`/${from}`, `/${to}`);
    }
    res.json(true);
  } catch (e) {
    console.error("Rename error", e);
    res.status(400).json(false);
  }
});

// GAME NOTES
// The author's id stays on the server; the page only learns which tips are the visitor's own.
gamesRouter.get("/game-note", (req, res) => {
  const senderId = cookie(req, "uuid");
  const notes = db.prepare(`SELECT id, gameName, content, senderId FROM game_note ORDER BY position IS NULL, position, id`).all() as { id: number; gameName: string; content: string; senderId: string | null }[];
  res.json(notes.map(({ senderId: author, ...note }) => (senderId && author === senderId ? { ...note, mine: true } : note)));
});

gamesRouter.post("/game-note", (req, res) => {
  try {
    const { gameName, content } = req.body;
    db.prepare(`INSERT INTO game_note (gameName, content, senderId) VALUES (?, ?, ?)`).run(gameName, content, cookie(req, "uuid") ?? null);
    res.json(true);
  } catch (e) {
    console.log("Save game note error", e);
    res.status(500).json(false);
  }
});

// The admin puts a game's tips in order: the ids in the order they should show.
gamesRouter.put("/game-note/order", requireAdmin, (req, res) => {
  try {
    const gameName = String(req.body?.gameName ?? "");
    const ids: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const place = db.prepare(`UPDATE game_note SET position = ? WHERE id = ? AND gameName = ?`);
    db.transaction(() => ids.forEach((id, index) => place.run(index, String(id), gameName)))();
    res.json(true);
  } catch (e) {
    console.log("Reorder game notes error", e);
    res.status(500).json(false);
  }
});

// Admins edit any tip, other people only the ones they wrote.
gamesRouter.put("/game-note", (req, res) => {
  try {
    const senderId = cookie(req, "uuid");
    const content = String(req.body?.content ?? "").trim();
    const note = db.prepare(`SELECT senderId FROM game_note WHERE id = ?`).get(req.body?.noteId) as { senderId: string | null } | undefined;
    if (!note || !content) {
      res.status(400).json(false);
      return;
    }
    if (!isAdmin(req) && !(senderId && note.senderId === senderId)) {
      res.status(403).json(false);
      return;
    }
    db.prepare(`UPDATE game_note SET content = ? WHERE id = ?`).run(content, req.body.noteId);
    res.json(true);
  } catch (e) {
    console.log("Update game note error", e);
    res.status(500).json(false);
  }
});

// Admins delete any tip, other people only the ones they wrote.
gamesRouter.delete("/game-note", (req, res) => {
  const senderId = cookie(req, "uuid");
  const note = db.prepare(`SELECT senderId FROM game_note WHERE id = ?`).get(req.query.noteId) as { senderId: string | null } | undefined;
  if (!isAdmin(req) && !(senderId && note?.senderId === senderId)) {
    res.status(403).json(false);
    return;
  }
  const result = db.prepare(`DELETE FROM game_note WHERE id = ?`).run(req.query.noteId);
  res.json({ raw: [], affected: result.changes });
});
