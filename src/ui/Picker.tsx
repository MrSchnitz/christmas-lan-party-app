import { useEffect, useState } from "react";
import { EmojiSmile, FiletypeGif, Search, XLg } from "react-bootstrap-icons";
import { GifContentType } from "../models/types";
import { t } from "../i18n";

const EMOJI_CATS: [string, string, string, string[]][] = [
  ["recent", "🕘", t("emojiRecent"), []],
  ["smileys", "😀", t("emojiSmileys"), "😀 😂 🤣 😅 😊 😍 😎 🤔 😴 🥳 😭 😡 🤯 🥶 😈 🤡 💀 👻 🤖 🎅".split(" ")],
  ["hands", "👋", t("emojiHands"), "👋 👍 👎 👏 🙌 🤝 ✌️ 🤘 🤙 👀 💪 🙏 🫡 🤌 🖕 ✊".split(" ")],
  ["games", "🎮", t("games"), "🎮 🕹️ 🏆 🥇 💣 🔫 🎯 ⚡ 🔥 💥 🏁 ⏱️ 📡 🖥️ ⌨️ 🖱️ 💾 🔌 📶 ☠️".split(" ")],
  ["xmas", "🎄", t("emojiXmas"), "🎄 🎅 🤶 🎁 ⛄ ❄️ 🔔 🕯️ ⭐ 🦌 🍪 🥛 🧦 🛷 🎶 ✨".split(" ")],
  ["food", "🍕", t("emojiFood"), "🍕 🍔 🌭 🍟 🍗 🥤 🍺 ☕ 🧃 🍫 🍩 🍿 🥨 🧁 🍎 🥪".split(" ")],
];
const RECENT_KEY = "recentEmoji";
const loadRecent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || "null") ?? ["😂", "👋", "🔥", "🍕", "🎄", "👍", "💀", "🎮"];
  } catch {
    return [];
  }
};

// GIFs come from Tenor, as before, so they need internet access on the party network.
const TENOR = "https://g.tenor.com/v1";
const TENOR_KEY = "X3W3LC866PJD";

function GifGrid({ onPick }: { onPick: (gif: GifContentType) => void }) {
  const [query, setQuery] = useState("");
  const [gifs, setGifs] = useState<{ url: string; dims: [number, number] }[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const q = query.trim();
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const url = q.length > 1 ? `${TENOR}/search?key=${TENOR_KEY}&q=${encodeURIComponent(q)}` : `${TENOR}/trending?key=${TENOR_KEY}`;
        const result = await (await fetch(url, { signal: controller.signal })).json();
        setGifs(result.results.map((g: { media: any[] }) => g.media[0]?.tinygif).filter(Boolean));
        setFailed(false);
      } catch (e: any) {
        if (e?.name !== "AbortError") setFailed(true);
      }
    }, q ? 400 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return (
    <>
      <div style={{ padding: "8px 8px 0" }}>
        <label className="row input" style={{ height: 34, padding: "0 10px" }}>
          <Search aria-hidden style={{ opacity: 0.7, fontSize: 13 }} />
          <input className="grow" style={{ border: "none", outline: "none", background: "transparent" }} placeholder={t("searchGif")} value={query} autoFocus onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      <div className="picker__gifs">
        {failed && <div className="empty">{t("gifsFailed")}</div>}
        {!failed && gifs?.length === 0 && <div className="empty">{t("nothingFound")}</div>}
        {!failed && gifs?.map((gif, i) => (
          <button type="button" key={i} aria-label={t("sendGif")} onClick={() => onPick({ url: gif.url, width: gif.dims[0], height: gif.dims[1] })}>
            <img src={gif.url} alt="" loading="lazy" />
          </button>
        ))}
      </div>
    </>
  );
}

export type PickerTab = "emoji" | "gif";

/**
 * Emoji and GIF picker, shared by the chat composer and the memo form.
 * By default it floats above the field it belongs to; `inline` lays it out in the flow instead.
 */
export default function Picker(props: { tab: PickerTab; onTab: (tab: PickerTab) => void; onClose: () => void; onEmoji: (emoji: string) => void; onGif: (gif: GifContentType) => void; inline?: boolean }) {
  const { tab, onTab, onClose, onEmoji, onGif, inline } = props;
  const [cat, setCat] = useState("smileys");
  const [recent, setRecent] = useState(loadRecent);
  const current = EMOJI_CATS.find((c) => c[0] === cat) ?? EMOJI_CATS[1];
  const pickEmoji = (ch: string) => {
    onEmoji(ch);
    const next = [ch, ...recent.filter((x) => x !== ch)].slice(0, 16);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      /* private mode: the list just does not persist */
    }
  };
  return (
    <div className={`picker ${inline ? "picker--inline" : ""}`}>
      <div className="picker__tabs">
        <button type="button" className="btn btn--sm btn--quiet" style={{ background: tab === "emoji" ? undefined : "transparent" }} onClick={() => onTab("emoji")}><EmojiSmile aria-hidden />Emoji</button>
        <button type="button" className="btn btn--sm btn--quiet" style={{ background: tab === "gif" ? undefined : "transparent" }} onClick={() => onTab("gif")}><FiletypeGif aria-hidden />GIF</button>
        <button type="button" className="icon-btn icon-btn--bare push" aria-label={t("close")} onClick={onClose}><XLg aria-hidden /></button>
      </div>
      {tab === "emoji" ? (
        <>
          <div className="picker__cats">
            {EMOJI_CATS.map(([id, icon, label]) => (
              <button type="button" key={id} title={label} aria-label={label} aria-pressed={id === current[0]} onClick={() => setCat(id)}>{icon}</button>
            ))}
          </div>
          <div className="picker__grid">
            {(current[0] === "recent" ? recent : current[3]).map((ch) => (
              <button type="button" key={ch} onClick={() => pickEmoji(ch)}>{ch}</button>
            ))}
          </div>
          <div className="picker__foot">{current[2]} · {t("clickToInsert")}</div>
        </>
      ) : (
        <GifGrid onPick={onGif} />
      )}
    </div>
  );
}
