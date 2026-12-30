import { useCallback, useEffect, useRef, useState } from "react";
import { BarChartFill, ChatDotsFill, CheckLg, Clipboard, Controller, MegaphoneFill, Pencil, PeopleFill, PinAngleFill, Sliders } from "react-bootstrap-icons";
import { useAppDispatch, useAppSelector } from "../store/reduxHooks";
import SocketAPI, { selectBroadcast, selectMemos, selectPeople, selectPolls, selectServers, selectTheme, SocketActions } from "../services/SocketAPI";
import { formatTime, getAdminMode, getNick, getUserColor, handleSetNick, handleSetUserColor, hasJoined, PALETTE, pageTitle } from "../utils/helpers";
import { LangSwitch, Markdown, Modal, useNarrow } from "../ui/common";
import { showToast } from "../ui/toast";
import Games from "./Games";
import SidePanel, { PanelTab, useConversations } from "./SidePanel";
import Teams from "./Teams";
import MemoComposer from "../ui/MemoComposer";
import NotifyButton from "../ui/NotifyButton";
import MarkdownEditor from "../ui/MarkdownEditor";
import { t } from "../i18n";

export type Identity = { nick: string; color: string; joined: boolean };
const readIdentity = (): Identity => ({ nick: getNick(), color: getUserColor() || PALETTE[0], joined: hasJoined() });

export function Snow() {
  return (
    <div className="snow" aria-hidden>
      {Array.from({ length: 28 }, (_, i) => (
        <span key={i} style={{ left: `${(i * 3.6 + 1) % 100}%`, fontSize: 7 + (i % 4) * 3, animationDuration: `${6 + (i % 5) * 1.5}s`, animationDelay: `${-(i * 1.1)}s` }}>
          {["❅", "❆", "❄"][i % 3]}
        </span>
      ))}
    </div>
  );
}

