import { useEffect, useState } from "react";
import { ArrowClockwise, ArrowLeft, BarChartFill, BoxArrowRight, ChatDotsFill, Controller, Grid3x3Gap, HddNetwork, PersonLinesFill, MegaphoneFill, PeopleFill, PinAngleFill, PlusLg, SendFill, Trash, XLg } from "react-bootstrap-icons";
import { useAppDispatch, useAppSelector } from "../store/reduxHooks";
import SocketAPI, { selectChat, selectMemos, selectPeople, selectPolls, selectSeats, selectServers, selectTeamsDraft, selectTheme, selectUploads } from "../services/SocketAPI";
import { useGetLibraryQuery } from "../services/gamesAPI";
import { ChatMessageContentType, Theme, UploadMode } from "../models/types";
import { forgetAdmin, formatTime, getAdminMode, pageTitle } from "../utils/helpers";
import { getAuthStatus } from "../services/auth";
import AdminLogin from "./AdminLogin";
import { Avatar, ConfirmButton, LangSwitch, Markdown } from "../ui/common";
import { showToast } from "../ui/toast";
import AdminGames from "./AdminGames";
import AdminPolls from "./AdminPolls";
import MemoComposer from "../ui/MemoComposer";
import AdminTeams from "./AdminTeams";
import AdminSeats from "./AdminSeats";
import { seatCodes } from "../ui/party";
import { t } from "../i18n";

type Section = "memo" | "games" | "servers" | "polls" | "teams" | "seats" | "people" | "chat";

function Memos() {
  const memos = useAppSelector(selectMemos);
  return (
    <div className="section section--narrow">
      <div>
        <h2 className="section__title">{t("memos")}</h2>
        <p className="section__intro">{t("memosIntro")}</p>
      </div>
      <div className="card">
        <MemoComposer onSent={() => showToast(t("memoSent"))} />
      </div>
      <div className="stack">
        <div className="label">{t("pinnedMemos")}</div>
        {memos.map((memo) => (
          <div className="list-row" key={memo.id} style={{ gridTemplateColumns: "auto 1fr auto" }}>
            <PinAngleFill aria-hidden style={{ color: "var(--accent)" }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}><Markdown inline>{memo.text}</Markdown>{memo.gifUrl && <img className="memo-thumb" src={memo.gifUrl} alt="GIF" />}</div>
              <div className="mono muted" style={{ fontSize: 11, marginTop: 2 }}>{formatTime(memo.date)}</div>
            </div>
            <button type="button" className="icon-btn" aria-label={t("unpin")} title={t("unpin")} onClick={() => SocketAPI.unpinMemo(memo.id)}><XLg aria-hidden /></button>
          </div>
        ))}
        {memos.length === 0 && <div className="muted" style={{ fontSize: 13 }}>{t("nothingPinned")}</div>}
      </div>
    </div>
  );
}

function Servers() {
  const dispatch = useAppDispatch();
  const servers = useAppSelector(selectServers);
  const save = (next: typeof servers) => dispatch(SocketAPI.saveServers(next));
  const edit = (index: number, patch: Partial<(typeof servers)[number]>) => save(servers.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  return (
    <div className="section section--narrow">
      <div>
        <h2 className="section__title">{t("servers")}</h2>
        <p className="section__intro">{t("serversIntro")}</p>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        {servers.map((server, i) => (
          <div className="list-row" key={i} style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) auto", gap: 8, padding: 8 }}>
            <input className="input input--ghost" style={{ fontWeight: 700, background: "rgba(0,0,0,.2)" }} placeholder={t("game")} aria-label={t("game")} value={server.game} onChange={(e) => edit(i, { game: e.target.value })} />
            <input className="input input--ghost mono" style={{ background: "rgba(0,0,0,.2)" }} placeholder="IP:port" aria-label={t("address")} value={server.address} onChange={(e) => edit(i, { address: e.target.value })} />
            <button type="button" className="icon-btn icon-btn--danger" style={{ width: 34, height: 34 }} aria-label={t("deleteServer")} title={t("delete")} onClick={() => save(servers.filter((_, j) => j !== i))}><Trash aria-hidden /></button>
          </div>
        ))}
        <button type="button" className="btn btn--dashed" style={{ height: 40 }} onClick={() => save([...servers, { game: "", address: "" }])}><PlusLg aria-hidden />{t("addServer")}</button>
      </div>
    </div>
  );
}

