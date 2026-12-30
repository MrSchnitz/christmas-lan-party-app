import { useEffect, useRef, useState } from "react";
import { BarChartFill, ChatDotsFill, CheckCircleFill, Circle, EmojiSmile, FiletypeGif, LockFill, People as PeopleIcon, PeopleFill, PlusLg, SendFill, Trash, XLg } from "react-bootstrap-icons";
import { useAppSelector } from "../store/reduxHooks";
import SocketAPI, { selectChat, selectConnected, selectDms, selectPolls, selectSeats } from "../services/SocketAPI";
import { ChatMessageContentType, GifContentType, PoolType } from "../models/types";
import { formatTime, getUUID } from "../utils/helpers";
import { Avatar, ConfirmButton, Markdown } from "../ui/common";
import { seatCodes, usePeople } from "../ui/party";
import People from "./People";
import Picker, { PickerTab } from "../ui/Picker";
import type { Identity } from "./PlayerPage";
import { t } from "../i18n";

export type PanelTab = "chat" | "polls" | "people";

function Composer({ placeholder, onText, onGif }: { placeholder: string; onText: (text: string) => void; onGif: (gif: GifContentType) => void }) {
  const [draft, setDraft] = useState("");
  const [picker, setPicker] = useState<PickerTab | null>(null);
  const send = () => {
    if (!draft.trim()) return;
    onText(draft.trim());
    setDraft("");
  };
  return (
    <div className="composer-wrap">
      {picker && <Picker tab={picker} onTab={setPicker} onClose={() => setPicker(null)} onEmoji={(ch) => setDraft((d) => d + ch)} onGif={(gif) => (onGif(gif), setPicker(null))} />}
      <div className="composer">
        <input value={draft} placeholder={placeholder} aria-label={t("message")} maxLength={2000} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} />
        <button type="button" aria-label="GIF" aria-pressed={picker === "gif"} onClick={() => setPicker(picker === "gif" ? null : "gif")}><FiletypeGif aria-hidden /></button>
        <button type="button" aria-label="Emoji" aria-pressed={picker === "emoji"} onClick={() => setPicker(picker === "emoji" ? null : "emoji")}><EmojiSmile aria-hidden /></button>
        <button type="button" className="composer__send" aria-label={t("send")} onClick={send}><SendFill aria-hidden /></button>
      </div>
    </div>
  );
}

type Bubble = { key: string | number; mine: boolean; sender: string; color: string; date: string; text: string | null; gifUrl?: string | null; onDelete?: () => void };

function Message({ m }: { m: Bubble }) {
  return (
    <div className={`msg ${m.mine ? "msg--mine" : ""}`}>
      <div className="msg__head">
        <span className="dot" style={{ background: m.color }} />
        <b>{m.mine ? t("youCap") : m.sender}</b>
        <time>{formatTime(m.date)}</time>
      </div>
      <div className={`msg__bubble ${m.gifUrl ? "msg__bubble--gif" : ""}`} style={{ borderLeftColor: m.color }}>
        {m.gifUrl ? <img src={m.gifUrl} alt="GIF" loading="lazy" /> : <Markdown>{m.text}</Markdown>}
        {m.onDelete && <button type="button" className="msg__del" aria-label={t("deleteMessage")} onClick={m.onDelete}><XLg aria-hidden /></button>}
      </div>
    </div>
  );
}

const READ_KEY = "dmRead";

/** Private conversations of this browser's person: who with, and how much is unread. */
export function useConversations() {
  const dms = useAppSelector(selectDms);
  const me = getUUID();
  const [read, setRead] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem(READ_KEY) || "{}");
    } catch {
      return {};
    }
  });
  // Conversations opened from the people list that have no message yet.
  const [opened, setOpened] = useState<string[]>([]);
  const partnerOf = (m: { fromId: string; toId: string }) => (m.fromId === me ? m.toId : m.fromId);
  const partners = [...new Set([...dms.map(partnerOf), ...opened])];
  const unreadOf = (partner: string) => dms.filter((m) => m.fromId === partner && m.id > (read[partner] ?? 0)).length;
  return {
    dms,
    partners,
    unreadOf,
    unreadTotal: partners.reduce((sum, p) => sum + unreadOf(p), 0),
    messagesWith: (partner: string) => dms.filter((m) => partnerOf(m) === partner),
    open: (partner: string) => setOpened((list) => (list.includes(partner) ? list : [...list, partner])),
    close: (partner: string) => setOpened((list) => list.filter((p) => p !== partner)),
    markRead: (partner: string) => {
      const last = Math.max(0, ...dms.filter((m) => partnerOf(m) === partner).map((m) => m.id));
      if ((read[partner] ?? 0) >= last) return;
      const next = { ...read, [partner]: last };
      setRead(next);
      try {
        localStorage.setItem(READ_KEY, JSON.stringify(next));
      } catch {
        /* private mode: unread counts just reset on reload */
      }
    },
  };
}
export type Conversations = ReturnType<typeof useConversations>;

