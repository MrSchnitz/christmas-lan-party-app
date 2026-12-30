import { createSelector, createSlice, PayloadAction } from "@reduxjs/toolkit";
import * as IO from "socket.io-client";
import { showToast } from "../ui/toast";
import {
  ChatMessageContentType,
  ChatMessageType,
  DirectMessage,
  GifContentType,
  isChatMessageType,
  isPoolType,
  Memo,
  Person,
  PoolType,
  PoolVote,
  Seats,
  ServerEntry,
  TeamSetup,
  Theme,
  UploadMode,
} from "../models/types";
import { SERVER_SOCKET, SocketNamespaces } from "../config/endpoints";
import { AppThunk, RootState } from "../store/store";
import { adoptIdentity, forgetNick, getAdminMode, getNick, getUserColor, getUUID, plainText } from "../utils/helpers";
import { sendBrowserNotification } from "../utils/browserNotifications";
import { t } from "../i18n";

export const SocketEndpoints = {
  connect: "connect",
  disconnect: "disconnect",
  bulkMessages: "bulkMessages",
  getMessage: "msgToClient",
  sendMessage: "msgToServer",
  deleteMessage: "deleteMsg",
  change: "change",
  memo: "memo",
  adminRefresh: "adminRefresh",
  poolCreate: "poolCreate",
  poolVote: "poolVote",
  poolAddOption: "poolAddOption",
  updatePool: "updatePool",
  deletePool: "deletePool",
  updatePoolOption: "updatePoolOption",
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
};

/** A memo as it pops up. It stays open until the person closes it unless `autoClose` is true. */
export type Broadcast = { text: string; date: string; gifUrl?: string | null; autoClose?: boolean };

export interface SocketAPIInterface {
  connectedChat: boolean;
  connectedPool: boolean;
  /** Chat messages and polls in one chronological feed, as the server sends them. */
  chatMessages: (ChatMessageType | PoolType)[];
  memos: Memo[];
  servers: ServerEntry[];
  theme: Theme;
  /** Everyone who has ever joined, with who is connected right now. */
  people: Person[];
  uploads: UploadMode;
  /** Teams as published to players; null until the admin publishes some. */
  teams: TeamSetup | null;
  /** Teams as the admin is editing them. */
  teamsDraft: TeamSetup | null;
  seats: Seats;
  /** This person's private messages, in both directions. */
  dms: DirectMessage[];
  /** The memo currently shown to this client as a full-screen popup. */
  broadcast: Broadcast | null;
}

const DEFAULT_STATE: SocketAPIInterface = {
  connectedChat: false,
  connectedPool: false,
  chatMessages: [],
  memos: [],
  servers: [],
  theme: "christmas",
  people: [],
  uploads: "admin",
  teams: null,
  teamsDraft: null,
  seats: { layout: null, assign: {} },
  dms: [],
  broadcast: null,
};

const SOCKET_OPTIONS = {
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  reconnectionAttempts: Infinity,
  transports: ["websocket", "polling"],
};

class SocketApi {
  private static instance: SocketApi;

  private SOCKET_CHAT!: IO.Socket;
  private SOCKET_POOL!: IO.Socket;
  private started = false;
  private onPoolCreated: ((ok: boolean) => void) | null = null;

  public static getInstance(): SocketApi {
    if (!SocketApi.instance) SocketApi.instance = new SocketApi();
    return SocketApi.instance;
  }

