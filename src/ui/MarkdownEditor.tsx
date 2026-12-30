import { KeyboardEvent, useRef, useState } from "react";
import { BlockquoteLeft, Code, Eye, Link45deg, ListOl, ListUl, TypeBold, TypeItalic } from "react-bootstrap-icons";
import { Markdown } from "./common";
import { t } from "../i18n";

type Change = { text: string; start: number; end: number };

/**
 * A text field for Markdown with a small toolbar: bold, italics, code, link, lists, quote, and a
 * preview of how it will look. The buttons only type the Markdown marks around the selection, so
 * what is stored stays plain text that can also be written by hand.
 */
export default function MarkdownEditor(props: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  placeholder?: string;
  rows?: number;
  autoFocus?: boolean;
  fontSize?: number;
}) {
  const { value, onChange, ariaLabel, placeholder, rows = 3, autoFocus, fontSize } = props;
  const field = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);

  const apply = (change: (text: string, start: number, end: number) => Change) => {
    const el = field.current;
    if (!el) return;
    const next = change(value, el.selectionStart, el.selectionEnd);
    onChange(next.text);
    // The selection is put back once the field shows the new text.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.start, next.end);
    });
  };

  /** Puts marks around the selection, or around a sample word when nothing is selected. */
  const wrap = (mark: string, sample: string) =>
    apply((text, start, end) => {
      const picked = text.slice(start, end) || sample;
      return { text: text.slice(0, start) + mark + picked + mark + text.slice(end), start: start + mark.length, end: start + mark.length + picked.length };
    });

  /** Starts every selected line with a mark (a list item, a quote). */
  const lines = (mark: (index: number) => string, sample: string) =>
    apply((text, start, end) => {
      const from = text.lastIndexOf("\n", start - 1) + 1;
      const to = text.indexOf("\n", end) === -1 ? text.length : text.indexOf("\n", end);
      const marked = (text.slice(from, to) || sample).split("\n").map((line, i) => mark(i) + line).join("\n");
      return { text: text.slice(0, from) + marked + text.slice(to), start: from, end: from + marked.length };
    });

  const link = () =>
    apply((text, start, end) => {
      const picked = text.slice(start, end) || t("mdLinkText");
      const address = "https://";
      const urlStart = start + picked.length + 3;
      return { text: `${text.slice(0, start)}[${picked}](${address})${text.slice(end)}`, start: urlStart, end: urlStart + address.length };
    });

  const tools: [string, JSX.Element, () => void, string?][] = [
    [t("mdBold"), <TypeBold aria-hidden />, () => wrap("**", t("mdSample")), "b"],
    [t("mdItalic"), <TypeItalic aria-hidden />, () => wrap("*", t("mdSample")), "i"],
    [t("mdCode"), <Code aria-hidden />, () => wrap("`", t("mdSample"))],
    [t("mdLink"), <Link45deg aria-hidden />, link, "k"],
    [t("mdList"), <ListUl aria-hidden />, () => lines(() => "- ", t("mdSample"))],
    [t("mdNumbered"), <ListOl aria-hidden />, () => lines((i) => `${i + 1}. `, t("mdSample"))],
    [t("mdQuote"), <BlockquoteLeft aria-hidden />, () => lines(() => "> ", t("mdSample"))],
  ];

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const tool = tools.find(([, , , key]) => key === event.key.toLowerCase());
    if (!tool) return;
    event.preventDefault();
    tool[2]();
  };

  return (
    <div className="md-editor">
      <div className="md-editor__bar" role="toolbar" aria-label={t("mdFormatting")}>
        {tools.map(([label, icon, run, key]) => (
          <button type="button" className="icon-btn icon-btn--bare icon-btn--sm" key={label} aria-label={label} title={key ? `${label} (Ctrl+${key.toUpperCase()})` : label} disabled={preview} onClick={run}>{icon}</button>
        ))}
        <button type="button" className="btn btn--sm push md-editor__preview-toggle" aria-pressed={preview} onClick={() => setPreview(!preview)}><Eye aria-hidden />{t("mdPreview")}</button>
      </div>
      {preview ? (
        <div className="md-editor__preview" style={{ fontSize, minHeight: `${rows * 1.5 + 1.5}em` }}>
          {value.trim() ? <Markdown>{value}</Markdown> : <span className="muted">{t("mdNothing")}</span>}
        </div>
      ) : (
        <textarea className="textarea" ref={field} rows={rows} style={{ fontSize }} placeholder={placeholder} aria-label={ariaLabel} value={value} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} />
      )}
    </div>
  );
}
