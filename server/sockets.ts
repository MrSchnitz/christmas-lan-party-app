import type { Server, Socket } from "socket.io";
import {
  changeNameOrColor,
  clearChat,
  deleteMessage,
  getMessages,
  messageSender,
  saveMessage,
  type ChatMessage,
} from "./chatRepository.ts";
import {
  addPoolOption,
  deletePool,
  savePool,
  updatePool,
  updatePoolOption,
  votePool,
  type PoolCreateDTO,
  type PoolVoteDTO,
} from "./poolRepository.ts";

// Event names are identical to the old NestJS gateways so the client works unchanged.
import {
  addMemo,
  deleteMemo,
  getMemos,
  getPeople,
  getServers,
  getTheme,
  getUploadMode,
  saveServers,
  deletePerson,
  onePerDevice,
  personExists,
  personOnDevice,
  setCanUpload,
  setTheme,
  setUploadMode,
  upsertPerson,
  type ServerEntry,
} from "./stateRepository.ts";
import { isAdminCookie } from "./admin.ts";

import {
  assignSeat,
  clearSeats,
  deleteDm,
  getDms,
  getSeats,
  getTeamsDraft,
  getTeamsPublished,
  forgetPerson,
  publishTeams,
  unpublishTeams,
  saveDm,
  saveSeatLayout,
  saveTeamsDraft,
  setVote,
  takeSeat,
} from "./partyRepository.ts";

export const EVENTS = {
  teams: "teams",
  teamsDraft: "teamsDraft",
  teamsDraftSave: "teamsDraftSave",
  teamsPublish: "teamsPublish",
  teamsUnpublish: "teamsUnpublish",
  seats: "seats",
  seatLayoutSave: "seatLayoutSave",
  seatsClear: "seatsClear",
  seatTake: "seatTake",
  seatAssign: "seatAssign",
  dms: "dms",
  dm: "dm",
  dmSend: "dmSend",
  dmDelete: "dmDelete",
  dmDeleted: "dmDeleted",
  poolVoteAdmin: "poolVoteAdmin",
  state: "state",
  memos: "memos",
  memoUnpin: "memoUnpin",
  servers: "servers",
  serversSave: "serversSave",
  theme: "theme",
  themeSet: "themeSet",
  clearChat: "clearChat",
  hello: "hello",
  people: "people",
  personAllow: "personAllow",
  personRemove: "personRemove",
  identity: "identity",
  removed: "removed",
  uploads: "uploads",
  uploadsSet: "uploadsSet",
  bulkMessages: "bulkMessages",
  msgToServer: "msgToServer",
  msgToClient: "msgToClient",
  deleteMsg: "deleteMsg",
  change: "change",
  memo: "memo",
  adminRefresh: "adminRefresh",
  poolCreate: "poolCreate",
  poolVote: "poolVote",
  poolAddOption: "poolAddOption",
  updatePool: "updatePool",
  deletePool: "deletePool",
  updatePoolOption: "updatePoolOption",
} as const;