  public slice = createSlice({
    name: "socketApi",
    initialState: DEFAULT_STATE,
    reducers: {
      setConnectChatStatus(state, action: PayloadAction<boolean>) {
        state.connectedChat = action.payload;
      },
      setConnectPoolStatus(state, action: PayloadAction<boolean>) {
        state.connectedPool = action.payload;
      },
      insertChatMessages(state, action: PayloadAction<(ChatMessageType | PoolType)[]>) {
        state.chatMessages = action.payload;
      },
      addFeedItem(state, action: PayloadAction<ChatMessageType | PoolType>) {
        state.chatMessages.push(action.payload as never);
      },
      updatePool(state, action: PayloadAction<PoolType>) {
        const index = state.chatMessages.findIndex(
          (item) => isPoolType(item) && item.id === action.payload.id,
        );
        if (index >= 0) state.chatMessages[index] = action.payload;
      },
      setMemos(state, action: PayloadAction<Memo[]>) {
        state.memos = action.payload;
      },
      setServers(state, action: PayloadAction<ServerEntry[]>) {
        state.servers = action.payload;
      },
      setTheme(state, action: PayloadAction<Theme>) {
        state.theme = action.payload;
      },
      setPeople(state, action: PayloadAction<Person[]>) {
        state.people = action.payload;
      },
      setUploads(state, action: PayloadAction<UploadMode>) {
        state.uploads = action.payload;
      },
      setTeams(state, action: PayloadAction<TeamSetup | null>) {
        state.teams = action.payload;
      },
      setTeamsDraft(state, action: PayloadAction<TeamSetup | null>) {
        state.teamsDraft = action.payload;
      },
      setSeats(state, action: PayloadAction<Seats>) {
        state.seats = action.payload;
      },
      setDms(state, action: PayloadAction<DirectMessage[]>) {
        state.dms = action.payload;
      },
      addDm(state, action: PayloadAction<DirectMessage>) {
        if (!state.dms.some((m) => m.id === action.payload.id)) state.dms.push(action.payload);
      },
      removeDm(state, action: PayloadAction<number>) {
        state.dms = state.dms.filter((m) => m.id !== action.payload);
      },
      setBroadcast(state, action: PayloadAction<Broadcast | null>) {
        state.broadcast = action.payload;
      },
    },
  });