function JoinModal({ identity, onClose, onSaved }: { identity: Identity; onClose: () => void; onSaved: () => void }) {
  const [nick, setNick] = useState(identity.nick);
  const [color, setColor] = useState(identity.color);
  const save = () => {
    if (!nick.trim()) return;
    handleSetUserColor(color);
    handleSetNick(nick.trim());
    onSaved();
    onClose();
  };
  return (
    <Modal title={t("joinChat")} onClose={onClose}>
      <p className="muted" style={{ fontSize: 13 }}>{t("joinIntro")}</p>
      <label className="stack" style={{ fontSize: 12, fontWeight: 700 }}>
        {t("nick")}
        <input className="input" style={{ height: 40, fontSize: 15 }} value={nick} maxLength={24} autoFocus onChange={(e) => setNick(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
      </label>
      <div className="stack" style={{ fontSize: 12, fontWeight: 700 }}>
        {t("colour")}
        <div className="swatches">
          {PALETTE.map((hex) => (
            <button key={hex} type="button" className="swatch" style={{ background: hex }} aria-label={t("colourN", { hex })} aria-pressed={hex.toLowerCase() === color.toLowerCase()} onClick={() => setColor(hex)} />
          ))}
        </div>
      </div>
      <button type="button" className="btn btn--primary" style={{ height: 40 }} disabled={!nick.trim()} onClick={save}>{t("confirm")}</button>
    </Modal>
  );
}

export function PollModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [options, setOptions] = useState(["", "", ""]);
  const publish = () => {
    const values = options.map((o) => o.trim()).filter(Boolean);
    if (!name.trim()) return showToast(t("pollNeedsName"), "error");
    SocketAPI.createPool({ name: name.trim(), description: description.trim(), options: values.map((value) => ({ value })) }, (ok) => {
      if (ok) {
        showToast(t("pollPublished"));
        onClose();
      }
    });
  };
  return (
    <Modal title={t("newPoll")} onClose={onClose}>
      <input className="input" style={{ height: 40, fontSize: 15 }} placeholder={t("pollName")} value={name} autoFocus onChange={(e) => setName(e.target.value)} />
      <MarkdownEditor value={description} onChange={setDescription} rows={2} placeholder={t("descOptional")} ariaLabel={t("pollDesc")} />
      <div className="stack" style={{ gap: 6 }}>
        {options.map((value, i) => (
          <div className="row" key={i} style={{ gap: 6 }}>
            <input className="input" placeholder={t("optionN", { n: i + 1 })} value={value} onChange={(e) => setOptions(options.map((o, j) => (j === i ? e.target.value : o)))} />
            <button type="button" className="icon-btn" style={{ width: 36, height: 36 }} aria-label={t("removeOption")} onClick={() => setOptions(options.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        <button type="button" className="btn btn--dashed btn--sm" style={{ height: 34 }} onClick={() => setOptions([...options, ""])}>{t("anotherOption")}</button>
        <span className="muted" style={{ fontSize: 12 }}>{t("pollOptionsOptional")}</span>
      </div>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="btn" onClick={onClose}>{t("cancel")}</button>
        <button type="button" className="btn btn--primary" onClick={publish}>{t("publish")}</button>
      </div>
    </Modal>
  );
}

function MemoModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title={t("messageToAll")} onClose={onClose} wide>
      <p className="muted" style={{ fontSize: 13 }}>{t("messageToAllIntro")}</p>
      <MemoComposer rows={4} onSent={onClose}>
        <button type="button" className="btn" onClick={onClose}>{t("cancel")}</button>
      </MemoComposer>
    </Modal>
  );
}

/** The memo an admin just sent, full screen. It stays until closed, or counts down 20 s if the sender asked for that. */
function BroadcastOverlay() {
  const dispatch = useAppDispatch();
  const broadcast = useAppSelector(selectBroadcast);
  const [left, setLeft] = useState(20);
  const close = useCallback(() => dispatch(SocketActions.setBroadcast(null)), [dispatch]);

  // The countdown is the sender's choice; without it the popup stays until the person closes it.
  const timed = !!broadcast && broadcast.autoClose === true;

  useEffect(() => {
    if (!timed) return;
    setLeft(20);
    const timer = setInterval(() => setLeft((n) => n - 1), 1000);
    return () => clearInterval(timer);
  }, [broadcast]);
  useEffect(() => {
    if (timed && left <= 0) close();
  }, [timed, left, close]);

  if (!broadcast) return null;
  return (
    <div className="backdrop broadcast" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="broadcast__card" role="alertdialog" aria-modal="true" aria-label={t("messageFromAdmin")}>
        <div className="broadcast__kicker"><MegaphoneFill aria-hidden />{t("messageFromAdmin")}<time>{formatTime(broadcast.date)}</time></div>
        {broadcast.text && <div className="broadcast__text"><Markdown>{broadcast.text}</Markdown></div>}
        {broadcast.gifUrl && <img className="broadcast__gif" src={broadcast.gifUrl} alt="GIF" />}
        <button type="button" className="btn btn--primary" style={{ height: 44, padding: "0 28px", fontSize: 14 }} autoFocus onClick={close}>{t("understood")}</button>
        {timed && <div className="muted" style={{ fontSize: 12 }}>{t("closesIn", { n: Math.max(left, 0) })}</div>}
      </div>
    </div>
  );
}

function Servers() {
  const servers = useAppSelector(selectServers).filter((s) => s.game.trim() || s.address.trim());
  const [copied, setCopied] = useState<number | null>(null);
  if (!servers.length) return null;
  const copy = async (address: string, index: number) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(index);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      // Clipboard access needs HTTPS or localhost; on a plain LAN address the browser may refuse.
      showToast(t("copyManually", { address }), "error");
    }
  };
  return (
    <section className="stack" style={{ gap: 12 }}>
      <div className="section-head"><h2>{t("servers")}</h2><span>{t("clickToCopy")}</span></div>
      <div className="servers">
        {servers.map((server, i) => (
          <button type="button" className="server" key={server.id ?? i} onClick={() => copy(server.address, i)}>
            <span className="server__name">{server.game}</span>
            <span className="server__line">
              <span className="mono" style={{ fontSize: 13 }}>{server.address}</span>
              <span className="server__copy">{copied === i ? <CheckLg aria-hidden /> : <Clipboard aria-hidden />}{copied === i ? t("copied") : t("copyIp")}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

export default function PlayerPage() {
  const theme = useAppSelector(selectTheme);
  const memos = useAppSelector(selectMemos);
  const pollCount = useAppSelector(selectPolls).length;
  const onlineCount = useAppSelector(selectPeople).filter((p) => p.online).length;
  const narrow = useNarrow();
  const admin = !!getAdminMode();
  const [identity, setIdentity] = useState(readIdentity);
  const [modal, setModal] = useState<"join" | "poll" | "memo" | null>(null);
  const [tab, setTab] = useState<PanelTab>("chat");
  const [mobileView, setMobileView] = useState<"games" | "panel">("games");
  const panelView = narrow && mobileView === "panel";
  const [convo, setConvo] = useState("all");
  // The pinned game bar sits right under the memo strip, whose height depends on how many memos there are.
  const memoShown = memos.length > 0 || admin;
  const memoRef = useRef<HTMLElement>(null);
  const [memoHeight, setMemoHeight] = useState(0);
  useEffect(() => {
    const el = memoRef.current;
    if (!el) return setMemoHeight(0);
    const measure = () => setMemoHeight(el.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [memoShown, panelView]);
  const dm = useConversations();
  const openDm = (senderId: string) => {
    dm.open(senderId);
    setConvo(senderId);
    setTab("chat");
    setMobileView("panel");
  };

  // Anything that needs a name (chatting, voting, creating a poll) goes through the join form first.
  const requireJoin = (then: () => void) => (identity.joined ? then() : setModal("join"));
  const mobileTabs = [
    { id: "games", label: t("games"), icon: <Controller aria-hidden />, active: !panelView, select: () => setMobileView("games") },
    { id: "chat", label: "Chat", icon: <ChatDotsFill aria-hidden />, badge: dm.unreadTotal, active: panelView && tab === "chat", select: () => (setTab("chat"), setMobileView("panel")) },
    { id: "polls", label: t("polls"), icon: <BarChartFill aria-hidden />, active: panelView && tab === "polls", select: () => (setTab("polls"), setMobileView("panel")) },
    { id: "people", label: t("people"), icon: <PeopleFill aria-hidden />, active: panelView && tab === "people", select: () => (setTab("people"), setMobileView("panel")) },
  ];

  return (
    <div className="page">
      <header className="topbar">
        {theme === "christmas" && <Snow />}
        <div className="topbar__logo" aria-hidden />
        <h1 className="topbar__title ellipsis">{pageTitle(theme)}</h1>
        <div className="grow" />
        {onlineCount > 0 && <div className="online hide-narrow"><span className="online__dot" />{onlineCount} online</div>}
        <NotifyButton />
        <LangSwitch />
        <button type="button" className="pill" onClick={() => setModal("join")}>
          {identity.joined ? <><span className="pill__dot" style={{ background: identity.color }} />{identity.nick}<Pencil aria-hidden style={{ opacity: 0.8, fontSize: 12 }} /></> : t("join")}
        </button>
        {admin && <a className="badge-admin" href="/admin"><Sliders aria-hidden />Admin</a>}
      </header>

      <div className="layout">
        {!panelView && (
          <main className="main" style={{ ["--games-bar-offset" as any]: `${memoShown ? memoHeight + 8 : 0}px` }}>
            {memoShown && (
              <section className={`memo-strip ${admin ? "memo-strip--admin" : ""}`} ref={memoRef} aria-label={t("pinnedMessages")}>
                <PinAngleFill className="memo-strip__pin" aria-hidden />
                <div className="stack" style={{ gap: 4, minWidth: 0 }}>
                  {memos.map((memo) => (
                    <div className="memo-strip__item" key={memo.id}><span><Markdown inline>{memo.text}</Markdown>{memo.gifUrl && <img className="memo-thumb" src={memo.gifUrl} alt="GIF" />}</span><time>{formatTime(memo.date)}</time></div>
                  ))}
                  {memos.length === 0 && <span className="memo-strip__empty">{t("noPinnedMessage")}</span>}
                </div>
                {admin ? <button type="button" className="btn btn--primary btn--sm" onClick={() => setModal("memo")}><MegaphoneFill aria-hidden />{t("newMessage")}</button> : <span />}
              </section>
            )}
            <Servers />
            <Teams />
            <Games onAddTip={requireJoin} />
          </main>
        )}
        {(!narrow || panelView) && (
          <SidePanel tab={tab} onTab={setTab} identity={identity} admin={admin} pollCount={pollCount} onlineCount={onlineCount} onJoin={() => setModal("join")} onNewPoll={() => requireJoin(() => setModal("poll"))} convo={convo} onConvo={setConvo} onDm={openDm} dm={dm} />
        )}
      </div>

      <nav className="bottom-nav" aria-label={t("sections")}>
        {mobileTabs.map((t) => (
          <button type="button" key={t.id} aria-current={t.active} onClick={t.select} style={{ position: "relative" }}>{t.icon}{t.label}{!!t.badge && <span className="count" style={{ position: "absolute", top: 4, right: "calc(50% - 22px)" }}>{t.badge}</span>}</button>
        ))}
      </nav>

      {modal === "join" && <JoinModal identity={identity} onClose={() => setModal(null)} onSaved={() => setIdentity(readIdentity())} />}
      {modal === "poll" && <PollModal onClose={() => setModal(null)} />}
      {modal === "memo" && <MemoModal onClose={() => setModal(null)} />}
      <BroadcastOverlay />
    </div>
  );
}
