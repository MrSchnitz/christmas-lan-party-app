import { Router } from "express";
import multer from "multer";
import AdmZip from "adm-zip";
import { createReadStream } from "fs";
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from "fs/promises";
import path, { join } from "path";
import type { NextFunction, Request, Response } from "express";
import { db } from "./db.ts";
import { mayUpload } from "./stateRepository.ts";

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

// The same switch the pages use: a browser with the adminMode cookie is an admin.
const isAdmin = (req: Request) => !!cookie(req, "adminMode");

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
      const zipName = `${requestedPath.split("/").pop()}.zip`;
      const zip = new AdmZip();
      zip.addLocalFolder(fullPath);
      res.set("Content-Type", "application/octet-stream");
      res.set("Content-Disposition", `attachment; filename=${zipName}`);
      res.send(zip.toBuffer());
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

gamesRouter.post("/upload", requireUpload, upload.single("file"), (_req, res) => {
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

gamesRouter.put("/delete", requireAdmin, async (req, res) => {
  try {
    await rm(safeGamesPath(String(req.query.path ?? "")), { recursive: true, force: true });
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
}

async function readTree(dirPath: string, relPath: string): Promise<LibraryNode[]> {
  const entries = await readdir(dirPath, { withFileTypes: true });
  const nodes = await Promise.all(
    entries
      .filter((entry) => !entry.name.startsWith(".") && !(entry.isDirectory() && entry.name.startsWith("_")))
      .map(async (entry): Promise<LibraryNode> => {
        const full = join(dirPath, entry.name);
        const rel = `${relPath}/${entry.name}`;
        if (entry.isDirectory()) {
          const children = await readTree(full, rel);
          return { name: entry.name, path: rel, dir: true, children, size: children.reduce((sum, c) => sum + c.size, 0) };
        }
        return { name: entry.name, path: rel, dir: false, size: (await lstat(full)).size };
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

gamesRouter.get("/library", async (_req, res) => {
  try {
    const entries = (await readdir(GAMES_FOLDER, { withFileTypes: true })).filter(
      (entry) => entry.isDirectory() && !entry.name.startsWith("."),
    );
    const games = await Promise.all(
      entries.map(async (entry) => {
        const gameDir = join(GAMES_FOLDER, entry.name);
        const files = await readTree(gameDir, `/${entry.name}`);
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
    }
    res.json(true);
  } catch (e) {
    console.error("Rename error", e);
    res.status(400).json(false);
  }
});

// GAME NOTES
gamesRouter.get("/game-note", (_req, res) => {
  res.json(db.prepare(`SELECT * FROM game_note ORDER BY id`).all());
});

gamesRouter.post("/game-note", (req, res) => {
  try {
    const { gameName, content } = req.body;
    db.prepare(`INSERT INTO game_note (gameName, content) VALUES (?, ?)`).run(gameName, content);
    res.json(true);
  } catch (e) {
    console.log("Save game note error", e);
    res.status(500).json(false);
  }
});

gamesRouter.put("/game-note", (req, res) => {
  try {
    const { noteId, content } = req.body;
    db.prepare(`UPDATE game_note SET content = ? WHERE id = ?`).run(content, noteId);
    res.json(true);
  } catch (e) {
    console.log("Update game note error", e);
    res.status(500).json(false);
  }
});

gamesRouter.delete("/game-note", requireAdmin, (req, res) => {
  const result = db.prepare(`DELETE FROM game_note WHERE id = ?`).run(req.query.noteId);
  res.json({ raw: [], affected: result.changes });
});