  connect = (): AppThunk => (dispatch, getState) => {
    if (this.started) return;
    this.started = true;
    const actions = this.slice.actions;

    this.SOCKET_CHAT = IO.connect(`${SERVER_SOCKET}${SocketNamespaces.chat}`, SOCKET_OPTIONS);
    const chat = this.SOCKET_CHAT;

    chat.on(SocketEndpoints.connect, () => {
      dispatch(actions.setConnectChatStatus(true));
      // Tell the server who this browser is, so it counts as online. Also runs after a reconnect.
      if (getNick() && getUUID()) chat.emit(SocketEndpoints.hello, { senderId: getUUID(), sender: getNick(), color: getUserColor() });
    });
    chat.on(SocketEndpoints.disconnect, () => dispatch(actions.setConnectChatStatus(false)));
    chat.on(SocketEndpoints.bulkMessages, (messages) => dispatch(actions.insertChatMessages(messages)));
    chat.on(SocketEndpoints.deleteMessage, (messages) => dispatch(actions.insertChatMessages(messages)));
    chat.on(SocketEndpoints.getMessage, (message) => dispatch(actions.addFeedItem(message)));
    chat.on(SocketEndpoints.state, (data: { memos: Memo[]; servers: ServerEntry[]; theme: Theme; people: Person[]; uploads: UploadMode; teams: TeamSetup | null; teamsDraft: TeamSetup; seats: Seats }) => {
      dispatch(actions.setTeams(data.teams ?? null));
      dispatch(actions.setTeamsDraft(data.teamsDraft ?? null));
      if (data.seats) dispatch(actions.setSeats(data.seats));
      dispatch(actions.setMemos(data.memos ?? []));
      dispatch(actions.setServers(data.servers ?? []));
      dispatch(actions.setTheme(data.theme ?? "christmas"));
      dispatch(actions.setPeople(data.people ?? []));
      dispatch(actions.setUploads(data.uploads ?? "admin"));
    });
    chat.on(SocketEndpoints.people, (people: Person[]) => dispatch(actions.setPeople(people)));
    chat.on(SocketEndpoints.uploads, (mode: UploadMode) => dispatch(actions.setUploads(mode)));
    chat.on(SocketEndpoints.teams, (teams: TeamSetup | null) => dispatch(actions.setTeams(teams)));
    chat.on(SocketEndpoints.teamsDraft, (teams: TeamSetup) => dispatch(actions.setTeamsDraft(teams)));
    chat.on(SocketEndpoints.seats, (seats: Seats) => dispatch(actions.setSeats(seats)));
    chat.on(SocketEndpoints.dms, (dms: DirectMessage[]) => dispatch(actions.setDms(dms)));
    chat.on(SocketEndpoints.dm, (dm: DirectMessage) => {
      dispatch(actions.addDm(dm));
      // The sender gets the message back too; only the other side is notified.
      if (dm.fromId === getUUID()) return;
      const from = this.selectDomain(getState()).people.find((person) => person.senderId === dm.fromId)?.name;
      sendBrowserNotification(from ? t("notifDmTitle", { name: from }) : t("notifDmTitleUnknown"), plainText(dm.text) || "GIF");
    });
    chat.on(SocketEndpoints.dmDeleted, (id: number) => dispatch(actions.removeDm(id)));
    chat.on(SocketEndpoints.memos, (memos: Memo[]) => dispatch(actions.setMemos(memos)));
    chat.on(SocketEndpoints.servers, (servers: ServerEntry[]) => dispatch(actions.setServers(servers)));
    chat.on(SocketEndpoints.theme, (theme: Theme) => dispatch(actions.setTheme(theme)));
    chat.on(SocketEndpoints.memo, (data: Broadcast | string) => {
      const memo = typeof data === "string" ? { text: data, date: new Date().toString() } : data;
      dispatch(actions.setBroadcast(memo));
      sendBrowserNotification(t("notifTitle"), plainText(memo.text) || "GIF");
    });
    // This device already has a person (one account per device): carry on as them.
    chat.on(SocketEndpoints.identity, (person: { senderId: string; sender: string; color: string }) => {
      if (person?.senderId && person.senderId !== getUUID()) adoptIdentity(person);
    });
    // An admin removed this person: forget the name here, so the page asks for one again.
    chat.on(SocketEndpoints.removed, () => {
      forgetNick();
      window.location.reload();
    });
    chat.on(SocketEndpoints.adminRefresh, () => {
      // Admins keep their page so they do not lose what they are editing.
      if (!getAdminMode()) window.location.reload();
    });

    this.SOCKET_POOL = IO.connect(`${SERVER_SOCKET}${SocketNamespaces.pool}`, SOCKET_OPTIONS);
    const pool = this.SOCKET_POOL;

    pool.on(SocketEndpoints.connect, () => dispatch(actions.setConnectPoolStatus(true)));
    pool.on(SocketEndpoints.disconnect, () => dispatch(actions.setConnectPoolStatus(false)));
    pool.on(SocketEndpoints.poolCreate, (data: PoolType | { message: string }) => {
      const failed = "message" in data;
      if (failed) {
        // The only refusal the server makes is a duplicate name; it reaches the creator alone.
        showToast(t("pollExists"), "error");
      } else {
        dispatch(actions.addFeedItem(data));
        // Whoever made the poll is looking at the page, so this reaches only the others.
        sendBrowserNotification(t("notifPollTitle"), data.name);
      }
      this.onPoolCreated?.(!failed);
      this.onPoolCreated = null;
    });
    pool.on(SocketEndpoints.poolVote, (data: PoolType) => dispatch(actions.updatePool(data)));
    pool.on(SocketEndpoints.poolAddOption, (data: PoolType) => dispatch(actions.updatePool(data)));
    pool.on(SocketEndpoints.updatePool, (data: PoolType) => dispatch(actions.updatePool(data)));
    pool.on(SocketEndpoints.deletePool, (messages) => dispatch(actions.insertChatMessages(messages)));
  };

  /* CHAT */
  public sendText = (text: string) => this.send(ChatMessageContentType.TEXT, text.trim(), null);

  public sendGif = (gif: GifContentType) => this.send(ChatMessageContentType.GIF, null, gif);