export function registerSockets(io: Server) {
  const chat = io.of("/chat");
  const pool = io.of("/pool");

  // Which person each connected browser tab belongs to, once it has introduced itself.
  const online = new Map<string, string>();
  const people = () => {
    const ids = new Set(online.values());
    return getPeople().map((person) => ({ ...person, online: ids.has(person.senderId) }));
  };
  const room = (personId: string) => `person:${personId}`;
  // A socket belongs to the admin when the browser that opened it carries the admin cookie.
  // The cookie is read when the connection is made, which is why signing in reloads the page.
  const isAdminSocket = (socket: Socket) => isAdminCookie(socket.handshake.headers.cookie);
  /** Drops the listed events unless they come from the admin. One place instead of a check in every handler. */
  const adminOnly = (socket: Socket, events: string[]) =>
    socket.use(([event], next) => {
      if (!events.includes(event) || isAdminSocket(socket)) next();
    });
  /** The device a socket comes from, or null for the server's own machine, where the one-account rule does not apply. */
  const deviceOf = (socket: Socket): string | null => {
    const address = String(socket.handshake.address ?? "").replace(/^::ffff:/, "");
    return !address || address === "::1" || address.startsWith("127.") ? null : address;
  };
  const introduce = (socket: Socket, person: { senderId: string; sender: string; color: string }) => {
    if (!person?.senderId || !person.sender) return;
    const id = String(person.senderId);
    const device = deviceOf(socket);
    // A new identity from a device that already has a person: the browser is told to carry on as that person.
    if (device && onePerDevice() && !personExists(id)) {
      const owner = personOnDevice(device, new Set(online.values()));
      if (owner) {
        socket.emit(EVENTS.identity, { senderId: owner.senderId, sender: owner.name, color: owner.color });
        return;
      }
    }
    upsertPerson(person, device);
    online.set(socket.id, id);
    // Private messages are delivered to a room per person, so every tab of theirs gets them.
    socket.join(room(id));
    socket.emit(EVENTS.dms, getDms(id));
    chat.emit(EVENTS.people, people());
  };

  chat.on("connection", (socket) => {
    console.log(`[chat] client connected: ${socket.id}`);
    socket.emit(EVENTS.bulkMessages, getMessages());
    adminOnly(socket, [
      EVENTS.teamsDraftSave, EVENTS.teamsPublish, EVENTS.teamsUnpublish, EVENTS.seatLayoutSave, EVENTS.seatsClear, EVENTS.seatAssign,
      EVENTS.personRemove, EVENTS.personAllow, EVENTS.uploadsSet, EVENTS.memo, EVENTS.memoUnpin, EVENTS.serversSave,
      EVENTS.themeSet, EVENTS.clearChat, EVENTS.adminRefresh,
    ]);

    socket.on("disconnect", () => {
      console.log(`[chat] client disconnected: ${socket.id}`);
      if (online.delete(socket.id)) chat.emit(EVENTS.people, people());
    });

    socket.on(EVENTS.msgToServer, (message: ChatMessage) => {
      try {
        chat.emit(EVENTS.msgToClient, saveMessage(message));
      } catch (e) {
        console.error("[chat] save message error", e);
      }
    });

    socket.on(EVENTS.change, (data: { color: string; sender: string; senderId: string }) => {
      try {
        changeNameOrColor(data);
        introduce(socket, data);
        chat.emit(EVENTS.bulkMessages, getMessages());
      } catch (e) {
        console.error("[chat] change name/color error", e);
      }
    });

    socket.on(EVENTS.deleteMsg, (messageId: string) => {
      try {
        // People delete their own messages; the admin deletes any.
        const own = !!online.get(socket.id) && messageSender(messageId) === online.get(socket.id);
        if (!own && !isAdminSocket(socket)) return;
        deleteMessage(messageId);
        chat.emit(EVENTS.deleteMsg, getMessages());
      } catch (e) {
        console.error("[chat] delete message error", e);
      }
    });

    // Everything a page needs besides the chat feed, sent to the client that just connected.
    socket.emit(EVENTS.state, {
      memos: getMemos(),
      servers: getServers(),
      theme: getTheme(),
      people: people(),
      uploads: getUploadMode(),
      teams: getTeamsPublished(),
      teamsDraft: getTeamsDraft(),
      seats: getSeats(),
    });

    const guard = (label: string, run: () => void) => {
      try {
        run();
      } catch (e) {
        console.error(`[chat] ${label} error`, e);
      }
    };

    socket.on(EVENTS.teamsDraftSave, (draft: unknown) =>
      guard("teams draft", () => socket.broadcast.emit(EVENTS.teamsDraft, saveTeamsDraft(draft))));

    socket.on(EVENTS.teamsPublish, () => guard("teams publish", () => chat.emit(EVENTS.teams, publishTeams())));
    socket.on(EVENTS.teamsUnpublish, () => guard("teams unpublish", () => chat.emit(EVENTS.teams, unpublishTeams())));

    socket.on(EVENTS.seatLayoutSave, (layout: unknown) =>
      guard("seat layout", () => chat.emit(EVENTS.seats, saveSeatLayout(layout))));

    // A player sits down themselves: only as the person this tab introduced itself as.
    socket.on(EVENTS.seatsClear, () => guard("seats clear", () => chat.emit(EVENTS.seats, clearSeats())));

    socket.on(EVENTS.seatTake, (key: string | null) =>
      guard("seat take", () => {
        const me = online.get(socket.id);
        const seats = me ? takeSeat(me, key === null ? null : String(key)) : null;
        // On a refusal (seat just taken by someone else) the sender gets the current state back.
        if (seats) chat.emit(EVENTS.seats, seats);
        else socket.emit(EVENTS.seats, getSeats());
      }));

    socket.on(EVENTS.seatAssign, (data: { senderId: string; key: string | null }) =>
      guard("seat assign", () => {
        const seats = assignSeat(String(data?.senderId ?? ""), data?.key == null ? null : String(data.key));
        if (seats) chat.emit(EVENTS.seats, seats);
      }));

    socket.on(EVENTS.dmSend, (data: { toId: string; text?: string; gifUrl?: string }) =>
      guard("dm send", () => {
        const me = online.get(socket.id);
        const text = String(data?.text ?? "").trim().slice(0, 2000) || null;
        const gifUrl = data?.gifUrl ? String(data.gifUrl).slice(0, 500) : null;
        if (!me || !data?.toId || (!text && !gifUrl)) return;
        const message = saveDm(me, String(data.toId), text, gifUrl);
        chat.to(room(me)).to(room(message.toId)).emit(EVENTS.dm, message);
      }));

    socket.on(EVENTS.dmDelete, (id: number) =>
      guard("dm delete", () => {
        const me = online.get(socket.id);
        const message = me ? deleteDm(Number(id), me) : undefined;
        if (message) chat.to(room(message.fromId)).to(room(message.toId)).emit(EVENTS.dmDeleted, message.id);
      }));

    socket.on(EVENTS.hello, (person: { senderId: string; sender: string; color: string }) => {
      try {
        introduce(socket, person);
      } catch (e) {
        console.error("[chat] hello error", e);
      }
    });

    // Removing someone: they leave every list of people, and their own browsers are signed out so
    // that they do not come straight back. They can join again under a name like anyone else.
    socket.on(EVENTS.personRemove, (senderId: unknown) => {
      try {
        const id = String(senderId ?? "");
        if (!id) return;
        deletePerson(id);
        const party = forgetPerson(id);
        chat.to(room(id)).emit(EVENTS.removed);
        for (const [socketId, personId] of online) {
          if (personId !== id) continue;
          online.delete(socketId);
          chat.sockets.get(socketId)?.leave(room(id));
        }
        chat.emit(EVENTS.people, people());
        chat.emit(EVENTS.teams, party.teams);
        chat.emit(EVENTS.teamsDraft, party.teamsDraft);
        chat.emit(EVENTS.seats, party.seats);
        // Conversations with the removed person disappear for whoever had one.
        for (const [socketId, personId] of online) chat.sockets.get(socketId)?.emit(EVENTS.dms, getDms(personId));
      } catch (e) {
        console.error("[chat] remove person error", e);
      }
    });

    socket.on(EVENTS.personAllow, (data: { senderId: string; allow: boolean }) => {
      try {
        setCanUpload(String(data?.senderId ?? ""), !!data?.allow);
        chat.emit(EVENTS.people, people());
      } catch (e) {
        console.error("[chat] allow upload error", e);
      }
    });

    socket.on(EVENTS.uploadsSet, (mode: string) => {
      try {
        chat.emit(EVENTS.uploads, setUploadMode(mode));
      } catch (e) {
        console.error("[chat] upload mode error", e);
      }
    });

    // A memo pops up for everyone; a pinned one is also stored and stays on the page.
    // It can carry a GIF. Pinning and closing by itself are both the sender's choice and off by default.
    // A plain string is still accepted, as the previous client sent it.
    socket.on(EVENTS.memo, (data: string | { text?: string; pin?: boolean; autoClose?: boolean; gifUrl?: string | null }) => {
      try {
        const memo = typeof data === "string" ? { text: data } : data ?? {};
        const text = String(memo.text ?? "").trim();
        const gifUrl = memo.gifUrl ? String(memo.gifUrl).slice(0, 500) : null;
        if (!text && !gifUrl) return;
        const date = new Date().toString();
        if (memo.pin) {
          addMemo(text, date, gifUrl);
          chat.emit(EVENTS.memos, getMemos());
        }
        chat.emit(EVENTS.memo, { text, date, gifUrl, autoClose: memo.autoClose === true });
      } catch (e) {
        console.error("[chat] memo error", e);
      }
    });

    socket.on(EVENTS.memoUnpin, (memoId: number) => {
      try {
        deleteMemo(memoId);
        chat.emit(EVENTS.memos, getMemos());
      } catch (e) {
        console.error("[chat] unpin memo error", e);
      }
    });

    socket.on(EVENTS.serversSave, (servers: ServerEntry[]) => {
      try {
        saveServers(servers);
        // The sender already shows what it typed; echoing back would fight the cursor.
        socket.broadcast.emit(EVENTS.servers, getServers());
      } catch (e) {
        console.error("[chat] save servers error", e);
      }
    });

    socket.on(EVENTS.themeSet, (theme: string) => {
      try {
        chat.emit(EVENTS.theme, setTheme(theme));
      } catch (e) {
        console.error("[chat] set theme error", e);
      }
    });

    socket.on(EVENTS.clearChat, () => {
      try {
        clearChat();
        chat.emit(EVENTS.deleteMsg, getMessages());
      } catch (e) {
        console.error("[chat] clear chat error", e);
      }
    });

    socket.on(EVENTS.adminRefresh, () => {
      chat.emit(EVENTS.adminRefresh);
    });
  });

  pool.on("connection", (socket) => {
    console.log(`[pool] client connected: ${socket.id}`);
    adminOnly(socket, [EVENTS.poolVoteAdmin, EVENTS.updatePool, EVENTS.updatePoolOption, EVENTS.deletePool]);

    socket.on(EVENTS.poolCreate, (data: PoolCreateDTO) => {
      try {
        pool.emit(EVENTS.poolCreate, savePool(data));
      } catch (e: any) {
        console.error("[pool] create error", e);
        socket.emit(EVENTS.poolCreate, { type: "ERROR", message: e.message });
      }
    });

    socket.on(EVENTS.poolVote, (data: PoolVoteDTO) => {
      try {
        const updated = votePool(data);
        if (updated) pool.emit(EVENTS.poolVote, updated);
      } catch (e) {
        console.error("[pool] vote error", e);
      }
    });

    socket.on(EVENTS.poolVoteAdmin, (data: any) => {
      try {
        const updated = setVote(data);
        if (updated) pool.emit(EVENTS.poolVote, updated);
      } catch (e) {
        console.error("[pool] admin vote error", e);
      }
    });

    socket.on(EVENTS.poolAddOption, (data: { poolId: string; optionValue: string; senderId?: string; sender?: string }) => {
      try {
        const updated = addPoolOption(data);
        if (updated) pool.emit(EVENTS.poolAddOption, updated);
      } catch (e) {
        console.error("[pool] add option error", e);
      }
    });

    socket.on(
      EVENTS.updatePoolOption,
      (data: { poolId: string; poolOptionId: string; value: string }) => {
        try {
          const updated = updatePoolOption(data.poolId, data.poolOptionId, data.value);
          if (updated) pool.emit(EVENTS.updatePool, updated);
        } catch (e) {
          console.error("[pool] update option error", e);
        }
      },
    );

    socket.on(EVENTS.updatePool, (data: { poolId: string; name: string; description: string }) => {
      try {
        const updated = updatePool(data.poolId, data.name, data.description);
        if (updated) pool.emit(EVENTS.updatePool, updated);
      } catch (e) {
        console.error("[pool] update error", e);
      }
    });

    socket.on(EVENTS.deletePool, (data: { poolId: string }) => {
      try {
        deletePool(data.poolId);
        pool.emit(EVENTS.deletePool, getMessages());
      } catch (e) {
        console.error("[pool] delete error", e);
      }
    });
  });
}