function Chat({ identity, admin, onJoin, convo, onConvo, dm }: { identity: Identity; admin: boolean; onJoin: () => void; convo: string; onConvo: (convo: string) => void; dm: Conversations }) {
  const messages = useAppSelector(selectChat);
  const connected = useAppSelector(selectConnected);
  const { layout, assign } = useAppSelector(selectSeats);
  const { get } = usePeople();
  const me = getUUID();
  const box = useRef<HTMLDivElement>(null);
  const count = useRef(0);
  const isDm = convo !== "all";
  const partner = isDm ? get(convo) : null;
  const seat = partner ? seatCodes(layout)[assign[partner.senderId]] : undefined;

  const bubbles: Bubble[] = isDm
    ? dm.messagesWith(convo).map((m) => {
        const mine = m.fromId === me;
        const from = mine ? { name: identity.nick, color: identity.color } : partner!;
        return { key: m.id, mine, sender: from.name, color: from.color, date: m.date, text: m.text, gifUrl: m.gifUrl, onDelete: mine ? () => SocketAPI.deleteDm(m.id) : undefined };
      })
    : messages.map((m) => {
        const mine = m.senderId === me;
        const gifUrl = m.type === ChatMessageContentType.GIF ? m.gif?.url : null;
        return { key: m.id!, mine, sender: m.sender, color: m.color, date: m.date, text: m.text, gifUrl, onDelete: mine || admin ? () => SocketAPI.deleteMessage(m) : undefined };
      });

  // Follow new messages and conversation switches, but stay put when a message is deleted.
  const signature = `${convo}:${bubbles.length}`;
  useEffect(() => {
    if (bubbles.length >= count.current && box.current) box.current.scrollTop = box.current.scrollHeight;
    count.current = bubbles.length;
    if (isDm) dm.markRead(convo);
  }, [signature]);

  const closeDm = () => (dm.close(convo), onConvo("all"));

  return (
    <>
      {dm.partners.length > 0 && (
        <div className="convos" role="group" aria-label={t("conversations")}>
          <button type="button" className="convo" aria-pressed={!isDm} onClick={() => onConvo("all")}><span className="dot" style={{ background: "var(--gold)" }} />{t("everyone")}</button>
          {dm.partners.map((id) => (
            <button type="button" className="convo" key={id} aria-pressed={convo === id} onClick={() => onConvo(id)}>
              <span className="dot" style={{ background: get(id).color }} />{get(id).name}
              {dm.unreadOf(id) > 0 && convo !== id && <span className="count">{dm.unreadOf(id)}</span>}
            </button>
          ))}
        </div>
      )}
      {partner && (
        <div className="dm-head">
          <Avatar name={partner.name} color={partner.color} />
          <div style={{ minWidth: 0 }}>
            <div className="ellipsis" style={{ fontSize: 13, fontWeight: 700 }}>{partner.name}</div>
            <div className="muted" style={{ fontSize: 11 }}><LockFill aria-hidden /> {t("privateMessage")} · {seat ? t("seatLabel", { code: seat }) : t("noSeat")}{partner.online ? "" : " · offline"}</div>
          </div>
          <button type="button" className="icon-btn icon-btn--bare" aria-label={t("closeConversation")} title={t("closeConversation")} onClick={closeDm}><XLg aria-hidden /></button>
        </div>
      )}
      <div className="chat" ref={box} aria-live="polite">
        {!connected && <div className="empty">{t("connecting")}</div>}
        {connected && bubbles.length === 0 && (
          <div className="empty" style={{ margin: "auto" }}>{partner ? t("dmEmpty", { name: partner.name }) : <>{t("chatEmpty1")}<br />{t("chatEmpty2")}</>}</div>
        )}
        {bubbles.map((m) => <Message key={m.key} m={m} />)}
      </div>
      {identity.joined ? (
        <Composer
          key={convo}
          placeholder={partner ? t("dmPh", { name: partner.name }) : t("messagePh")}
          onText={(text) => (isDm ? SocketAPI.sendDm(convo, text) : SocketAPI.sendText(text))}
          onGif={(gif) => (isDm ? SocketAPI.sendDm(convo, null, gif.url ?? null) : SocketAPI.sendGif(gif))}
        />
      ) : (
        <div className="composer-wrap"><button type="button" className="btn btn--primary btn--block" style={{ height: 40 }} onClick={onJoin}>{t("joinChat")}</button></div>
      )}
    </>
  );
}