  private send(type: ChatMessageContentType, text: string | null, gif: GifContentType | null) {
    if (type === ChatMessageContentType.TEXT && !text) return;
    this.SOCKET_CHAT.emit(SocketEndpoints.sendMessage, {
      type,
      text,
      gif,
      date: new Date().toString(),
      sender: getNick(),
      senderId: getUUID(),
      color: getUserColor(),
    });
  }

  public deleteMessage = (message: ChatMessageType) => {
    if ((getAdminMode() || getUUID() === message.senderId) && message.id) {
      this.SOCKET_CHAT.emit(SocketEndpoints.deleteMessage, message.id);
    }
  };

  public clearChat = () => this.SOCKET_CHAT.emit(SocketEndpoints.clearChat);

  public handleChangeNameOrColor(data: { color: string; sender: string; senderId: string }) {
    this.SOCKET_CHAT?.emit(SocketEndpoints.change, data);
  }

  /* MEMOS, SERVERS, THEME, REFRESH */
  public sendMemo = (text: string, pin: boolean, options: { autoClose?: boolean; gifUrl?: string | null } = {}) =>
    this.SOCKET_CHAT.emit(SocketEndpoints.memo, { text, pin, autoClose: options.autoClose === true, gifUrl: options.gifUrl ?? null });

  public unpinMemo = (memoId: number) => this.SOCKET_CHAT.emit(SocketEndpoints.memoUnpin, memoId);

  public saveServers = (servers: ServerEntry[]): AppThunk => (dispatch) => {
    dispatch(this.slice.actions.setServers(servers));
    this.SOCKET_CHAT.emit(SocketEndpoints.serversSave, servers);
  };

  public setTheme = (theme: Theme) => this.SOCKET_CHAT.emit(SocketEndpoints.themeSet, theme);

  public setUploadMode = (mode: UploadMode) => this.SOCKET_CHAT.emit(SocketEndpoints.uploadsSet, mode);

  public allowUpload = (senderId: string, allow: boolean) =>
    this.SOCKET_CHAT.emit(SocketEndpoints.personAllow, { senderId, allow });
  public removePerson = (senderId: string) => this.SOCKET_CHAT.emit(SocketEndpoints.personRemove, senderId);

  /* TEAMS, SEATS, PRIVATE MESSAGES */
  public saveTeamsDraft = (draft: TeamSetup): AppThunk => (dispatch) => {
    dispatch(this.slice.actions.setTeamsDraft(draft));
    this.SOCKET_CHAT.emit(SocketEndpoints.teamsDraftSave, draft);
  };

  public publishTeams = () => this.SOCKET_CHAT.emit(SocketEndpoints.teamsPublish);
  public unpublishTeams = () => this.SOCKET_CHAT.emit(SocketEndpoints.teamsUnpublish);

  public saveSeatLayout = (layout: Seats["layout"]) => this.SOCKET_CHAT.emit(SocketEndpoints.seatLayoutSave, layout);
  public clearSeats = () => this.SOCKET_CHAT.emit(SocketEndpoints.seatsClear);

  /** Sit down on a free seat yourself, or stand up with null. */
  public takeSeat = (key: string | null) => this.SOCKET_CHAT.emit(SocketEndpoints.seatTake, key);

  public assignSeat = (senderId: string, key: string | null) => this.SOCKET_CHAT.emit(SocketEndpoints.seatAssign, { senderId, key });

  public sendDm = (toId: string, text: string | null, gifUrl: string | null = null) =>
    this.SOCKET_CHAT.emit(SocketEndpoints.dmSend, { toId, text, gifUrl });

  public deleteDm = (id: number) => this.SOCKET_CHAT.emit(SocketEndpoints.dmDelete, id);

  public handleAdminRefreshPage = () => this.SOCKET_CHAT.emit(SocketEndpoints.adminRefresh);

