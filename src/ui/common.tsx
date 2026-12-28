import { ReactNode, useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Controller, Disc, FileEarmark, FileEarmarkZip, FiletypeExe, FiletypeTxt, FolderFill } from "react-bootstrap-icons";
import { LibraryGame, LibraryNode } from "../models/types";
import { inkOn } from "../utils/helpers";
import { lang, LANGUAGES, setLang, t } from "../i18n";

export function Avatar({ name, color, small }: { name: string; color: string; small?: boolean }) {
  return (
    <span className={`avatar ${small ? "avatar--sm" : ""}`} style={{ background: color || "#607d8b", color: inkOn(color) }} title={name} aria-hidden>
      {(name || "?").trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** A game's cover image, or a neutral placeholder when it has none. */
export function Cover({ game }: { game: Pick<LibraryGame, "cover"> }) {
  return game.cover ? (
    <span className="cover" style={{ backgroundImage: `url("${game.cover}")` }} />
  ) : (
    <span className="cover cover--empty"><Controller aria-hidden /></span>
  );
}

export function FileIcon({ node }: { node: LibraryNode }) {
  if (node.dir) return <FolderFill aria-hidden />;
  const ext = node.name.split(".").pop()?.toLowerCase() ?? "";
  if (["zip", "rar", "7z"].includes(ext)) return <FileEarmarkZip aria-hidden />;
  if (ext === "exe") return <FiletypeExe aria-hidden />;
  if (ext === "txt") return <FiletypeTxt aria-hidden />;
  if (ext === "iso") return <Disc aria-hidden />;
  return <FileEarmark aria-hidden />;
}

/** The file tree as a flat list with its depth, in display order. */
export function flattenTree(nodes: LibraryNode[], depth = 0): { node: LibraryNode; depth: number }[] {
  return nodes.flatMap((node) => [{ node, depth }, ...(node.dir ? flattenTree(node.children ?? [], depth + 1) : [])]);
}

// Links people write open in a new tab, so nobody loses the page (and their place in the chat).
const mdLink = ({ node, ...props }: any) => <a {...props} target="_blank" rel="noopener noreferrer" />;
const mdSpan = ({ node, ...props }: any) => <span {...props} />;
const INLINE_MARKS = ["p", "strong", "em", "del", "code", "a", "br"];

/**
 * Text written by people (chat, memos, poll descriptions, tips) is shown as Markdown, as in the
 * previous version of the app. `inline` keeps it within the line it sits in: only bold, italics,
 * code and links are applied there, anything bigger (lists, headings) stays as plain text.
 */
export function Markdown({ children, inline }: { children: string | null | undefined; inline?: boolean }) {
  if (!children) return null;
  if (inline) {
    return (
      <span className="md md--inline">
        <ReactMarkdown remarkPlugins={[remarkGfm]} allowedElements={INLINE_MARKS} unwrapDisallowed components={{ a: mdLink, p: mdSpan }}>{children}</ReactMarkdown>
      </span>
    );
  }
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: mdLink }}>{children}</ReactMarkdown>
    </div>
  );
}

export const TipText = Markdown;

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={wide ? { maxWidth: 480 } : undefined}>
        <div className="modal__title">{title}</div>
        {children}
      </div>
    </div>
  );
}

/** CZ / EN switch for the page header. The choice is remembered in this browser. */
export function LangSwitch() {
  return (
    <div className="lang" role="group" aria-label={t("language")}>
      {LANGUAGES.map((code) => (
        <button type="button" key={code} aria-pressed={code === lang} onClick={() => setLang(code)}>{code === "cs" ? "CZ" : "EN"}</button>
      ))}
    </div>
  );
}

/** True below the 760px layout breakpoint. */
export function useNarrow() {
  const query = "(max-width: 759px)";
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setNarrow(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return narrow;
}

/** A button that asks for a second click before doing something that cannot be undone. */
export function ConfirmButton({ onConfirm, children, className = "btn btn--danger btn--sm", confirmLabel = t("reallyDelete") }: { onConfirm: () => void; children: ReactNode; className?: string; confirmLabel?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed]);
  return (
    <button type="button" className={className} onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}>
      {armed ? confirmLabel : children}
    </button>
  );
}