function PollCard({ poll, admin, identity, onJoin }: { poll: PoolType; admin: boolean; identity: Identity; onJoin: () => void }) {
  const [option, setOption] = useState("");
  const me = getUUID();
  const total = poll.options.reduce((sum, o) => sum + o.senders.length, 0) || 1;
  const guard = (then: () => void) => (identity.joined ? then() : onJoin());
  const add = () => {
    if (!option.trim()) return;
    SocketAPI.addPoolOption(poll.id, option.trim(), true);
    setOption("");
  };
  return (
    <div className="poll">
      <div className="row" style={{ alignItems: "flex-start", justifyContent: "space-between" }}>
        <div style={{ minWidth: 0 }}>
          <div className="poll__name">{poll.name}</div>
          {poll.description && <div className="muted" style={{ fontSize: 12, marginTop: 2 }}><Markdown>{poll.description}</Markdown></div>}
        </div>
        {admin && <ConfirmButton className="icon-btn icon-btn--bare icon-btn--danger" confirmLabel={t("deleteQ")} onConfirm={() => SocketAPI.deletePool(poll.id)}><Trash aria-label={t("deletePoll")} /></ConfirmButton>}
      </div>
      <div className="stack" style={{ gap: 6 }}>
        {poll.options.length === 0 && <div className="muted" style={{ fontSize: 12 }}>{t("pollNoOptions")}</div>}
        {poll.options.map((o) => {
          const mine = o.senders.some((s) => s.senderId === me);
          return (
            <button type="button" key={o.id} className={`option ${mine ? "option--mine" : ""}`} aria-pressed={mine} title={o.senders.map((s) => s.name).join(", ") || t("nobodyYet")} onClick={() => guard(() => SocketAPI.addPoolVote(poll.id, o.id))}>
              <span className="option__bar" style={{ width: `${Math.round((o.senders.length / total) * 100)}%` }} />
              {mine ? <CheckCircleFill aria-hidden /> : <Circle aria-hidden />}
              <span style={{ overflowWrap: "anywhere" }}>{o.value}</span>
              <span className="option__count"><PeopleIcon aria-hidden style={{ opacity: 0.8 }} />{o.senders.length}</span>
            </button>
          );
        })}
      </div>
      <div className="row" style={{ gap: 6 }}>
        <input className="input" style={{ height: 32 }} placeholder={t("newOptionPh")} value={option} onChange={(e) => setOption(e.target.value)} onKeyDown={(e) => e.key === "Enter" && guard(add)} />
        <button type="button" className="btn btn--sm" style={{ height: 32 }} disabled={!option.trim()} onClick={() => guard(add)}>{t("add")}</button>
      </div>
    </div>
  );
}

export default function SidePanel(props: { tab: PanelTab; onTab: (tab: PanelTab) => void; identity: Identity; admin: boolean; pollCount: number; onlineCount: number; onJoin: () => void; onNewPoll: () => void; convo: string; onConvo: (convo: string) => void; onDm: (senderId: string) => void; dm: Conversations }) {
  const { tab, onTab, identity, admin, pollCount, onlineCount, onJoin, onNewPoll, convo, onConvo, onDm, dm } = props;
  const polls = useAppSelector(selectPolls);
  return (
    <aside className="aside">
      <div className="tabs" role="tablist">
        <button type="button" className="tab" role="tab" aria-selected={tab === "chat"} onClick={() => onTab("chat")}><ChatDotsFill aria-hidden />Chat{dm.unreadTotal > 0 && <span className="count">{dm.unreadTotal}</span>}</button>
        <button type="button" className="tab" role="tab" aria-selected={tab === "polls"} onClick={() => onTab("polls")}><BarChartFill aria-hidden />{t("polls")}<small>{pollCount || ""}</small></button>
        <button type="button" className="tab" role="tab" aria-selected={tab === "people"} onClick={() => onTab("people")}><PeopleFill aria-hidden />{t("people")}<small>{onlineCount || ""}</small></button>
      </div>
      {tab === "chat" && <Chat identity={identity} admin={admin} onJoin={onJoin} convo={convo} onConvo={onConvo} dm={dm} />}
      {tab === "polls" && (
        <div className="polls">
          <button type="button" className="btn btn--dashed" style={{ height: 38 }} onClick={onNewPoll}><PlusLg aria-hidden />{t("createPoll")}</button>
          {polls.map((poll) => <PollCard key={poll.id} poll={poll} admin={admin} identity={identity} onJoin={onJoin} />)}
          {polls.length === 0 && <div className="empty">{t("noPollYet")}</div>}
        </div>
      )}
      {tab === "people" && <People joined={identity.joined} onJoin={onJoin} onDm={onDm} />}
    </aside>
  );
}
