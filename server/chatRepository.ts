import { db } from "./db.ts";
import { getPools } from "./poolRepository.ts";

export interface GifRow {
  id: number;
  url: string;
  height: number;
  width: number;
}

export interface ChatMessage {
  id?: number;
  type: string;
  color: string;
  date: string;
  sender: string;
  senderId: string;
  text?: string | null;
  gif?: GifRow | null;
}

function mapMessageRow(row: any): ChatMessage {
  return {
    id: row.id,
    type: row.type,
    color: row.color,
    date: row.date,
    sender: row.sender,
    senderId: row.senderId,
    text: row.text,
    gif: row.gifId
      ? {
          id: row.gifId,
          url: row.gifUrl,
          height: row.gifHeight,
          width: row.gifWidth,
        }
      : null,
  };
}

export function getChatMessages(): ChatMessage[] {
  const rows = db
    .prepare(
      `SELECT m.*, g.url AS gifUrl, g.height AS gifHeight, g.width AS gifWidth
       FROM chat_message m
       LEFT JOIN gif g ON g.id = m.gifId
       ORDER BY m.id`,
    )
    .all();
  return rows.map(mapMessageRow);
}

/** Chat messages and pools merged into one chronological feed (same as the old ChatService.getMessages). */
export function getMessages(): unknown[] {
  return [...getChatMessages(), ...getPools()].sort(
    (a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
}

export function saveMessage(message: ChatMessage): ChatMessage {
  let gifId: number | null = null;
  let gif: GifRow | null = null;

  if (message.gif && message.gif.url) {
    const result = db
      .prepare(`INSERT INTO gif (url, height, width) VALUES (?, ?, ?)`)
      .run(message.gif.url, message.gif.height ?? 0, message.gif.width ?? 0);
    gifId = Number(result.lastInsertRowid);
    gif = { id: gifId, url: message.gif.url, height: message.gif.height ?? 0, width: message.gif.width ?? 0 };
  }

  const result = db
    .prepare(
      `INSERT INTO chat_message (type, color, date, sender, senderId, text, gifId)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      message.type,
      message.color,
      message.date,
      message.sender,
      message.senderId,
      message.text ?? null,
      gifId,
    );

  return {
    ...message,
    id: Number(result.lastInsertRowid),
    gif,
  };
}

export function changeNameOrColor(data: { color: string; sender: string; senderId: string }): void {
  db.prepare(`UPDATE chat_message SET sender = ?, color = ? WHERE senderId = ?`).run(
    data.sender,
    data.color,
    data.senderId,
  );
}

/** Who wrote a message, to check that someone deleting it is its author. */
export function messageSender(messageId: string | number): string | undefined {
  return (db.prepare(`SELECT senderId FROM chat_message WHERE id = ?`).get(messageId) as { senderId: string } | undefined)?.senderId;
}

export function deleteMessage(messageId: string | number): void {
  db.prepare(`DELETE FROM chat_message WHERE id = ?`).run(messageId);
}

export function clearChat(): void {
  db.transaction(() => {
    db.prepare(`DELETE FROM chat_message`).run();
    db.prepare(`DELETE FROM gif`).run();
  })();
}