  /* POLLS */
  public createPool = (
    pool: { name: string; description: string; options: { value: string }[] },
    done?: (ok: boolean) => void,
  ) => {
    this.onPoolCreated = done ?? null;
    this.SOCKET_POOL.emit(SocketEndpoints.poolCreate, { ...pool, date: new Date().toString() });
  };

  public addPoolVote = (poolId: string, poolOptionId: number) => {
    this.SOCKET_POOL.emit(SocketEndpoints.poolVote, {
      poolId,
      poolOptionId: String(poolOptionId),
      senderId: getUUID(),
      sender: getNick(),
    } as PoolVote);
  };

  /** Admin: give or take away one person's vote for one option. */
  public setVote = (poolId: string, poolOptionId: number, person: { senderId: string; name: string }, vote: boolean) =>
    this.SOCKET_POOL.emit(SocketEndpoints.poolVoteAdmin, { poolId, poolOptionId, senderId: person.senderId, name: person.name, vote });

  /** `vote` also gives the new option this person's vote, which is what adding one on the player page does. */
  public addPoolOption = (poolId: string, optionValue: string, vote = false) =>
    this.SOCKET_POOL.emit(SocketEndpoints.poolAddOption, { poolId, optionValue, ...(vote ? { senderId: getUUID(), sender: getNick() } : {}) });

  /** An empty value removes the option. */
  public updatePoolOption = (poolId: string, poolOptionId: number, value: string) =>
    this.SOCKET_POOL.emit(SocketEndpoints.updatePoolOption, { poolId, poolOptionId, value });

  public updatePool = (poolId: string, name: string, description: string) =>
    this.SOCKET_POOL.emit(SocketEndpoints.updatePool, { poolId, name, description });

  public deletePool = (poolId: string) => this.SOCKET_POOL.emit(SocketEndpoints.deletePool, { poolId });

  /* SELECTORS */
  private selectDomain = (state: RootState) => state.socketApi || DEFAULT_STATE;

  public selectFeed = createSelector([this.selectDomain], (s) => s.chatMessages);
  public selectChat = createSelector([this.selectFeed], (feed) => feed.filter(isChatMessageType));
  /** Newest poll first. */
  public selectPolls = createSelector([this.selectFeed], (feed) => feed.filter(isPoolType).reverse());
  public selectConnected = createSelector([this.selectDomain], (s) => s.connectedChat && s.connectedPool);
  public selectMemos = createSelector([this.selectDomain], (s) => s.memos);
  public selectServers = createSelector([this.selectDomain], (s) => s.servers);
  public selectTheme = createSelector([this.selectDomain], (s) => s.theme);
  public selectBroadcast = createSelector([this.selectDomain], (s) => s.broadcast);
  public selectPeople = createSelector([this.selectDomain], (s) => s.people);
  public selectTeams = createSelector([this.selectDomain], (s) => s.teams);
  public selectTeamsDraft = createSelector([this.selectDomain], (s) => s.teamsDraft);
  public selectSeats = createSelector([this.selectDomain], (s) => s.seats);
  public selectDms = createSelector([this.selectDomain], (s) => s.dms);
  public selectUploads = createSelector([this.selectDomain], (s) => s.uploads);
  /** Whether this browser may upload: admins always, others by the admin's setting. */
  public selectCanUpload = createSelector([this.selectPeople, this.selectUploads], (people, mode) => {
    if (getAdminMode() || mode === "everyone") return true;
    return mode === "chosen" && !!people.find((p) => p.senderId === getUUID())?.canUpload;
  });
}

const api = SocketApi.getInstance();
export default api;

export const {
  actions: SocketActions,
  reducer: SocketApiReducer,
  name: SocketApiReducerName,
} = api.slice;

export const {
  selectChat,
  selectPolls,
  selectConnected,
  selectMemos,
  selectServers,
  selectTheme,
  selectBroadcast,
  selectPeople,
  selectTeams,
  selectTeamsDraft,
  selectSeats,
  selectDms,
  selectUploads,
  selectCanUpload,
} = api;
