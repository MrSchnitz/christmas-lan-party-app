import { Router } from "express";
import { ADMIN_COOKIE, ADMIN_COOKIE_DAYS, adminToken, isAdminCookie, passwordMatches, passwordRequired } from "./admin.ts";

export const authRouter = Router();

// Guessing is slowed down: every wrong password costs a pause, and after a run of them
// the address has to wait. Kept in memory; a restart clears it.
const MAX_FAILURES = 8;
const WINDOW_MS = 10 * 60 * 1000;
const failures = new Map<string, number[]>();
const recentFailures = (who: string) => {
  const recent = (failures.get(who) ?? []).filter((at) => Date.now() - at < WINDOW_MS);
  failures.set(who, recent);
  return recent;
};

/** What the page needs to know: whether this browser is the admin, and whether a password can be entered. */
authRouter.get("/status", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ admin: isAdminCookie(req.headers.cookie), password: passwordRequired() });
});

authRouter.post("/login", (req, res) => {
  const who = req.ip ?? "unknown";
  if (!passwordRequired()) {
    res.status(404).json({ ok: false });
    return;
  }
  if (recentFailures(who).length >= MAX_FAILURES) {
    res.status(429).json({ ok: false });
    return;
  }
  if (!passwordMatches(req.body?.password)) {
    recentFailures(who).push(Date.now());
    setTimeout(() => res.status(401).json({ ok: false }), 700);
    return;
  }
  failures.delete(who);
  res.cookie(ADMIN_COOKIE, adminToken(), {
    maxAge: ADMIN_COOKIE_DAYS * 24 * 60 * 60 * 1000,
    sameSite: "lax",
    secure: req.secure,
    path: "/",
  });
  res.json({ ok: true });
});