const UPLOAD_MODES: [UploadMode, string, string][] = [
  ["admin", t("adminOnly"), t("uploadsAdminDesc")],
  ["chosen", t("chosen"), t("uploadsChosenDesc")],
  ["everyone", t("everyone"), t("uploadsEveryoneDesc")],
];

function People() {
  const people = useAppSelector(selectPeople);
  const mode = useAppSelector(selectUploads);
  const online = people.filter((p) => p.online).length;
  return (
    <div className="section section--narrow">
      <div>
        <h2 className="section__title">{t("people")}</h2>
        <p className="section__intro">{t("peopleIntro", { n: online })}</p>
      </div>
      <div className="card stack" style={{ gap: 10 }}>
        <div className="label">{t("fileUploads")}</div>
        <div className="seg" role="group" aria-label={t("whoMayUpload")}>
          {UPLOAD_MODES.map(([id, label]) => <button type="button" key={id} style={{ height: 32 }} aria-pressed={mode === id} onClick={() => SocketAPI.setUploadMode(id)}>{label}</button>)}
        </div>
        <p className="muted" style={{ fontSize: 13 }}>{UPLOAD_MODES.find(([id]) => id === mode)?.[2]}</p>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        {people.map((person) => (
          <div className="list-row" key={person.senderId} style={{ gridTemplateColumns: "auto 1fr auto auto auto", padding: "8px 12px" }}>
            <Avatar name={person.name} color={person.color} />
            <span className="ellipsis" style={{ fontWeight: 700 }}>{person.name}</span>
            <span className="row muted" style={{ gap: 6, fontSize: 12 }}>{person.online && <><span className="online__dot" />online</>}</span>
            <label className="row" style={{ gap: 8, fontSize: 12, opacity: mode === "chosen" ? 1 : 0.55, cursor: "pointer" }}>
              {t("mayUpload")}
              <button type="button" className="switch" role="switch" aria-checked={person.canUpload} aria-label={t("personMayUpload", { name: person.name })} onClick={() => SocketAPI.allowUpload(person.senderId, !person.canUpload)} />
            </label>
            <ConfirmButton className="icon-btn icon-btn--bare icon-btn--danger icon-btn--sm" confirmLabel="?" onConfirm={() => (SocketAPI.removePerson(person.senderId), showToast(t("personRemoved", { name: person.name })))}>
              <Trash aria-label={t("removePersonNamed", { name: person.name })} />
            </ConfirmButton>
          </div>
        ))}
        {people.length === 0 && <div className="empty">{t("nobodyJoined")}</div>}
        {people.length > 0 && mode !== "chosen" && <p className="muted" style={{ fontSize: 12 }}>{t("switchesNote")}</p>}
      </div>
    </div>
  );
}

function ChatModeration() {
  const messages = useAppSelector(selectChat);
  return (
    <div className="section section--narrow">
      <div className="row wrap" style={{ alignItems: "flex-end", gap: 16 }}>
        <div>
          <h2 className="section__title">Chat</h2>
          <p className="section__intro">{t("chatIntro")}</p>
        </div>
        {messages.length > 0 && (
          <span className="push"><ConfirmButton confirmLabel={t("reallyClearAll")} onConfirm={() => (SocketAPI.clearChat(), showToast(t("chatCleared")))}><Trash aria-hidden />{t("clearChat")}</ConfirmButton></span>
        )}
      </div>
      <div className="stack" style={{ gap: 4 }}>
        {messages.map((m) => (
          <div className="list-row mod-row" key={m.id}>
            <time>{formatTime(m.date)}</time>
            <span className="row" style={{ gap: 6, fontWeight: 800 }}><span className="dot" style={{ background: m.color }} />{m.sender}</span>
            <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{m.type === ChatMessageContentType.GIF ? <em className="muted">GIF</em> : <Markdown inline>{m.text}</Markdown>}</span>
            <button type="button" className="icon-btn icon-btn--bare icon-btn--danger icon-btn--sm" aria-label={t("deleteMessage")} title={t("delete")} onClick={() => SocketAPI.deleteMessage(m)}><XLg aria-hidden /></button>
          </div>
        ))}
        {messages.length === 0 && <div className="empty">{t("chatEmptyAdmin")}</div>}
      </div>
    </div>
  );
}

