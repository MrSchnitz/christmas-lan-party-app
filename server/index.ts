import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";
import { mkdirSync } from "fs";
import { gamesRouter, GAMES_FOLDER } from "./gamesRouter.ts";
import { registerSockets } from "./sockets.ts";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

mkdirSync(GAMES_FOLDER, { recursive: true });

const app = express();
app.use(express.json());
app.use("/games", gamesRouter);

const httpServer = createServer(app);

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
  const vite = await createViteServer({
    server: { middlewareMode: true, hmr: { server: httpServer } },
    appType: "spa",
  });
  app.use(vite.middlewares);
}

httpServer.listen(PORT, () => {
  console.log(
    `🎄 LAN party app (${isProduction ? "production" : "dev"}) running at http://localhost:${PORT}`,
  );
  console.log(`   games folder: ${GAMES_FOLDER}`);
});
