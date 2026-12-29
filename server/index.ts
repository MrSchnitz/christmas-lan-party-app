import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { createServer as createHttpsServer } from "https";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";
import { mkdirSync, readFileSync } from "fs";
import { gamesRouter, GAMES_FOLDER } from "./gamesRouter.ts";
import { authRouter } from "./authRouter.ts";
import { registerSockets } from "./sockets.ts";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

// HTTPS is switched on by pointing HTTPS_CERT and HTTPS_KEY at a certificate and its key.
// Browsers only allow notifications and clipboard access on HTTPS (or localhost).
const HTTPS_CERT = process.env.HTTPS_CERT;
const HTTPS_KEY = process.env.HTTPS_KEY;
const HTTPS_PORT = Number(process.env.HTTPS_PORT) || 443;
/** The name the certificate was issued for; plain-HTTP visitors are sent there. */
const PUBLIC_HOST = process.env.PUBLIC_HOST;
const useHttps = !!HTTPS_CERT && !!HTTPS_KEY;

mkdirSync(GAMES_FOLDER, { recursive: true });

const app = express();
app.use(express.json());
app.use("/games", gamesRouter);
app.use("/auth", authRouter);
// Settings the page needs. GIPHY asks for GIF searches to be made by the visitor's browser,
// so the key has to reach the page; it is not a secret.
app.get("/app-config", (_req, res) => res.json({ giphyKey: process.env.GIPHY_API_KEY || null }));

// The server the app and the sockets run on: HTTPS when a certificate is configured, plain HTTP otherwise.
const httpServer = useHttps
  ? createHttpsServer({ cert: readFileSync(HTTPS_CERT!), key: readFileSync(HTTPS_KEY!) }, app)
  : createServer(app);

const io = new Server(httpServer, {
  cors: { origin: "*" },
  maxHttpBufferSize: 5e6,
});
registerSockets(io);

if (isProduction) {
  const clientDir = path.join(dirname, "..", "dist", "client");
  app.use(express.static(clientDir));
  // The app has two pages; any other address a browser asks for goes to the home page.
  app.get("*", (req, res) => {
    if (req.path !== "/" && req.path.replace(/\/+$/, "") !== "/admin") {
      // Only page loads are redirected; a missing script or image stays a plain 404.
      if ((req.headers.accept ?? "").includes("text/html")) res.redirect("/");
      else res.status(404).end();
      return;
    }
    res.sendFile(path.join(clientDir, "index.html"));
  });
} else {
  // Dev: Vite runs as middleware inside this same server, so dev and prod
  // are both a single process on a single port (with HMR in dev).
  const { createServer: createViteServer } = await import("vite");
  // Vite's dev server refuses names it does not know. Let in the configured name
  // and the server's .local name, so the dev mode can be opened from other computers.
  const allowedHosts = [".local", ...(PUBLIC_HOST ? [PUBLIC_HOST] : [])];
  const vite = await createViteServer({
    server: { middlewareMode: true, hmr: { server: httpServer }, allowedHosts },
    appType: "spa",
  });
  app.use(vite.middlewares);
}

if (useHttps) {
  httpServer.listen(HTTPS_PORT, () => {
    const port = HTTPS_PORT === 443 ? "" : `:${HTTPS_PORT}`;
    console.log(
      `🎄 LAN party app (${isProduction ? "production" : "dev"}) running at https://${PUBLIC_HOST ?? "localhost"}${port}`,
    );
    console.log(`   games folder: ${GAMES_FOLDER}`);
  });
  // Anyone who types the address without https:// lands on the secure one.
  createServer((req, res) => {
    const host = PUBLIC_HOST ?? (req.headers.host ?? "localhost").replace(/:\d+$/, "");
    const port = HTTPS_PORT === 443 ? "" : `:${HTTPS_PORT}`;
    res.writeHead(302, { Location: `https://${host}${port}${req.url ?? "/"}` });
    res.end();
  }).listen(PORT, () => console.log(`   http on port ${PORT} redirects to https`));
} else {
  httpServer.listen(PORT, () => {
    console.log(
      `🎄 LAN party app (${isProduction ? "production" : "dev"}) running at http://localhost:${PORT}`,
    );
    console.log(`   games folder: ${GAMES_FOLDER}`);
  });
}
