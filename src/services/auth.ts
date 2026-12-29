import { SERVER_API } from "../config/endpoints";

export type AuthStatus = {
  /** This browser is signed in as the admin. */
  admin: boolean;
  /** The server has an admin password, so the admin page can offer a sign-in. */
  password: boolean;
};

let statusRequest: Promise<AuthStatus | null> | null = null;

/** Asked once per page load; null when the server could not be reached. */
export const getAuthStatus = () =>
  (statusRequest ??= fetch(`${SERVER_API}/auth/status`)
    .then((response) => (response.ok ? (response.json() as Promise<AuthStatus>) : null))
    .catch(() => null));

/** Signs in with the admin password. The server answers with the cookie that marks this browser as the admin. */
export async function adminLogin(password: string): Promise<"ok" | "wrong" | "wait" | "failed"> {
  try {
    const response = await fetch(`${SERVER_API}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (response.ok) return "ok";
    return response.status === 401 ? "wrong" : response.status === 429 ? "wait" : "failed";
  } catch {
    return "failed";
  }
}
