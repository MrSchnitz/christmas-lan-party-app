import { createHash, createHmac, timingSafeEqual } from "crypto";

// Who is the admin.
//
// With ADMIN_PASSWORD set, the admin page asks for it once and the browser then carries a cookie
// with a token derived from the password. The token cannot be turned back into the password and
// cannot be made up without knowing it, so nothing in the page or its code gives the password away.
// Without ADMIN_PASSWORD the old convenience switch applies: any browser with the cookie is an admin.

export const ADMIN_COOKIE = "adminMode";
/** How long a browser stays signed in. Changing the password signs everyone out at once. */
export const ADMIN_COOKIE_DAYS = 180;

const password = () => process.env.ADMIN_PASSWORD ?? "";
export const passwordRequired = () => password() !== "";

/** Compares without leaking, through timing, how much of the value was right. */
function same(a: string, b: string): boolean {
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}

export const adminToken = () => createHmac("sha256", password()).update("lan-party-admin").digest("hex");

export const passwordMatches = (attempt: unknown) => passwordRequired() && typeof attempt === "string" && same(attempt, password());

export function cookieValue(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key !== name) continue;
    try {
      return decodeURIComponent(rest.join("="));
    } catch {
      return rest.join("=");
    }
  }
  return undefined;
}

/** Whether the browser that sent this Cookie header (a request or a socket's handshake) is the admin. */
export function isAdminCookie(header: string | undefined): boolean {
  const value = cookieValue(header, ADMIN_COOKIE);
  if (!value) return false;
  return passwordRequired() ? same(value, adminToken()) : true;
}
