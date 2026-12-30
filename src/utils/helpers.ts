import Cookies from "js-cookie";
import { v4 as uuid } from "uuid";
import SocketAPI from "../services/SocketAPI";
import { t } from "../i18n";

export const cChatCookies = {
  nick: "nick",
  uuid: "uuid",
  color: "color",
  adminMode: "adminMode",
};

// Who this browser is stays remembered after the browser is closed, so people do not come back as someone new.
const KEEP = { expires: 365 };
const ADOPTED_KEY = "adoptedAs";

/**
 * The server found that this device already has a person: this browser becomes that person.
 * The page is loaded again so that everything starts from the right identity.
 */
export const adoptIdentity = (person: { senderId: string; sender: string; color: string }) => {
  Cookies.set(cChatCookies.uuid, person.senderId, KEEP);
  Cookies.set(cChatCookies.nick, person.sender, KEEP);
  Cookies.set(cChatCookies.color, person.color, KEEP);
  try {
    sessionStorage.setItem(ADOPTED_KEY, person.sender);
  } catch {
    /* without storage there is just no note after the reload */
  }
  window.location.reload();
};

/** The name taken over just before this page load, once. */
export const takeAdoptedName = (): string | null => {
  try {
    const name = sessionStorage.getItem(ADOPTED_KEY);
    sessionStorage.removeItem(ADOPTED_KEY);
    return name;
  } catch {
    return null;
  }
};

export const handleSetNick = (nick: string) => {
  Cookies.set(cChatCookies.nick, nick, KEEP);

  if (!Cookies.get(cChatCookies.color)) {
    handleSetUserColor();
  }

  if (!Cookies.get(cChatCookies.uuid)) {
    Cookies.set(cChatCookies.uuid, uuid(), KEEP);
  }

  SocketAPI.handleChangeNameOrColor({
    color: getUserColor(),
    senderId: getUUID(),
    sender: getNick(),
  });
};

/** Stops this browser being the admin. */
export const forgetAdmin = () => Cookies.remove(cChatCookies.adminMode);

/** Signs this browser out of the party. Its id and colour stay, so joining again brings the same person back. */
export const forgetNick = () => Cookies.remove(cChatCookies.nick);

export const handleSetUserColor = (color: string = "#C10C06") => {
  Cookies.set(cChatCookies.color, color, KEEP);
};

export const getNick = () => {
  return !!Cookies.get(cChatCookies.nick)
    ? Cookies.get(cChatCookies.nick)!.toString()
    : "";
};

export const getUserColor = () => {
  return !!Cookies.get(cChatCookies.color)
    ? Cookies.get(cChatCookies.color)!.toString()
    : "";
};

export const getUUID = () => {
  return !!Cookies.get(cChatCookies.uuid)
    ? Cookies.get(cChatCookies.uuid)!.toString()
    : "";
};

export const getAdminMode = () => {
  return !!Cookies.get(cChatCookies.adminMode)
    ? Cookies.get(cChatCookies.adminMode)
    : "";
};

export function getFontColor(hexcolor: string) {
  // If a leading # is provided, remove it
  if (hexcolor.slice(0, 1) === "#") {
    hexcolor = hexcolor.slice(1);
  }

  // If a three-character hexcode, make six-character
  if (hexcolor.length === 3) {
    hexcolor = hexcolor
      .split("")
      .map(function (hex) {
        return hex + hex;
      })
      .join("");
  }

  // Convert to RGB value
  let r = parseInt(hexcolor.substr(0, 2), 16);
  let g = parseInt(hexcolor.substr(2, 2), 16);
  let b = parseInt(hexcolor.substr(4, 2), 16);

  // Get YIQ ratio
  let yiq = (r * 299 + g * 587 + b * 114) / 1000;

  // Check contrast
  return yiq >= 128 ? "black" : "white";
}


// ---- Added for the redesign ----

/** The twelve colours offered when joining the chat. */
export const PALETTE = [
  "#C10C06", "#e91e63", "#9c27b0", "#3f51b5", "#2196f3", "#00bcd4",
  "#009688", "#4caf50", "#8bc34a", "#ffeb3b", "#ff9800", "#795548",
];

/** Text colour that stays readable on a person's colour. */
export const inkOn = (hex: string) => (getFontColor(hex || "#888888") === "black" ? "#111" : "#fff");

export const hasJoined = () => !!getNick() && !!getUUID();

export function formatSize(bytes: number) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** i;
  return `${value >= 100 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}

/** HH:MM for today, otherwise with the day in front. */
export function formatTime(date: string) {
  const d = new Date(date);
  if (isNaN(d.getTime())) return "";
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return d.toDateString() === new Date().toDateString() ? time : `${d.getDate()}. ${d.getMonth() + 1}. ${time}`;
}

/** Folder names like "call-of-duty-2" read as "Call Of Duty 2"; anything else is shown as typed. */
export function gameTitle(name: string) {
  if (/\s/.test(name) || !name.includes("-")) return name;
  return name.split("-").filter(Boolean).map((part) => part[0].toUpperCase() + part.slice(1)).join(" ");
}

export const pageTitle = (theme: string) => {
  const year = import.meta.env.VITE_YEAR ? ` ${import.meta.env.VITE_YEAR}` : "";
  return (theme === "casual" ? t("titleCasual") : t("titleChristmas")) + year;
};

/** Markdown marks removed, for places that can only show plain text (system notifications). */
export const plainText = (text: string | null | undefined) =>
  (text ?? "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+])\s+/gm, "")
    .replace(/\*\*|__|~~|`/g, "")
    .replace(/\*(\S[^*\n]*)\*/g, "$1")
    .trim();