export default function AdminPage() {
  const theme = useAppSelector(selectTheme);
  const seats = useAppSelector(selectSeats);
  const seatCount = Object.keys(seatCodes(seats.layout)).length;
  const counts: Record<Section, number | string> = {
    teams: useAppSelector(selectTeamsDraft)?.teams.length ?? 2,
    seats: `${Object.keys(seats.assign).length}/${seatCount}`,
    memo: useAppSelector(selectMemos).length,
    games: useGetLibraryQuery().data?.length ?? 0,
    servers: useAppSelector(selectServers).length,
    polls: useAppSelector(selectPolls).length,
    people: useAppSelector(selectPeople).length,
    chat: useAppSelector(selectChat).length,
  };
  const [section, setSection] = useState<Section>("memo");
  const [canSignOut, setCanSignOut] = useState(false);
  useEffect(() => {
    getAuthStatus().then((status) => setCanSignOut(!!status?.password));
  }, []);

  if (!getAdminMode()) return <AdminLogin />;

  const nav: [Section, string, JSX.Element][] = [
    ["memo", t("memos"), <PinAngleFill aria-hidden />],
    ["games", t("games"), <Controller aria-hidden />],
    ["servers", t("servers"), <HddNetwork aria-hidden />],
    ["polls", t("polls"), <BarChartFill aria-hidden />],
    ["teams", t("teams"), <PeopleFill aria-hidden />],
    ["seats", t("seatsNav"), <Grid3x3Gap aria-hidden />],
    ["people", t("people"), <PersonLinesFill aria-hidden />],
    ["chat", "Chat", <ChatDotsFill aria-hidden />],
  ];
  const themes: [Theme, string][] = [["christmas", t("themeChristmas")], ["casual", "Casual"]];
  const refresh = () => (SocketAPI.handleAdminRefreshPage(), showToast(t("refreshSent")));

  return (
    <div className="admin">
      <header className="topbar" style={{ position: "static" }}>
        <div className="topbar__logo" aria-hidden />
        <div style={{ minWidth: 0 }}>
          <div className="row" style={{ gap: 10 }}><h1 className="topbar__title ellipsis">{pageTitle(theme)}</h1><span className="badge-admin" style={{ padding: "4px 8px", fontSize: 10 }}>Admin</span></div>
          <div className="topbar__sub hide-narrow">{t("adminSubtitle")}</div>
        </div>
        <div className="grow" />
        <LangSwitch />
        <a className="pill" href="/"><ArrowLeft aria-hidden /><span className="hide-narrow">{t("backToPage")}</span><span className="show-narrow">{t("back")}</span></a>
        {/* Signing out only makes sense when there is a password to come back with. */}
        {canSignOut && <button type="button" className="pill pill--icon" aria-label={t("adminSignOut")} title={t("adminSignOut")} onClick={() => (forgetAdmin(), window.location.reload())}><BoxArrowRight aria-hidden /></button>}
      </header>
      <div className="admin__body">
        <nav className="admin-nav" aria-label={t("adminSections")}>
          {nav.map(([id, label, icon]) => (
            <button type="button" className="nav-item" key={id} aria-current={section === id} onClick={() => setSection(id)}>{icon}{label}<small>{counts[id]}</small></button>
          ))}
          <div className="admin-nav__foot">
            <div className="label" style={{ padding: "0 4px" }}>{t("appearance")}</div>
            <div className="seg" role="group" aria-label={t("appearance")}>
              {themes.map(([id, label]) => <button type="button" key={id} aria-pressed={theme === id} onClick={() => SocketAPI.setTheme(id)}>{label}</button>)}
            </div>
            <div className="label" style={{ padding: "8px 4px 0" }}>{t("quickActions")}</div>
            <button type="button" className="btn btn--primary btn--sm hide-narrow" style={{ height: 34, justifyContent: "flex-start" }} onClick={() => setSection("memo")}><MegaphoneFill aria-hidden />{t("sendMemo")}</button>
            <button type="button" className="btn btn--sm" style={{ height: 34, justifyContent: "flex-start" }} title={t("hardRefresh")} aria-label={t("hardRefresh")} onClick={refresh}><ArrowClockwise aria-hidden /><span>{t("hardRefresh")}</span></button>
          </div>
        </nav>
        <main className="admin-main">
          {section === "memo" && <Memos />}
          {section === "games" && <AdminGames />}
          {section === "servers" && <Servers />}
          {section === "polls" && <AdminPolls />}
          {section === "teams" && <AdminTeams />}
          {section === "seats" && <AdminSeats />}
          {section === "people" && <People />}
          {section === "chat" && <ChatModeration />}
        </main>
      </div>
    </div>
  );
}
