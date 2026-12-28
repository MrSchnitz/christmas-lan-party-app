
export enum MessageType {
  CHAT = "CHAT",
  POOL = "POOL",
}

export interface Message<T = MessageType> {
  type: T;
}

export enum ChatMessageContentType {
  TEXT = "TEXT",
  GIF = "GIF",
}

export interface GifContentType {
  url?: string;
  width?: number;
  height?: number;
}

export type ChatMessageType = {
  id?: string;
  text: string;
  gif: GifContentType;
  date: string;
  sender: string;
  senderId: string;
  color: string;
  type: ChatMessageContentType;
};

export type PoolSenderType = {
  id: number;
  name: string;
  senderId: string;
};

export type PoolOptionType = {
  id: number;
  value: string;
  senders: PoolSenderType[];
};

export type PoolType = {
  id: string;
  name: string;
  description: string;
  date: string;
  options: PoolOptionType[];
};

export type PoolVote = {
  poolId: string;
  poolOptionId: string;
  senderId: string;
  sender: string;
};

export type GameNoteType = {
  id: string;
  gameName: string;
  content: string;
};

export const Types: ChatMessageType = {
  type: ChatMessageContentType.TEXT,
  text: "",
  gif: { url: "", height: 0, width: 0 },
  date: "",
  sender: "",
  color: "",
  senderId: "",
};

export function isChatMessageType(
  message: ChatMessageType | PoolType,
): message is ChatMessageType {
  return (message as ChatMessageType).text !== undefined;
}

export function isPoolType(
  message: ChatMessageType | PoolType,
): message is PoolType {
  return (message as PoolType).options !== undefined;
}

// ---- Added for the redesign ----

export type Theme = "christmas" | "casual";

export type Memo = {
  id: number;
  text: string;
  date: string;
  gifUrl?: string | null;
};

export type ServerEntry = {
  id?: number;
  game: string;
  address: string;
};

export type LibraryNode = {
  name: string;
  /** Relative to the games folder, starting with "/". */
  path: string;
  size: number;
  dir: boolean;
  children?: LibraryNode[];
};

export type LibraryGame = {
  /** Folder name; also the key game notes are stored under. */
  name: string;
  size: number;
  fileCount: number;
  cover: string | null;
  files: LibraryNode[];
};

export type Person = {
  senderId: string;
  name: string;
  color: string;
  canUpload: boolean;
  online: boolean;
};

/** Who may upload files and create folders: admins only, people the admin chose, or everyone. */
export type UploadMode = "admin" | "chosen" | "everyone";

export type TeamSetup = {
  game: string;
  mode: string;
  /** Players are person ids. */
  teams: { name: string; players: string[] }[];
};

/** cells holds one character per cell, row by row: "s" is a seat, "." is empty floor. */
export type SeatLayout = { cols: number; rows: number; cells: string };

export type Seats = {
  layout: SeatLayout | null;
  /** Person id → seat position "row:col". */
  assign: Record<string, string>;
};

export type DirectMessage = {
  id: number;
  fromId: string;
  toId: string;
  text: string | null;
  gifUrl: string | null;
  date: string;
};
