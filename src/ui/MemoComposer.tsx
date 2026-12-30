import { ReactNode, useState } from "react";
import { EmojiSmile, FiletypeGif, SendFill, XLg } from "react-bootstrap-icons";
import SocketAPI from "../services/SocketAPI";
import MarkdownEditor from "./MarkdownEditor";
import { t } from "../i18n";
import Picker, { PickerTab } from "./Picker";

/**
 * The form for a memo to everyone: text with emoji, an optional GIF, and two opt-in choices:
 * pin it to the top of the page, and let the popup close by itself after 20 s. Used on the admin page and in the player page's memo dialog.
 */
export default function MemoComposer({ rows = 3, onSent, children }: { rows?: number; onSent?: () => void; children?: ReactNode }) {
  const [text, setText] = useState("");
  const [gif, setGif] = useState<string | null>(null);
  // Both options are opt-in: by default a memo is not pinned and stays open until the person closes it.
  const [pin, setPin] = useState(false);
  const [autoClose, setAutoClose] = useState(false);
  const [picker, setPicker] = useState<PickerTab | null>(null);
  const ready = !!text.trim() || !!gif;
  const send = () => {
    if (!ready) return;
    SocketAPI.sendMemo(text.trim(), pin, { autoClose, gifUrl: gif });
    setText("");
    setGif(null);
    setPicker(null);
    // Each memo starts from the defaults again, so an option ticked for one memo does not carry over by accident.
    setPin(false);
    setAutoClose(false);
    onSent?.();
  };
  const toggle = (tab: PickerTab) => setPicker(picker === tab ? null : tab);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <MarkdownEditor value={text} onChange={setText} rows={rows} placeholder={t("memoPh")} ariaLabel={t("memoText")} />
      {gif && (
        <div className="memo-gif">
          <img src={gif} alt="GIF" />
          <button type="button" className="icon-btn" aria-label={t("removeGif")} title={t("removeGif")} onClick={() => setGif(null)}><XLg aria-hidden /></button>
        </div>
      )}
      <div className="row">
        <button type="button" className="btn btn--sm" aria-pressed={picker === "emoji"} onClick={() => toggle("emoji")}><EmojiSmile aria-hidden />Emoji</button>
        <button type="button" className="btn btn--sm" aria-pressed={picker === "gif"} onClick={() => toggle("gif")}><FiletypeGif aria-hidden />GIF</button>
      </div>
      {picker && <Picker inline tab={picker} onTab={setPicker} onClose={() => setPicker(null)} onEmoji={(ch) => setText((value) => value + ch)} onGif={(g) => (setGif(g.url ?? null), setPicker(null))} />}
      <div className="row wrap" style={{ gap: 12 }}>
        <label className="check"><input type="checkbox" checked={pin} onChange={() => setPin(!pin)} /> {t("pinToTop")}</label>
        <label className="check"><input type="checkbox" checked={autoClose} onChange={() => setAutoClose(!autoClose)} /> {t("autoClose")}</label>
        <span className="row push">
          {children}
          <button type="button" className="btn btn--primary" disabled={!ready} onClick={send}><SendFill aria-hidden />{t("sendToAll")}</button>
        </span>
      </div>
    </div>
  );
}
